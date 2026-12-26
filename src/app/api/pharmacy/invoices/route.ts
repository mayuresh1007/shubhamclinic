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
import {
  buildPosInvoiceCalculation,
  InsufficientStockError,
  resolveBatchForSale,
  ScheduleH1ValidationError,
  validateScheduleH1ForCheckout,
} from "@/lib/pharmacy/pos-domain";
import { pharmacyPosCheckoutRequestSchema } from "@/lib/validation/pharmacy";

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
        paymentMode: true,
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
          select: { scheduleH1Records: true },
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
        include: { items: true, scheduleH1Records: true },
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
        // Track remaining availableUnits per batch across multiple lines in the same cart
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
            unitsPerStrip: med.unitsPerStrip,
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

        // Validate Schedule H1 requirements BEFORE mutating stock or saving invoice
        const h1Entries = validateScheduleH1ForCheckout(
          calculation.lines.map((l) => ({
            medicineName: l.medicineName,
            batchNumber: l.batchNumber,
            scheduleType: l.scheduleType,
            qtyUnits: l.qtyUnits,
          })),
          input.scheduleH1Entries,
        );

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
            throw new InsufficientStockError(
              line.batchNumber,
              0,
              line.qtyUnits,
            );
          }
        }

        const fiscalYear = getIndianFiscalYear(today);
        const [existingCount, latestInvoice] = await Promise.all([
          tx.salesInvoice.count({ where: tenantScope({ fiscalYear }) }),
          tx.salesInvoice.findFirst({
            where: tenantScope({ fiscalYear }),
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
          data: { lastInvoiceSeq: nextInvSeq },
        });
        const invoiceNumber = formatSequentialDocNumber(
          tenant.invoicePrefix,
          fiscalYear,
          nextInvSeq,
        );

        const firstH1 = h1Entries[0];
        const patientObj = linkedPatient ?? linkedRx?.patient ?? null;
        const explicitCustomerName = input.customerName?.trim();
        const useWalkInFallback = !explicitCustomerName || explicitCustomerName === "Walk-In Customer";
        const snapshotPatientName =
          patientObj?.fullName ??
          (useWalkInFallback && firstH1 ? firstH1.patientName : explicitCustomerName || "Walk-In Customer");
        const snapshotPatientAge = patientObj?.age ?? input.customerAge ?? firstH1?.patientAge ?? null;
        const snapshotPatientAddress =
          patientObj?.address ?? (input.customerAddress?.trim() || firstH1?.patientAddress || null);
        const snapshotDoctorName =
          linkedRx?.doctor.fullName ?? (input.doctorName?.trim() || firstH1?.doctorName || null);
        const snapshotDoctorQualification =
          linkedRx?.doctor.doctorQualification ??
          (input.doctorQualification?.trim() || firstH1?.doctorQualification || null);
        const snapshotDoctorRegNo =
          linkedRx?.doctor.medicalCouncilRegNo ?? (input.doctorRegNo?.trim() || firstH1?.doctorRegNo || null);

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
            paymentMode: input.paymentMode,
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
            snapshotPatientAge,
            snapshotPatientAddress,
            snapshotDoctorName,
            snapshotDoctorQualification,
            snapshotDoctorRegNo,
            isFinalized: true,
            clientTxnId: input.clientTxnId ?? null,
            createdById: session.userId,
            items: {
              create: calculation.lines.map((line) => ({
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

        // Create statutory Schedule H1 register rows
        if (h1Entries.length > 0) {
          for (const item of invoice.items) {
            const matchedLine = calculation.lines.find(
              (l) => l.medicineId === item.medicineId && l.batchId === item.batchId,
            );
            if (matchedLine?.scheduleType !== "H1") {
              continue;
            }
            const h1 = h1Entries.find(
              (entry) =>
                entry.medicineName === item.snapshotMedicineName &&
                entry.batchNumber === item.snapshotBatchNumber &&
                entry.dispensedQtyUnits === item.qtyUnits,
            );
            if (!h1) {
              throw new ScheduleH1ValidationError(
                `Missing Schedule H1 record for ${item.snapshotMedicineName}.`,
              );
            }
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
                recordedById: session.userId,
              },
            });
          }
        }

        if (linkedRx) {
          // Atomic handoff transition guard prevents double-dispensing the same e-Rx concurrently
          const transitioned = await tx.prescription.updateMany({
            where: {
              id: linkedRx.id,
              tenantId: session.tenantId,
              pharmacyHandoffStatus: { in: ["PENDING", "PARTIAL"] },
            },
            data: {
              pharmacyHandoffStatus: "DISPENSED",
              status: "DISPENSED",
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

        return invoice;
      });

      return NextResponse.json({ invoice: created }, { status: 201 });
    } catch (error) {
      if (
        error instanceof ExpiredBatchError ||
        error instanceof InsufficientStockError ||
        error instanceof ScheduleH1ValidationError
      ) {
        throw new DomainError(error.message, 400);
      }
      throw error;
    }
  },
);
