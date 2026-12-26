import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, withAnyPermission, withPermission } from "@/lib/auth/api-guard";
import { paiseToRupees, rupeesToPaise } from "@/lib/domain/billing-math";
import {
  formatSequentialDocNumber,
  getIndianFiscalYear,
  getNextSequenceNumber,
} from "@/lib/domain/invoice-number";
import { getMedicalStoreDisplayName } from "@/lib/domain/tenant-display";
import { buildSalesReturnCalculation } from "@/lib/pharmacy/sales-return";
import { createSalesReturnSchema } from "@/lib/validation/pharmacy";

function decimalFromPaise(paise: bigint): Prisma.Decimal {
  return new Prisma.Decimal(paiseToRupees(paise));
}

export const GET = withAnyPermission(
  ["pos:return", "reports:gst", "pos:bill"],
  async ({ tenantScope }, request: Request) => {
    const url = new URL(request.url);
    const limitParam = Number(url.searchParams.get("limit") ?? "30");
    const take = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 100) : 30;

    const returns = await prisma.salesInvoice.findMany({
      where: tenantScope({ invoiceType: "RETURN" as const }),
      orderBy: [{ finalizedAt: "desc" }],
      take,
      select: {
        id: true,
        invoiceNumber: true,
        fiscalYear: true,
        returnReason: true,
        paymentMode: true,
        paymentStatus: true,
        grandTotal: true,
        snapshotPatientName: true,
        finalizedAt: true,
        originalInvoice: {
          select: {
            id: true,
            invoiceNumber: true,
          },
        },
        items: {
          select: {
            id: true,
            snapshotMedicineName: true,
            snapshotBatchNumber: true,
            qtyUnits: true,
            lineTotal: true,
          },
        },
      },
    });

    return NextResponse.json({ returns });
  },
);

export const POST = withPermission(
  "pos:return",
  async ({ session, tenantScope }, request: Request) => {
    const body = await request.json();
    const input = createSalesReturnSchema.parse(body);

    // Prevent splitting one original line across duplicate entries to bypass return cap
    const seenIds = new Set<string>();
    for (const reqLine of input.items) {
      if (seenIds.has(reqLine.originalItemId)) {
        throw new DomainError("Duplicate invoice line item in return request.", 400);
      }
      seenIds.add(reqLine.originalItemId);
    }

    const creditNote = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.findUnique({
        where: { id: session.tenantId },
      });
      if (!tenant) {
        throw new DomainError("Tenant clinic & medical store profile not found.", 404);
      }

      const original = await tx.salesInvoice.findFirst({
        where: tenantScope({
          id: input.originalInvoiceId,
          invoiceType: "SALE" as const,
          isFinalized: true,
        }),
        include: {
          items: {
            include: {
              batch: {
                select: { id: true, landedUnitCost: true },
              },
            },
          },
          returns: {
            where: { invoiceType: "RETURN" },
            include: {
              items: {
                select: {
                  originalSalesInvoiceItemId: true,
                  qtyUnits: true,
                },
              },
            },
          },
        },
      });
      if (!original) {
        throw new DomainError("Original finalized sales invoice not found.", 404);
      }

      const alreadyReturnedMap = new Map<string, number>();
      for (const ret of original.returns) {
        for (const rItem of ret.items) {
          if (!rItem.originalSalesInvoiceItemId) continue;
          alreadyReturnedMap.set(
            rItem.originalSalesInvoiceItemId,
            (alreadyReturnedMap.get(rItem.originalSalesInvoiceItemId) ?? 0) + rItem.qtyUnits,
          );
        }
      }

      const originalItemMap = new Map(original.items.map((item) => [item.id, item]));
      const calcInput = input.items.map((reqItem) => {
        const origItem = originalItemMap.get(reqItem.originalItemId);
        if (!origItem) {
          throw new DomainError(
            `Line item ${reqItem.originalItemId} does not belong to invoice ${original.invoiceNumber}.`,
            404,
          );
        }
        const landedUnitCostDecimal = origItem.snapshotLandedUnitCost ?? origItem.batch.landedUnitCost;
        return {
          original: {
            originalItemId: origItem.id,
            medicineId: origItem.medicineId,
            batchId: origItem.batchId,
            medicineName: origItem.snapshotMedicineName,
            hsnCode: origItem.snapshotHsnCode,
            batchNumber: origItem.snapshotBatchNumber,
            expiryDate: origItem.snapshotExpiryDate,
            unitsPerStrip: origItem.snapshotUnitsPerStrip,
            mrpPerStripPaise: rupeesToPaise(origItem.snapshotMrpPerStrip.toFixed(2)),
            unitMrpPaise: rupeesToPaise(origItem.unitMrp.toFixed(2)),
            unitBilledPricePaise: rupeesToPaise(origItem.unitBilledPrice.toFixed(2)),
            landedUnitCostPaise: rupeesToPaise(landedUnitCostDecimal.toFixed(2)),
            soldQtyUnits: origItem.qtyUnits,
            alreadyReturnedQtyUnits: alreadyReturnedMap.get(origItem.id) ?? 0,
            gstRatePercent: Number(origItem.gstRate.toString()) as 0 | 5 | 12 | 18,
            originalLineGrossPaise: rupeesToPaise(origItem.lineTotal.toFixed(2)),
          },
          returnQtyUnits: reqItem.returnQtyUnits,
        };
      });

      let calculation;
      try {
        calculation = buildSalesReturnCalculation({
          items: calcInput,
          isInterState: original.isInterState,
        });
      } catch (err) {
        throw new DomainError(err instanceof Error ? err.message : "Invalid return request.", 400);
      }

      // Restore integer base units atomically to the exact original batchId
      for (const line of calculation.lines) {
        const updated = await tx.inventoryBatch.updateMany({
          where: {
            id: line.batchId,
            tenantId: session.tenantId,
          },
          data: {
            availableUnits: { increment: line.qtyUnits },
          },
        });
        if (updated.count !== 1) {
          throw new DomainError(`Original batch ${line.batchNumber} could not be updated.`, 409);
        }
      }

      const today = new Date();
      const fiscalYear = getIndianFiscalYear(today);
      const [existingCnCount, latestCn] = await Promise.all([
        tx.salesInvoice.count({
          where: tenantScope({ fiscalYear, invoiceType: "RETURN" as const }),
        }),
        tx.salesInvoice.findFirst({
          where: tenantScope({ fiscalYear, invoiceType: "RETURN" as const }),
          orderBy: { invoiceNumber: "desc" },
          select: { invoiceNumber: true },
        }),
      ]);
      const storedCnFloor = tenant.currentFiscalYear === fiscalYear ? tenant.lastCreditNoteSeq : 0;
      const nextCnSeq = getNextSequenceNumber(
        [latestCn?.invoiceNumber],
        Math.max(storedCnFloor, existingCnCount),
      );
      await tx.tenant.update({
        where: { id: session.tenantId },
        data: {
          lastCreditNoteSeq: nextCnSeq,
          ...(tenant.currentFiscalYear !== fiscalYear
            ? { currentFiscalYear: fiscalYear, lastInvoiceSeq: 0 }
            : {}),
        },
      });
      const creditNoteNumber = formatSequentialDocNumber(
        tenant.creditNotePrefix,
        fiscalYear,
        nextCnSeq,
      );

      const grandTotalPaise = calculation.totals.grandTotalPaise;
      const cashPaise = input.refundMode === "CASH" ? grandTotalPaise : 0n;
      const upiPaise = input.refundMode === "UPI" ? grandTotalPaise : 0n;
      const cardPaise = input.refundMode === "CARD" ? grandTotalPaise : 0n;
      const creditPaise = input.refundMode === "CREDIT" ? grandTotalPaise : 0n;
      const paidPaise = cashPaise + upiPaise + cardPaise;

      const created = await tx.salesInvoice.create({
        data: {
          tenantId: session.tenantId,
          invoiceNumber: creditNoteNumber,
          fiscalYear,
          invoiceType: "RETURN",
          originalInvoiceId: original.id,
          returnReason: input.returnReason,
          patientId: original.patientId,
          consultationId: original.consultationId,
          prescriptionId: original.prescriptionId,
          isInterState: original.isInterState,
          customerGstin: original.customerGstin,
          customerPhone: original.customerPhone,
          paymentMode: input.refundMode,
          paymentStatus: "REFUNDED",
          cashAmount: decimalFromPaise(cashPaise),
          upiAmount: decimalFromPaise(upiPaise),
          cardAmount: decimalFromPaise(cardPaise),
          creditAmount: decimalFromPaise(creditPaise),
          paidAmount: decimalFromPaise(paidPaise),
          taxableValue: decimalFromPaise(calculation.totals.taxablePaise),
          discountAmount: new Prisma.Decimal("0.00"),
          cgstAmount: decimalFromPaise(calculation.totals.cgstPaise),
          sgstAmount: decimalFromPaise(calculation.totals.sgstPaise),
          igstAmount: decimalFromPaise(calculation.totals.igstPaise),
          roundOff: decimalFromPaise(calculation.totals.roundOffPaise),
          grandTotal: decimalFromPaise(grandTotalPaise),
          snapshotStoreName: getMedicalStoreDisplayName(tenant.name),
          snapshotStoreGstin: tenant.gstin,
          snapshotDl20: tenant.drugLicense20,
          snapshotDl20B: tenant.drugLicense20B,
          snapshotDl21: tenant.drugLicense21,
          snapshotDl21B: tenant.drugLicense21B,
          snapshotPatientName: original.snapshotPatientName,
          snapshotPatientPhone: original.snapshotPatientPhone,
          snapshotPatientAge: original.snapshotPatientAge,
          snapshotPatientAddress: original.snapshotPatientAddress,
          snapshotDoctorName: original.snapshotDoctorName,
          snapshotDoctorQualification: original.snapshotDoctorQualification,
          snapshotDoctorRegNo: original.snapshotDoctorRegNo,
          isFinalized: true,
          createdById: session.userId,
          items: {
            create: calculation.lines.map((line) => ({
              tenantId: session.tenantId,
              originalSalesInvoiceItemId: line.originalItemId,
              medicineId: line.medicineId,
              batchId: line.batchId,
              qtyUnits: line.qtyUnits,
              isLoose: line.isLoose,
              snapshotMedicineName: line.medicineName,
              snapshotHsnCode: line.hsnCode,
              snapshotBatchNumber: line.batchNumber,
              snapshotExpiryDate: line.expiryDate,
              snapshotUnitsPerStrip: line.unitsPerStrip,
              snapshotMrpPerStrip: decimalFromPaise(line.mrpPerStripPaise),
              snapshotLandedUnitCost: decimalFromPaise(line.landedUnitCostPaise),
              unitMrp: decimalFromPaise(line.unitMrpPaise),
              unitBilledPrice: decimalFromPaise(line.unitBilledPricePaise),
              discountAmount: new Prisma.Decimal("0.00"),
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
          originalInvoice: { select: { invoiceNumber: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: session.tenantId,
          actorId: session.userId,
          actorRole: session.role,
          action: "INVOICE_RETURNED",
          entityType: "sales_invoices",
          entityId: created.id,
          afterJson: {
            creditNoteNumber: created.invoiceNumber,
            originalInvoiceNumber: original.invoiceNumber,
            refundMode: input.refundMode,
            returnReason: input.returnReason,
            grandTotal: created.grandTotal.toFixed(2),
            itemCount: created.items.length,
          },
        },
      });

      return created;
    });

    return NextResponse.json({ creditNote }, { status: 201 });
  },
);
