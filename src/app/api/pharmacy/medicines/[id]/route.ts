import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, withAnyPermission } from "@/lib/auth/api-guard";
import { normalizeSaltKey } from "@/lib/domain/salt-normalizer";
import { updateMedicineSchema } from "@/lib/validation/admin";

export const PATCH = withAnyPermission(
  ["inventory:grn", "tenant:manage"],
  async (
    { session, tenantScope },
    request: Request,
    context: { params: Promise<{ id: string }> },
  ) => {
    const { id } = await context.params;
    const body = await request.json();
    const input = updateMedicineSchema.parse(body);

    const existing = await prisma.medicine.findFirst({
      where: tenantScope({ id }),
    });
    if (!existing) {
      throw new DomainError("Medicine not found for this store.", 404);
    }

    const nextComposition = input.composition ?? existing.composition;
    const nextGeneric = input.genericName ?? existing.genericName;
    const nextSaltKey = normalizeSaltKey(nextComposition, nextGeneric);

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.medicine.update({
        where: { id: existing.id },
        data: {
          ...(input.barcode !== undefined ? { barcode: input.barcode || null } : {}),
          ...(input.brandName !== undefined ? { brandName: input.brandName } : {}),
          ...(input.genericName !== undefined ? { genericName: input.genericName } : {}),
          ...(input.manufacturer !== undefined ? { manufacturer: input.manufacturer } : {}),
          ...(input.composition !== undefined ? { composition: input.composition } : {}),
          normalizedSaltKey: nextSaltKey,
          ...(input.hsnCode !== undefined ? { hsnCode: input.hsnCode } : {}),
          ...(input.gstRate !== undefined
            ? { gstRate: new Prisma.Decimal(input.gstRate.toFixed(2)) }
            : {}),
          ...(input.scheduleType !== undefined ? { scheduleType: input.scheduleType } : {}),
          ...(input.dosageForm !== undefined ? { dosageForm: input.dosageForm } : {}),
          ...(input.packLabel !== undefined ? { packLabel: input.packLabel } : {}),
          ...(input.unitsPerStrip !== undefined ? { unitsPerStrip: input.unitsPerStrip } : {}),
          ...(input.reorderLevelUnits !== undefined
            ? { reorderLevelUnits: input.reorderLevelUnits }
            : {}),
          ...(input.maxStockLevelUnits !== undefined
            ? { maxStockLevelUnits: input.maxStockLevelUnits }
            : {}),
          ...(input.defaultRackLocation !== undefined
            ? { defaultRackLocation: input.defaultRackLocation || null }
            : {}),
          ...(input.isChronic !== undefined ? { isChronic: input.isChronic } : {}),
          ...(input.defaultRefillDays !== undefined
            ? { defaultRefillDays: input.defaultRefillDays }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: session.tenantId,
          actorId: session.userId,
          actorRole: session.role,
          action: "MEDICINE_UPDATED",
          entityType: "medicines",
          entityId: saved.id,
          beforeJson: {
            brandName: existing.brandName,
            hsnCode: existing.hsnCode,
            gstRate: Number(existing.gstRate.toString()),
            scheduleType: existing.scheduleType,
            reorderLevelUnits: existing.reorderLevelUnits,
            isActive: existing.isActive,
          },
          afterJson: {
            brandName: saved.brandName,
            hsnCode: saved.hsnCode,
            gstRate: Number(saved.gstRate.toString()),
            scheduleType: saved.scheduleType,
            reorderLevelUnits: saved.reorderLevelUnits,
            isActive: saved.isActive,
          },
        },
      });

      return saved;
    });

    return NextResponse.json({
      medicine: {
        ...updated,
        gstRate: Number(updated.gstRate.toString()),
      },
    });
  },
);
