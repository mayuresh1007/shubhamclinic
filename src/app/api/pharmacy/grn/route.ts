import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, withAnyPermission, withPermission } from "@/lib/auth/api-guard";
import { hasPermission } from "@/lib/auth/rbac";
import {
  paiseToRupees,
  rupeesToPaise,
  type GstRatePercent,
} from "@/lib/domain/billing-math";
import {
  formatSequentialDocNumber,
  getIndianFiscalYear,
  getNextSequenceNumber,
} from "@/lib/domain/invoice-number";
import { getIstDateString } from "@/lib/domain/ist-date";
import {
  buildGrnInvoiceCalculation,
  computeWeightedAverageUnitCostPaise,
} from "@/lib/pharmacy/grn-domain";
import { createGrnRequestSchema } from "@/lib/validation/pharmacy";

function decimalFromPaise(paise: bigint): Prisma.Decimal {
  return new Prisma.Decimal(paiseToRupees(paise));
}

export const GET = withAnyPermission(
  ["inventory:grn", "purchase_rates:read", "reports:gst"],
  async ({ session, tenantScope }) => {
    const canViewPurchaseRates = hasPermission(session.role, "purchase_rates:read");

    const grns = await prisma.purchaseInvoice.findMany({
      where: tenantScope({}),
      take: 20,
      orderBy: [{ createdAt: "desc" }],
      include: {
        distributor: {
          select: { id: true, name: true, gstin: true, stateCode: true },
        },
        items: {
          include: {
            medicine: { select: { brandName: true, skuCode: true, unitsPerStrip: true } },
            batch: { select: { batchNumber: true, expiryDate: true, rackLocation: true } },
          },
        },
      },
    });

    const sanitized = grns.map((grn) => ({
      id: grn.id,
      grnNumber: grn.grnNumber,
      supplierInvoiceNo: grn.supplierInvoiceNo,
      invoiceDate: grn.invoiceDate.toISOString(),
      dueDate: grn.dueDate?.toISOString() ?? null,
      isInterState: grn.isInterState,
      paymentStatus: grn.paymentStatus,
      sourceType: grn.sourceType,
      distributor: grn.distributor,
      notes: grn.notes,
      ...(canViewPurchaseRates
        ? {
            subtotal: grn.subtotal.toFixed(2),
            taxableValue: grn.taxableValue.toFixed(2),
            tradeDiscountAmount: grn.tradeDiscountAmount.toFixed(2),
            cashDiscountAmount: grn.cashDiscountAmount.toFixed(2),
            cgstAmount: grn.cgstAmount.toFixed(2),
            sgstAmount: grn.sgstAmount.toFixed(2),
            igstAmount: grn.igstAmount.toFixed(2),
            roundOff: grn.roundOff.toFixed(2),
            grandTotal: grn.grandTotal.toFixed(2),
            paidAmount: grn.paidAmount.toFixed(2),
          }
        : {}),
      items: grn.items.map((item) => ({
        id: item.id,
        medicineName: item.medicine.brandName,
        skuCode: item.medicine.skuCode,
        batchNumber: item.batch.batchNumber,
        expiryDate: item.batch.expiryDate.toISOString(),
        rackLocation: item.batch.rackLocation,
        paidUnits: item.paidUnits,
        freeUnits: item.freeUnits,
        isSample: item.isSample,
        mrpPerStrip: item.mrpPerStrip.toFixed(2),
        gstRate: Number(item.gstRate.toString()),
        ...(canViewPurchaseRates
          ? {
              totalInvoiceCost: item.totalInvoiceCost.toFixed(2),
              tradeDiscountPct: Number(item.tradeDiscountPct.toString()),
              discountAmount: item.discountAmount.toFixed(2),
              landedUnitCost: item.landedUnitCost.toFixed(2),
              previousLandedUnitCost: item.previousLandedUnitCost?.toFixed(2) ?? null,
              rateVariancePct: item.rateVariancePct
                ? Number(item.rateVariancePct.toString())
                : null,
              marginPct: item.marginPct ? Number(item.marginPct.toString()) : null,
              lineTotal: item.lineTotal.toFixed(2),
            }
          : {}),
      })),
    }));

    return NextResponse.json({
      canViewPurchaseRates,
      grns: sanitized,
    });
  },
);

export const POST = withPermission(
  "inventory:grn",
  async ({ session, tenantScope }, request: Request) => {
    const body = await request.json();
    const input = createGrnRequestSchema.parse(body);

    if (input.clientTxnId) {
      const existing = await prisma.purchaseInvoice.findFirst({
        where: tenantScope({ clientTxnId: input.clientTxnId }),
      });
      if (existing) {
        return NextResponse.json({
          grn: { id: existing.id, grnNumber: existing.grnNumber },
          idempotent: true,
        });
      }
    }

    const canViewPurchaseRates = hasPermission(session.role, "purchase_rates:read");

    const result = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.findUnique({ where: { id: session.tenantId } });
      if (!tenant) {
        throw new DomainError("Tenant profile not found.", 404);
      }

      const distributor = await tx.distributor.findFirst({
        where: tenantScope({ id: input.distributorId, isActive: true }),
      });
      if (!distributor) {
        throw new DomainError("Selected distributor not found for this clinic.", 404);
      }

      const isInterState = input.isInterState ?? distributor.stateCode !== tenant.stateCode;

      const medIds = Array.from(new Set(input.items.map((i) => i.medicineId)));
      const [medicines, prevItems] = await Promise.all([
        tx.medicine.findMany({
          where: tenantScope({ id: { in: medIds }, isActive: true }),
        }),
        tx.purchaseInvoiceItem.findMany({
          where: tenantScope({ medicineId: { in: medIds }, isSample: false }),
          orderBy: [{ createdAt: "desc" }],
          select: { medicineId: true, landedUnitCost: true },
        }),
      ]);

      const medMap = new Map(medicines.map((m) => [m.id, m]));
      const prevRatePaiseMap = new Map<string, bigint>();
      for (const row of prevItems) {
        if (!prevRatePaiseMap.has(row.medicineId)) {
          prevRatePaiseMap.set(row.medicineId, rupeesToPaise(row.landedUnitCost.toFixed(2)));
        }
      }

      const lowMarginThresholdPct = Number(tenant.lowMarginThresholdPct.toString());
      const rateHikeAlertPct = Number(tenant.rateHikeAlertPct.toString());
      const todayIstDate = new Date(`${getIstDateString()}T00:00:00.000Z`);

      const domainLines = input.items.map((line) => {
        const med = medMap.get(line.medicineId);
        if (!med) {
          throw new DomainError(`Medicine ${line.medicineId} not found.`, 404);
        }

        const expiryDate = new Date(`${line.expiryDate}T00:00:00.000Z`);
        if (expiryDate <= todayIstDate) {
          throw new DomainError(
            `Cannot receive expired batch ${line.batchNumber} (${line.expiryDate}).`,
            400,
          );
        }

        return {
          medicineId: med.id,
          medicineName: med.brandName,
          batchNumber: line.batchNumber,
          expiryDate,
          paidUnits: line.paidUnits,
          freeUnits: line.freeUnits,
          totalInvoiceCostPaise: rupeesToPaise(line.totalInvoiceCost),
          tradeDiscountPct: line.tradeDiscountPct,
          flatDiscountPaise: rupeesToPaise(line.discountAmount),
          mrpPerStripPaise: rupeesToPaise(line.mrpPerStrip),
          unitsPerStrip: med.unitsPerStrip,
          gstRatePercent: line.gstRate as GstRatePercent,
          isSample: line.isSample,
          rackLocation: line.rackLocation,
          previousLandedUnitCostPaise: prevRatePaiseMap.get(med.id) ?? null,
          lowMarginThresholdPct,
          rateHikeAlertPct,
        };
      });

      const calc = buildGrnInvoiceCalculation({
        lines: domainLines,
        isInterState,
        cashDiscountPaise: rupeesToPaise(input.cashDiscountAmount),
      });

      const fiscalYear = getIndianFiscalYear(new Date(`${input.invoiceDate}T00:00:00.000Z`));
      const [existingGrnCount, latestGrn] = await Promise.all([
        tx.purchaseInvoice.count({ where: tenantScope({}) }),
        tx.purchaseInvoice.findFirst({
          where: tenantScope({ grnNumber: { startsWith: `GRN/${fiscalYear}/` } }),
          orderBy: { grnNumber: "desc" },
          select: { grnNumber: true },
        }),
      ]);
      const nextGrnSeq = getNextSequenceNumber([latestGrn?.grnNumber], existingGrnCount);
      const grnNumber = formatSequentialDocNumber("GRN", fiscalYear, nextGrnSeq);

      // Upsert inventory batches with weighted-average landed cost on re-receipt
      const resolvedBatchIds: string[] = [];
      for (const line of calc.lines) {
        const existingBatch = await tx.inventoryBatch.findUnique({
          where: {
            tenantId_medicineId_batchNumber: {
              tenantId: session.tenantId,
              medicineId: line.medicineId,
              batchNumber: line.batchNumber,
            },
          },
        });

        if (existingBatch) {
          const weightedLandedUnitPaise = line.isSample
            ? 0n
            : computeWeightedAverageUnitCostPaise(
                existingBatch.availableUnits,
                rupeesToPaise(existingBatch.landedUnitCost.toFixed(2)),
                line.totalReceivedUnits,
                line.landedUnitCostPaise,
              );

          const updatedBatch = await tx.inventoryBatch.update({
            where: { id: existingBatch.id },
            data: {
              expiryDate: line.expiryDate,
              mrpPerStrip: decimalFromPaise(line.mrpPerStripPaise),
              unitMrp: decimalFromPaise(line.unitMrpPaise),
              purchaseRatePerStrip: decimalFromPaise(line.purchaseRatePerStripPaise),
              landedUnitCost: decimalFromPaise(weightedLandedUnitPaise),
              initialUnits: { increment: line.totalReceivedUnits },
              availableUnits: { increment: line.totalReceivedUnits },
              isSample: line.isSample,
              sourceDistributorId: existingBatch.sourceDistributorId ?? distributor.id,
              rackLocation: line.rackLocation ?? existingBatch.rackLocation,
              isActive: true,
            },
          });
          resolvedBatchIds.push(updatedBatch.id);
        } else {
          const createdBatch = await tx.inventoryBatch.create({
            data: {
              tenantId: session.tenantId,
              medicineId: line.medicineId,
              batchNumber: line.batchNumber,
              expiryDate: line.expiryDate,
              mrpPerStrip: decimalFromPaise(line.mrpPerStripPaise),
              unitMrp: decimalFromPaise(line.unitMrpPaise),
              purchaseRatePerStrip: decimalFromPaise(line.purchaseRatePerStripPaise),
              landedUnitCost: decimalFromPaise(line.landedUnitCostPaise),
              initialUnits: line.totalReceivedUnits,
              availableUnits: line.totalReceivedUnits,
              isSample: line.isSample,
              sourceDistributorId: distributor.id,
              rackLocation: line.rackLocation ?? null,
              isActive: true,
            },
          });
          resolvedBatchIds.push(createdBatch.id);
        }
      }

      const grn = await tx.purchaseInvoice.create({
        data: {
          tenantId: session.tenantId,
          grnNumber,
          distributorId: distributor.id,
          supplierInvoiceNo: input.supplierInvoiceNo,
          invoiceDate: new Date(`${input.invoiceDate}T00:00:00.000Z`),
          dueDate: input.dueDate ? new Date(`${input.dueDate}T00:00:00.000Z`) : null,
          isInterState,
          subtotal: decimalFromPaise(calc.totals.taxablePaise),
          taxableValue: decimalFromPaise(calc.totals.taxablePaise),
          tradeDiscountAmount: decimalFromPaise(calc.tradeDiscountTotalPaise),
          cashDiscountAmount: decimalFromPaise(calc.cashDiscountPaise),
          cgstAmount: decimalFromPaise(calc.totals.cgstPaise),
          sgstAmount: decimalFromPaise(calc.totals.sgstPaise),
          igstAmount: decimalFromPaise(calc.totals.igstPaise),
          roundOff: decimalFromPaise(calc.totals.roundOffPaise),
          grandTotal: decimalFromPaise(calc.netPayablePaise),
          paidAmount:
            input.paymentStatus === "PAID"
              ? decimalFromPaise(calc.netPayablePaise)
              : new Prisma.Decimal("0.00"),
          paymentStatus: input.paymentStatus,
          sourceType: "GRN",
          notes: input.notes ?? null,
          clientTxnId: input.clientTxnId ?? null,
          createdById: session.userId,
          items: {
            create: calc.lines.map((line, index) => ({
              tenantId: session.tenantId,
              medicineId: line.medicineId,
              batchId: resolvedBatchIds[index]!,
              paidUnits: line.paidUnits,
              freeUnits: line.freeUnits,
              isSample: line.isSample,
              totalInvoiceCost: decimalFromPaise(line.totalInvoiceCostPaise),
              tradeDiscountPct: new Prisma.Decimal(line.tradeDiscountPct.toFixed(2)),
              discountAmount: decimalFromPaise(line.discountPaise),
              landedUnitCost: decimalFromPaise(line.landedUnitCostPaise),
              previousLandedUnitCost:
                line.previousLandedUnitCostPaise !== null
                  ? decimalFromPaise(line.previousLandedUnitCostPaise)
                  : null,
              rateVariancePct:
                line.rateVariancePct !== null
                  ? new Prisma.Decimal(line.rateVariancePct.toFixed(2))
                  : null,
              marginPct:
                line.marginPct !== null
                  ? new Prisma.Decimal(line.marginPct.toFixed(2))
                  : null,
              mrpPerStrip: decimalFromPaise(line.mrpPerStripPaise),
              gstRate: new Prisma.Decimal(line.gstRatePercent.toFixed(2)),
              taxableValue: decimalFromPaise(line.taxablePaise),
              cgstAmount: decimalFromPaise(line.cgstPaise),
              sgstAmount: decimalFromPaise(line.sgstPaise),
              igstAmount: decimalFromPaise(line.igstPaise),
              lineTotal: decimalFromPaise(line.lineTotalPaise),
            })),
          },
        },
        include: { items: true },
      });

      const rateHikeCount = calc.lines.filter((l) => l.isRateHikeAlert).length;
      const lowMarginCount = calc.lines.filter((l) => l.isLowMarginAlert).length;

      await tx.auditLog.create({
        data: {
          tenantId: session.tenantId,
          actorId: session.userId,
          actorRole: session.role,
          action: "GRN_POSTED",
          entityType: "purchase_invoices",
          entityId: grn.id,
          afterJson: {
            grnNumber: grn.grnNumber,
            distributorName: distributor.name,
            supplierInvoiceNo: grn.supplierInvoiceNo,
            itemCount: grn.items.length,
            isInterState,
            rateHikeCount,
            lowMarginCount,
          },
        },
      });

      return {
        id: grn.id,
        grnNumber: grn.grnNumber,
        itemCount: grn.items.length,
        isInterState: grn.isInterState,
        rateHikeCount,
        lowMarginCount,
        ...(canViewPurchaseRates
          ? {
              grandTotal: grn.grandTotal.toFixed(2),
              taxableValue: grn.taxableValue.toFixed(2),
            }
          : {}),
      };
    });

    return NextResponse.json({ grn: result }, { status: 201 });
  },
);
