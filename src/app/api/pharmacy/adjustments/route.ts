import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, withAnyPermission, withPermission } from "@/lib/auth/api-guard";
import { createStockAdjustmentSchema } from "@/lib/validation/inventory";

export const GET = withAnyPermission(
  ["inventory:adjust", "inventory:grn", "reports:gst", "audit_logs:read"],
  async ({ tenantScope }, request: Request) => {
    const url = new URL(request.url);
    const limitRaw = Number(url.searchParams.get("limit") ?? "60");
    const take = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 200) : 60;

    const adjustments = await prisma.stockAdjustment.findMany({
      where: tenantScope({}),
      orderBy: [{ createdAt: "desc" }],
      take,
      include: {
        medicine: { select: { brandName: true, skuCode: true } },
        batch: { select: { batchNumber: true, rackLocation: true } },
        adjustedBy: { select: { fullName: true, role: true } },
      },
    });

    return NextResponse.json({
      adjustments: adjustments.map((a) => ({
        id: a.id,
        medicineName: a.medicine.brandName,
        skuCode: a.medicine.skuCode,
        batchNumber: a.batch.batchNumber,
        rackLocation: a.batch.rackLocation,
        deltaUnits: a.deltaUnits,
        unitsBefore: a.unitsBefore,
        unitsAfter: a.unitsAfter,
        reasonCode: a.reasonCode,
        notes: a.notes,
        adjustedByName: a.adjustedBy.fullName,
        adjustedByRole: a.adjustedBy.role,
        createdAt: a.createdAt.toISOString(),
      })),
    });
  },
);

export const POST = withPermission(
  "inventory:adjust",
  async ({ session, tenantScope }, request: Request) => {
    const body = await request.json();
    const input = createStockAdjustmentSchema.parse(body);

    const saved = await prisma.$transaction(async (tx) => {
      const batch = await tx.inventoryBatch.findFirst({
        where: tenantScope({ id: input.batchId }),
        include: { medicine: { select: { id: true, brandName: true } } },
      });
      if (!batch) {
        throw new DomainError("Batch not found for this store.", 404);
      }

      const nextUnits = batch.availableUnits + input.deltaUnits;
      if (nextUnits < 0) {
        throw new DomainError(
          `Adjustment would drop stock below 0 (available ${batch.availableUnits}u, delta ${input.deltaUnits}u).`,
          400,
        );
      }

      if (input.deltaUnits < 0) {
        const decResult = await tx.inventoryBatch.updateMany({
          where: {
            id: batch.id,
            tenantId: session.tenantId,
            availableUnits: { gte: Math.abs(input.deltaUnits) },
          },
          data: {
            availableUnits: { decrement: Math.abs(input.deltaUnits) },
            ...(input.quarantineAction === "QUARANTINE"
              ? {
                  isQuarantined: true,
                  quarantineReason: input.notes || input.reasonCode,
                  quarantinedAt: new Date(),
                }
              : input.quarantineAction === "RELEASE"
                ? {
                    isQuarantined: false,
                    quarantineReason: null,
                    quarantinedAt: null,
                  }
                : {}),
          },
        });
        if (decResult.count !== 1) {
          throw new DomainError("Stock changed concurrently—refresh and retry.", 409);
        }
      } else {
        await tx.inventoryBatch.update({
          where: { id: batch.id },
          data: {
            ...(input.deltaUnits > 0 ? { availableUnits: { increment: input.deltaUnits } } : {}),
            ...(input.quarantineAction === "QUARANTINE"
              ? {
                  isQuarantined: true,
                  quarantineReason: input.notes || input.reasonCode,
                  quarantinedAt: new Date(),
                }
              : input.quarantineAction === "RELEASE"
                ? {
                    isQuarantined: false,
                    quarantineReason: null,
                    quarantinedAt: null,
                  }
                : {}),
          },
        });
      }

      const updatedBatch = await tx.inventoryBatch.findUniqueOrThrow({
        where: { id: batch.id },
        select: { availableUnits: true, isQuarantined: true, quarantineReason: true },
      });

      const adjustment = await tx.stockAdjustment.create({
        data: {
          tenantId: session.tenantId,
          medicineId: batch.medicineId,
          batchId: batch.id,
          deltaUnits: input.deltaUnits,
          unitsBefore: batch.availableUnits,
          unitsAfter: updatedBatch.availableUnits,
          reasonCode: input.reasonCode,
          notes: input.notes || null,
          adjustedById: session.userId,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: session.tenantId,
          actorId: session.userId,
          actorRole: session.role,
          action: "STOCK_ADJUSTED",
          entityType: "inventory_batches",
          entityId: batch.id,
          beforeJson: {
            availableUnits: batch.availableUnits,
            isQuarantined: batch.isQuarantined,
          },
          afterJson: {
            availableUnits: updatedBatch.availableUnits,
            deltaUnits: input.deltaUnits,
            reasonCode: input.reasonCode,
            isQuarantined: updatedBatch.isQuarantined,
            quarantineAction: input.quarantineAction,
          },
          reason: input.notes || input.reasonCode,
        },
      });

      return {
        adjustment,
        batch: {
          id: batch.id,
          medicineName: batch.medicine.brandName,
          batchNumber: batch.batchNumber,
          availableUnits: updatedBatch.availableUnits,
          isQuarantined: updatedBatch.isQuarantined,
        },
      };
    });

    return NextResponse.json(saved, { status: 201 });
  },
);
