import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, withPermission } from "@/lib/auth/api-guard";
import {
  computeUnitMrpPaise,
  paiseToRupees,
  rupeesToPaise,
} from "@/lib/domain/billing-math";
import { getIstDateString } from "@/lib/domain/ist-date";
import { openingStockBatchRequestSchema } from "@/lib/validation/inventory";

function dec(paise: bigint): Prisma.Decimal {
  return new Prisma.Decimal(paiseToRupees(paise));
}

export const POST = withPermission(
  "inventory:grn",
  async ({ session, tenantScope }, request: Request) => {
    const body = await request.json();
    const input = openingStockBatchRequestSchema.parse(body);

    const todayIst = getIstDateString();
    const medIds = Array.from(new Set(input.rows.map((r) => r.medicineId)));
    const distIds = Array.from(
      new Set(
        input.rows
          .map((r) => r.sourceDistributorId)
          .filter((v): v is string => Boolean(v)),
      ),
    );

    const result = await prisma.$transaction(async (tx) => {
      const [medicines, distributors] = await Promise.all([
        tx.medicine.findMany({
          where: tenantScope({ id: { in: medIds }, isActive: true }),
          select: { id: true, brandName: true, unitsPerStrip: true },
        }),
        distIds.length > 0
          ? tx.distributor.findMany({
              where: tenantScope({ id: { in: distIds } }),
              select: { id: true },
            })
          : Promise.resolve([]),
      ]);

      const medMap = new Map(medicines.map((m) => [m.id, m]));
      const validDistIds = new Set(distributors.map((d) => d.id));

      const processed: Array<{
        batchId: string;
        medicineName: string;
        batchNumber: string;
        qtyAdded: number;
      }> = [];

      for (const row of input.rows) {
        const med = medMap.get(row.medicineId);
        if (!med) {
          throw new DomainError(`Medicine ${row.medicineId} not found.`, 404);
        }
        if (row.sourceDistributorId && !validDistIds.has(row.sourceDistributorId)) {
          throw new DomainError("Selected source distributor does not belong to this store.", 400);
        }
        if (row.expiryDate <= todayIst) {
          throw new DomainError(
            `Opening stock batch ${row.batchNumber} expiry (${row.expiryDate}) must be after today IST (${todayIst}).`,
            400,
          );
        }

        const mrpStripPaise = rupeesToPaise(row.mrpPerStrip);
        const unitMrpPaise = computeUnitMrpPaise(mrpStripPaise, med.unitsPerStrip);
        const purchaseStripPaise = row.isSample ? 0n : rupeesToPaise(row.purchaseRatePerStrip);
        const landedUnitPaise = row.isSample
          ? 0n
          : computeUnitMrpPaise(purchaseStripPaise, med.unitsPerStrip);

        const expiryDate = new Date(`${row.expiryDate}T00:00:00.000Z`);
        const existingBatch = await tx.inventoryBatch.findUnique({
          where: {
            tenantId_medicineId_batchNumber: {
              tenantId: session.tenantId,
              medicineId: med.id,
              batchNumber: row.batchNumber,
            },
          },
        });

        const unitsBefore = existingBatch?.availableUnits ?? 0;
        let savedBatchId: string;
        let unitsAfter: number;

        if (existingBatch) {
          const updated = await tx.inventoryBatch.update({
            where: { id: existingBatch.id },
            data: {
              expiryDate,
              mrpPerStrip: dec(mrpStripPaise),
              unitMrp: dec(unitMrpPaise),
              purchaseRatePerStrip: dec(purchaseStripPaise),
              landedUnitCost: dec(landedUnitPaise),
              initialUnits: { increment: row.qtyUnits },
              availableUnits: { increment: row.qtyUnits },
              rackLocation: row.rackLocation || existingBatch.rackLocation,
              sourceDistributorId: row.sourceDistributorId ?? existingBatch.sourceDistributorId,
              isSample: row.isSample,
              isActive: true,
            },
            select: { id: true, availableUnits: true },
          });
          savedBatchId = updated.id;
          unitsAfter = updated.availableUnits;
        } else {
          const created = await tx.inventoryBatch.create({
            data: {
              tenantId: session.tenantId,
              medicineId: med.id,
              batchNumber: row.batchNumber,
              expiryDate,
              mrpPerStrip: dec(mrpStripPaise),
              unitMrp: dec(unitMrpPaise),
              purchaseRatePerStrip: dec(purchaseStripPaise),
              landedUnitCost: dec(landedUnitPaise),
              initialUnits: row.qtyUnits,
              availableUnits: row.qtyUnits,
              rackLocation: row.rackLocation || null,
              sourceDistributorId: row.sourceDistributorId ?? null,
              isSample: row.isSample,
              isActive: true,
            },
            select: { id: true, availableUnits: true },
          });
          savedBatchId = created.id;
          unitsAfter = created.availableUnits;
        }

        await tx.stockAdjustment.create({
          data: {
            tenantId: session.tenantId,
            medicineId: med.id,
            batchId: savedBatchId,
            deltaUnits: row.qtyUnits,
            unitsBefore,
            unitsAfter,
            reasonCode: "OPENING_STOCK",
            notes: input.notes || "Opening stock import",
            adjustedById: session.userId,
          },
        });

        processed.push({
          batchId: savedBatchId,
          medicineName: med.brandName,
          batchNumber: row.batchNumber,
          qtyAdded: row.qtyUnits,
        });
      }

      await tx.auditLog.create({
        data: {
          tenantId: session.tenantId,
          actorId: session.userId,
          actorRole: session.role,
          action: "OPENING_STOCK_IMPORTED",
          entityType: "inventory_batches",
          entityId: processed[0]!.batchId,
          afterJson: {
            rowCount: processed.length,
            totalUnitsAdded: processed.reduce((s, r) => s + r.qtyAdded, 0),
            sampleBatches: processed.slice(0, 5).map((r) => `${r.medicineName}:${r.batchNumber}`),
          },
          reason: input.notes || "Opening stock bulk entry / CSV import",
        },
      });

      return processed;
    });

    return NextResponse.json(
      {
        importedCount: result.length,
        totalUnitsAdded: result.reduce((s, r) => s + r.qtyAdded, 0),
        batches: result,
      },
      { status: 201 },
    );
  },
);
