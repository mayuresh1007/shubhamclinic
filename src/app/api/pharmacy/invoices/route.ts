import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, withAnyPermission, withPermission } from "@/lib/auth/api-guard";
import {
  paiseToRupees,
  rupeesToPaise,
  type GstRatePercent,
} from "@/lib/domain/billing-math";
import { ExpiredBatchError } from "@/lib/domain/fefo";
import {
  formatSequentialDocNumber,
  getIndianFiscalYear,
  getNextSequenceNumber,
} from "@/lib/domain/invoice-number";
import { getMedicalStoreDisplayName } from "@/lib/domain/tenant-display";
import { calculatePosPaymentSplit } from "@/lib/pharmacy/pos-payment";
import { evaluateRxHandoffOutcome } from "@/lib/pharmacy/rx-dispense";
import {
  buildPosInvoiceCalculation,
  InsufficientStockError,
  resolveBatchForSale,
  ScheduleH1ValidationError,
  validateScheduleH1ForCheckout,
} from "@/lib/pharmacy/pos-domain";
import {
  ScheduleXValidationError,
  validateScheduleXForCheckout,
} from "@/lib/pharmacy/schedule-x";
import { pharmacyPosCheckoutRequestSchema } from "@/lib/validation/pharmacy";
import { parseRxItemsJson } from "@/lib/validation/rx-handoff";

function decimalFromPaise(paise: bigint): Prisma.Decimal {
  return new Prisma.Decimal(paiseToRupees(paise));
}

export const GET = withAnyPermission(
  ["pos:bill", "reports:gst", "h1_register:read"],
  async ({ tenantScope }, request: Request) => {
    const url = new URL(request.url);
    const limitParam = Number(url.searchParams.get("limit") ?? "20");
    const take = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 100) : 20;

    const invoices = await prisma.salesInvoice.findMany({
      where: tenantScope({}),
      take,
      orderBy: [{ createdAt: "desc" }],
      select: {
        id: true,
        invoiceNumber: true,
        fiscalYear: true,
        invoiceType: true,
        originalInvoiceId: true,
        returnReason: true,
        paymentMode: true,
        paymentStatus: true,
        cashAmount: true,
        upiAmount: true,
        cardAmount: true,
        creditAmount: true,
        paidAmount: true,
        customerPhone: true,
        isInterState: true,
        taxableValue: true,
        discountAmount: true,
        cgstAmount: true,
        sgstAmount: true,
        igstAmount: true,
        roundOff: true,
        grandTotal: true,
        snapshotPatientName: true,
        snapshotDoctorName: true,
        createdAt: true,
        items: {
          select: {
            id: true,
            snapshotMedicineName: true,
            snapshotBatchNumber: true,
            qtyUnits: true,
            isLoose: true,
            lineTotal: true,
          },
        },
        _count: {
          select: {
            scheduleH1Records: true,
            scheduleXRecords: true,
          },
        },
      },
    });

    return NextResponse.json({ invoices });
  },
);

export const POST = withPermission(
  "pos:bill",
  async ({ session, tenantScope }, request: Request) => {
    const body = await request.json();
    const input = pharmacyPosCheckoutRequestSchema.parse(body);

    if (input.clientTxnId) {
      const existing = await prisma.salesInvoice.findFirst({
        where: tenantScope({ clientTxnId: input.clientTxnId }),
        include: { items: true, scheduleH1Records: true, scheduleXRecords: true },
      });
      if (existing) {
        return NextResponse.json({ invoice: existing, idempotent: true });
      }
    }

    try {
      const created = await prisma.$transaction(async (tx) => {
        const tenant = await tx.tenant.findUnique({
          where: { id: session.tenantId },
        });
        if (!tenant) {
          throw new DomainError("Tenant clinic & medical store profile not found.", 404);
        }

        const linkedPatient = input.patientId
          ? await tx.patient.findFirst({
              where: tenantScope({ id: input.patientId }),
            })
          : null;
        if (input.patientId && !linkedPatient) {
          throw new DomainError("Selected patient does not belong to this clinic.", 404);
        }

        const linkedRx = input.prescriptionId
          ? await tx.prescription.findFirst({
              where: tenantScope({ id: input.prescriptionId }),
              include: {
                doctor: {
                  select: {
                    fullName: true,
                    doctorQualification: true,
                    medicalCouncilRegNo: true,
                  },
                },
                patient: true,
              },
            })
          : null;
        if (input.prescriptionId && !linkedRx) {
          throw new DomainError("Selected prescription does not belong to this clinic.", 404);
        }

        const medIds = Array.from(new Set(input.items.map((item) => item.medicineId)));
        const medicines = await tx.medicine.findMany({
          where: tenantScope({ id: { in: medIds }, isActive: true }),
          include: {
            batches: {
              where: { isActive: true },
              orderBy: [{ expiryDate: "asc" }],
            },
          },
        });
        const medMap = new Map(medicines.map((m) => [m.id, m]));

        const today = new Date();
        const remainingUnitsByBatch = new Map<string, number>();

        const resolvedLines = input.items.map((reqItem) => {
          const med = medMap.get(reqItem.medicineId);
          if (!med) {
            throw new DomainError(`Medicine ${reqItem.medicineId} not found or inactive.`, 404);
          }

          const batchCandidates = med.batches.map((b) => {
            const avail = remainingUnitsByBatch.get(b.id) ?? b.availableUnits;
            return {
              id: b.id,
              batchNumber: b.batchNumber,
              expiryDate: b.expiryDate,
              availableUnits: avail,
              isActive: b.isActive,
              isSample: b.isSample,
              isQuarantined: b.isQuarantined,
              mrpPerStripPaise: rupeesToPaise(b.mrpPerStrip.toFixed(2)),
              unitMrpPaise: rupeesToPaise(b.unitMrp.toFixed(2)),
              landedUnitCostDecimal: b.landedUnitCost,
              rackLocation: b.rackLocation,
            };
          });

          const chosenBatch = resolveBatchForSale(batchCandidates, {
            requestedBatchId: reqItem.batchId,
            qtyUnits: reqItem.qtyUnits,
            today,
          });

          remainingUnitsByBatch.set(
            chosenBatch.id,
            chosenBatch.availableUnits - reqItem.qtyUnits,
          );

          const maxAllowed = chosenBatch.unitMrpPaise * BigInt(reqItem.qtyUnits);
          const discountPaise = reqItem.discountAmount
            ? rupeesToPaise(reqItem.discountAmount)
            : 0n;
          const billedGrossPaise = maxAllowed - discountPaise;
          if (billedGrossPaise < 0n) {
            throw new DomainError(
              `Discount for ${med.brandName} cannot exceed line MRP ₹${paiseToRupees(maxAllowed)}.`,
              400,
            );
          }

          return {
            medicineId: med.id,
            medicineName: med.brandName,
            hsnCode: med.hsnCode,
            scheduleType: med.scheduleType,
            batchId: chosenBatch.id,
            batchNumber: chosenBatch.batchNumber,
            expiryDate: chosenBatch.expiryDate,
            availableUnits: chosenBatch.availableUnits,
            isActive: chosenBatch.isActive,
            isSample: chosenBatch.isSample,
            isQuarantined: chosenBatch.isQuarantined,
            stripMrpPaise: chosenBatch.mrpPerStripPaise,
            landedUnitCostDecimal: chosenBatch.landedUnitCostDecimal,
            unitsPerStrip: med.unitsPerStrip,
            skuCode: med.skuCode,
            qtyUnits: reqItem.qtyUnits,
            gstRatePercent: Number(med.gstRate.toString()) as GstRatePercent,
            billedLineGrossPaise: billedGrossPaise,
          };
        });

        const calculation = buildPosInvoiceCalculation({
          lines: resolvedLines,
          isInterState: input.isInterState,
          today,
        });

        let paymentSplit;
        try {
          paymentSplit = calculatePosPaymentSplit({
            grandTotalPaise: calculation.totals.grandTotalPaise,
            paymentMode: input.paymentMode,
            cashPaise: input.cashAmount ? rupeesToPaise(input.cashAmount) : 0n,
            upiPaise: input.upiAmount ? rupeesToPaise(input.upiAmount) : 0n,
            cardPaise: input.cardAmount ? rupeesToPaise(input.cardAmount) : 0n,
            creditPaise: input.creditAmount ? rupeesToPaise(input.creditAmount) : 0n,
          });
        } catch (err) {
          throw new DomainError(err instanceof Error ? err.message : "Invalid payment split.", 400);
        }

        const scheduleCartItems = calculation.lines.map((l) => ({
          medicineName: l.medicineName,
          batchNumber: l.batchNumber,
          scheduleType: l.scheduleType,
          qtyUnits: l.qtyUnits,
        }));

        // Validate Schedule H1 AND Schedule X compliance BEFORE mutating stock or saving invoice
        const h1Entries = validateScheduleH1ForCheckout(
          scheduleCartItems,
          input.scheduleH1Entries,
        );
        const xEntries = validateScheduleXForCheckout(
          scheduleCartItems,
          input.scheduleXEntries,
        );

        // Verify any attached Rx upload IDs belong strictly to this tenant
        const referencedDocIds = Array.from(
          new Set(
            [
              ...h1Entries.map((e) => e.prescriptionDocumentId?.trim() ?? ""),
              ...xEntries.map((e) => e.prescriptionDocumentId?.trim() ?? ""),
            ].filter(Boolean),
          ),
        );
        if (referencedDocIds.length > 0) {
          const validDocs = await tx.uploadedDocument.findMany({
            where: tenantScope({ id: { in: referencedDocIds } }),
            select: { id: true },
          });
          if (validDocs.length !== referencedDocIds.length) {
            throw new DomainError("Attached prescription document was not found for this store.", 400);
          }
        }

        // Atomically decrement integer base-unit stock from inventory_batches
        for (const line of calculation.lines) {
          const updated = await tx.inventoryBatch.updateMany({
            where: {
              id: line.batchId,
              tenantId: session.tenantId,
              availableUnits: { gte: line.qtyUnits },
            },
            data: {
              availableUnits: { decrement: line.qtyUnits },
            },
          });
          if (updated.count !== 1) {
            throw new InsufficientStockError(line.batchNumber, 0, line.qtyUnits);
          }
        }

        const fiscalYear = getIndianFiscalYear(today);
        const [existingCount, latestInvoice] = await Promise.all([
          tx.salesInvoice.count({
            where: tenantScope({ fiscalYear, invoiceType: "SALE" as const }),
          }),
          tx.salesInvoice.findFirst({
            where: tenantScope({ fiscalYear, invoiceType: "SALE" as const }),
            orderBy: { invoiceNumber: "desc" },
            select: { invoiceNumber: true },
          }),
        ]);
        const storedInvFloor = tenant.currentFiscalYear === fiscalYear ? tenant.lastInvoiceSeq : 0;
        const nextInvSeq = getNextSequenceNumber(
          [latestInvoice?.invoiceNumber],
          Math.max(storedInvFloor, existingCount),
        );
        await tx.tenant.update({
          where: { id: session.tenantId },
          data: {
            lastInvoiceSeq: nextInvSeq,
            ...(tenant.currentFiscalYear !== fiscalYear
              ? { currentFiscalYear: fiscalYear, lastCreditNoteSeq: 0 }
              : {}),
          },
        });
        const invoiceNumber = formatSequentialDocNumber(
          tenant.invoicePrefix,
          fiscalYear,
          nextInvSeq,
        );

        const firstControlled = h1Entries[0] ?? xEntries[0];
        const patientObj = linkedPatient ?? linkedRx?.patient ?? null;
        const explicitCustomerName = input.customerName?.trim();
        const useWalkInFallback = !explicitCustomerName || explicitCustomerName === "Walk-In Customer";
        const snapshotPatientName =
          patientObj?.fullName ??
          (useWalkInFallback && firstControlled
            ? firstControlled.patientName
            : explicitCustomerName || "Walk-In Customer");
        const snapshotPatientAge =
          patientObj?.age ?? input.customerAge ?? firstControlled?.patientAge ?? null;
        const snapshotPatientAddress =
          patientObj?.address ??
          (input.customerAddress?.trim() || firstControlled?.patientAddress || null);
        const snapshotDoctorName =
          linkedRx?.doctor.fullName ??
          (input.doctorName?.trim() || firstControlled?.doctorName || null);
        const snapshotDoctorQualification =
          linkedRx?.doctor.doctorQualification ??
          (input.doctorQualification?.trim() || firstControlled?.doctorQualification || null);
        const snapshotDoctorRegNo =
          linkedRx?.doctor.medicalCouncilRegNo ??
          (input.doctorRegNo?.trim() || firstControlled?.doctorRegNo || null);

        const invoice = await tx.salesInvoice.create({
          data: {
            tenantId: session.tenantId,
            invoiceNumber,
            fiscalYear,
            invoiceType: "SALE",
            patientId: patientObj?.id ?? null,
            consultationId: input.consultationId ?? linkedRx?.consultationId ?? null,
            prescriptionId: linkedRx?.id ?? null,
            isInterState: input.isInterState,
            customerGstin: input.customerGstin || null,
            customerPhone: input.customerPhone || patientObj?.phone || null,
            paymentMode: input.paymentMode,
            paymentStatus: paymentSplit.paymentStatus,
            cashAmount: decimalFromPaise(paymentSplit.cashPaise),
            upiAmount: decimalFromPaise(paymentSplit.upiPaise),
            cardAmount: decimalFromPaise(paymentSplit.cardPaise),
            creditAmount: decimalFromPaise(paymentSplit.creditPaise),
            paidAmount: decimalFromPaise(paymentSplit.paidPaise),
            taxableValue: decimalFromPaise(calculation.totals.taxablePaise),
            discountAmount: decimalFromPaise(calculation.totals.discountPaise),
            cgstAmount: decimalFromPaise(calculation.totals.cgstPaise),
            sgstAmount: decimalFromPaise(calculation.totals.sgstPaise),
            igstAmount: decimalFromPaise(calculation.totals.igstPaise),
            roundOff: decimalFromPaise(calculation.totals.roundOffPaise),
            grandTotal: decimalFromPaise(calculation.totals.grandTotalPaise),
            snapshotStoreName: getMedicalStoreDisplayName(tenant.name),
            snapshotStoreGstin: tenant.gstin,
            snapshotDl20: tenant.drugLicense20,
            snapshotDl20B: tenant.drugLicense20B,
            snapshotDl21: tenant.drugLicense21,
            snapshotDl21B: tenant.drugLicense21B,
            snapshotPatientName,
            snapshotPatientPhone: input.customerPhone || patientObj?.phone || null,
            snapshotPatientAge,
            snapshotPatientAddress,
            snapshotDoctorName,
            snapshotDoctorQualification,
            snapshotDoctorRegNo,
            isFinalized: true,
            clientTxnId: input.clientTxnId ?? null,
            createdById: session.userId,
            items: {
              create: calculation.lines.map((line, idx) => ({
                tenantId: session.tenantId,
                medicineId: line.medicineId,
                batchId: line.batchId,
                qtyUnits: line.qtyUnits,
                isLoose: line.isLoose,
                snapshotMedicineName: line.medicineName,
                snapshotHsnCode: line.hsnCode,
                snapshotBatchNumber: line.batchNumber,
                snapshotExpiryDate: line.expiryDate,
                snapshotUnitsPerStrip: line.unitsPerStrip,
                snapshotMrpPerStrip: decimalFromPaise(line.stripMrpPaise),
                snapshotLandedUnitCost: resolvedLines[idx]!.landedUnitCostDecimal,
                unitMrp: decimalFromPaise(line.unitMrpPaise),
                unitBilledPrice: decimalFromPaise(line.unitBilledPricePaise),
                discountAmount: decimalFromPaise(line.discountPaise),
                gstRate: new Prisma.Decimal(line.gstRatePercent.toFixed(2)),
                taxableValue: decimalFromPaise(line.taxablePaise),
                cgstAmount: decimalFromPaise(line.cgstPaise),
                sgstAmount: decimalFromPaise(line.sgstPaise),
                igstAmount: decimalFromPaise(line.igstPaise),
                lineTotal: decimalFromPaise(line.billedLineGrossPaise),
              })),
            },
          },
          include: {
            items: true,
          },
        });

        // Create statutory Schedule H1 register rows (index-safe even for duplicate medicine+batch lines)
        if (h1Entries.length > 0) {
          const consumedH1EntryIdx = new Set<number>();
          for (let idx = 0; idx < invoice.items.length; idx += 1) {
            const item = invoice.items[idx]!;
            const matchedLine = calculation.lines[idx];
            if (matchedLine?.scheduleType !== "H1") continue;

            const h1Idx = h1Entries.findIndex(
              (entry, eIdx) =>
                !consumedH1EntryIdx.has(eIdx) &&
                entry.medicineName === item.snapshotMedicineName &&
                entry.batchNumber === item.snapshotBatchNumber &&
                entry.dispensedQtyUnits === item.qtyUnits,
            );
            if (h1Idx < 0) {
              throw new ScheduleH1ValidationError(
                `Missing Schedule H1 record for ${item.snapshotMedicineName}.`,
              );
            }
            consumedH1EntryIdx.add(h1Idx);
            const h1 = h1Entries[h1Idx]!;
            await tx.scheduleH1Record.create({
              data: {
                tenantId: session.tenantId,
                salesInvoiceId: invoice.id,
                salesInvoiceItemId: item.id,
                medicineId: item.medicineId,
                batchId: item.batchId,
                patientName: h1.patientName,
                patientAge: h1.patientAge,
                patientAddress: h1.patientAddress,
                doctorName: h1.doctorName,
                doctorQualification: h1.doctorQualification,
                doctorRegNo: h1.doctorRegNo,
                medicineName: h1.medicineName,
                batchNumber: h1.batchNumber,
                dispensedQtyUnits: h1.dispensedQtyUnits,
                prescriptionImageUrl: h1.prescriptionImageUrl || null,
                prescriptionDocumentId: h1.prescriptionDocumentId || null,
                recordedById: session.userId,
              },
            });
          }
        }

        // Create separate statutory Schedule X register rows (index-safe matching)
        if (xEntries.length > 0) {
          const consumedXEntryIdx = new Set<number>();
          for (let idx = 0; idx < invoice.items.length; idx += 1) {
            const item = invoice.items[idx]!;
            const matchedLine = calculation.lines[idx];
            if (matchedLine?.scheduleType !== "X") continue;

            const xIdx = xEntries.findIndex(
              (entry, eIdx) =>
                !consumedXEntryIdx.has(eIdx) &&
                entry.medicineName === item.snapshotMedicineName &&
                entry.batchNumber === item.snapshotBatchNumber &&
                entry.dispensedQtyUnits === item.qtyUnits,
            );
            if (xIdx < 0) {
              throw new ScheduleXValidationError(
                `Missing Schedule X record for ${item.snapshotMedicineName}.`,
              );
            }
            consumedXEntryIdx.add(xIdx);
            const xRec = xEntries[xIdx]!;
            await tx.scheduleXRecord.create({
              data: {
                tenantId: session.tenantId,
                salesInvoiceId: invoice.id,
                salesInvoiceItemId: item.id,
                medicineId: item.medicineId,
                batchId: item.batchId,
                patientName: xRec.patientName,
                patientAge: xRec.patientAge,
                patientAddress: xRec.patientAddress,
                patientIdProofType: xRec.patientIdProofType,
                patientIdProofLast4: xRec.patientIdProofLast4.toUpperCase(),
                doctorName: xRec.doctorName,
                doctorQualification: xRec.doctorQualification,
                doctorRegNo: xRec.doctorRegNo,
                medicineName: xRec.medicineName,
                batchNumber: xRec.batchNumber,
                dispensedQtyUnits: xRec.dispensedQtyUnits,
                duplicateRxRetained: xRec.duplicateRxRetained,
                prescriptionImageUrl: xRec.prescriptionImageUrl || null,
                prescriptionDocumentId: xRec.prescriptionDocumentId || null,
                recordedById: session.userId,
              },
            });
          }
        }

        if (linkedRx) {
          const parsedRxItems = parseRxItemsJson(linkedRx.itemsJson).items;
          const handoffOutcome = evaluateRxHandoffOutcome(
            parsedRxItems,
            linkedRx.dispensedQtyJson,
            resolvedLines.map((l) => ({
              medicineId: l.medicineId,
              skuCode: l.skuCode,
              medicineName: l.medicineName,
              qtyUnits: l.qtyUnits,
            })),
          );
          const transitioned = await tx.prescription.updateMany({
            where: {
              id: linkedRx.id,
              tenantId: session.tenantId,
              pharmacyHandoffStatus: { in: ["PENDING", "PARTIAL"] },
            },
            data: {
              pharmacyHandoffStatus: handoffOutcome.nextStatus,
              status: handoffOutcome.nextStatus,
              dispensedQtyJson: handoffOutcome.nextDispensedMap as Prisma.InputJsonValue,
            },
          });
          if (transitioned.count !== 1) {
            throw new DomainError(
              "Prescription is no longer pending dispensation (already dispensed or cancelled).",
              409,
            );
          }
        }

        await tx.auditLog.create({
          data: {
            tenantId: session.tenantId,
            actorId: session.userId,
            actorRole: session.role,
            action: "INVOICE_CREATED",
            entityType: "sales_invoices",
            entityId: invoice.id,
            afterJson: {
              invoiceNumber: invoice.invoiceNumber,
              grandTotal: invoice.grandTotal.toFixed(2),
              itemCount: invoice.items.length,
              h1Count: h1Entries.length,
              xCount: xEntries.length,
              prescriptionId: linkedRx?.id ?? null,
            },
          },
        });

        if (h1Entries.length > 0) {
          await tx.auditLog.create({
            data: {
              tenantId: session.tenantId,
              actorId: session.userId,
              actorRole: session.role,
              action: "H1_RECORD_CREATED",
              entityType: "schedule_h1_register",
              entityId: invoice.id,
              afterJson: {
                invoiceNumber: invoice.invoiceNumber,
                h1ItemsCount: h1Entries.length,
              },
            },
          });
        }

        if (xEntries.length > 0) {
          await tx.auditLog.create({
            data: {
              tenantId: session.tenantId,
              actorId: session.userId,
              actorRole: session.role,
              action: "SCHEDULE_X_RECORD_CREATED",
              entityType: "schedule_x_register",
              entityId: invoice.id,
              afterJson: {
                invoiceNumber: invoice.invoiceNumber,
                xItemsCount: xEntries.length,
              },
            },
          });
        }

        return invoice;
      });

      return NextResponse.json({ invoice: created }, { status: 201 });
    } catch (error) {
      if (
        error instanceof ExpiredBatchError ||
        error instanceof InsufficientStockError ||
        error instanceof ScheduleH1ValidationError ||
        error instanceof ScheduleXValidationError
      ) {
        throw new DomainError(error.message, 400);
      }
      throw error;
    }
  },
);
