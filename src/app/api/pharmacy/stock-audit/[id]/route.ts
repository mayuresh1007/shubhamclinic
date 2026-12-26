import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, withPermission } from "@/lib/auth/api-guard";
import { updateStockAuditSchema } from "@/lib/validation/inventory";

export const GET = withPermission(
  "inventory:adjust",
  async (
    { tenantScope },
    _request: Request,
    context: { params: Promise<{ id: string }> },
  ) => {
    const { id } = await context.params;
    const audit = await prisma.stockAuditSession.findFirst({
      where: tenantScope({ id }),
      include: {
        createdBy: { select: { fullName: true } },
        lines: {
          orderBy: [{ rackLocation: "asc" }, { medicine: { brandName: "asc" } }],
          include: {
            medicine: { select: { brandName: true, skuCode: true, unitsPerStrip: true } },
            batch: {
              select: {
                batchNumber: true,
                expiryDate: true,
                availableUnits: true,
                rackLocation: true,
                isQuarantined: true,
              },
            },
          },
        },
      },
    });

    if (!audit) {
      throw new DomainError("Stock audit session not found.", 404);
    }

    return NextResponse.json({
      session: {
        id: audit.id,
        auditNumber: audit.auditNumber,
        rackFilter: audit.rackFilter,
        status: audit.status,
        notes: audit.notes,
        createdByName: audit.createdBy.fullName,
        completedAt: audit.completedAt?.toISOString() ?? null,
        createdAt: audit.createdAt.toISOString(),
        lines: audit.lines.map((l) => ({
          id: l.id,
          medicineId: l.medicineId,
          medicineName: l.medicine.brandName,
          skuCode: l.medicine.skuCode,
          unitsPerStrip: l.medicine.unitsPerStrip,
          batchId: l.batchId,
          batchNumber: l.batch.batchNumber,
          expiryDate: l.batch.expiryDate.toISOString(),
          rackLocation: l.rackLocation ?? l.batch.rackLocation,
          systemUnits: l.systemUnits,
          currentLiveUnits: l.batch.availableUnits,
          countedUnits: l.countedUnits ?? l.systemUnits,
          varianceUnits: l.varianceUnits ?? 0,
          reasonCode: l.reasonCode,
          notes: l.notes,
        })),
      },
    });
  },
);

export const PATCH = withPermission(
  "inventory:adjust",
  async (
    { session, tenantScope },
    request: Request,
    context: { params: Promise<{ id: string }> },
  ) => {
    const { id } = await context.params;
    const body = await request.json();
    const input = updateStockAuditSchema.parse(body);

    const result = await prisma.$transaction(async (tx) => {
      const audit = await tx.stockAuditSession.findFirst({
        where: tenantScope({ id }),
        include: { lines: true },
      });
      if (!audit) {
        throw new DomainError("Stock audit session not found.", 404);
      }
      if (audit.status !== "OPEN") {
        throw new DomainError(`Audit session is already ${audit.status}.`, 409);
      }

      if (input.action === "CANCEL") {
        const cancelled = await tx.stockAuditSession.update({
          where: { id: audit.id },
          data: { status: "CANCELLED" },
        });
        return { id: cancelled.id, status: cancelled.status, adjustedLines: 0 };
      }

      const lineMap = new Map(audit.lines.map((l) => [l.id, l]));
      if (input.lines) {
        for (const item of input.lines) {
          const line = lineMap.get(item.lineId);
          if (!line) continue;
          const varianceUnits = item.countedUnits - line.systemUnits;
          await tx.stockAuditLine.update({
            where: { id: line.id },
            data: {
              countedUnits: item.countedUnits,
              varianceUnits,
              reasonCode:
                item.reasonCode ??
                (varianceUnits > 0
                  ? "AUDIT_SURPLUS"
                  : varianceUnits < 0
                    ? "AUDIT_SHORTAGE"
                    : null),
              notes: item.notes || null,
            },
          });
        }
      }

      if (input.action === "SAVE_COUNTS") {
        return { id: audit.id, status: "OPEN", adjustedLines: 0 };
      }

      // COMPLETE: apply variances atomically against live InventoryBatch rows
      const refreshedLines = await tx.stockAuditLine.findMany({
        where: { auditSessionId: audit.id, tenantId: session.tenantId },
      });

      let adjustedLines = 0;
      for (const line of refreshedLines) {
        const counted = line.countedUnits ?? line.systemUnits;
        const variance = counted - line.systemUnits;
        if (variance === 0) continue;

        const liveBatch = await tx.inventoryBatch.findUnique({
          where: { id: line.batchId },
          select: { id: true, availableUnits: true },
        });
        if (!liveBatch) continue;

        const nextUnits = liveBatch.availableUnits + variance;
        if (nextUnits < 0) {
          throw new DomainError(
            `Cannot apply variance ${variance}u — live stock changed to ${liveBatch.availableUnits}u.`,
            409,
          );
        }

        await tx.inventoryBatch.update({
          where: { id: liveBatch.id },
          data: { availableUnits: nextUnits },
        });

        await tx.stockAdjustment.create({
          data: {
            tenantId: session.tenantId,
            medicineId: line.medicineId,
            batchId: line.batchId,
            deltaUnits: variance,
            unitsBefore: liveBatch.availableUnits,
            unitsAfter: nextUnits,
            reasonCode: line.reasonCode ?? (variance > 0 ? "AUDIT_SURPLUS" : "AUDIT_SHORTAGE"),
            notes: line.notes || `Physical audit ${audit.auditNumber}`,
            auditSessionId: audit.id,
            adjustedById: session.userId,
          },
        });
        adjustedLines += 1;
      }

      await tx.stockAuditSession.update({
        where: { id: audit.id },
        data: { status: "COMPLETED", completedAt: new Date() },
      });

      await tx.auditLog.create({
        data: {
          tenantId: session.tenantId,
          actorId: session.userId,
          actorRole: session.role,
          action: "STOCK_AUDIT_COMPLETED",
          entityType: "stock_audit_sessions",
          entityId: audit.id,
          afterJson: {
            auditNumber: audit.auditNumber,
            rackFilter: audit.rackFilter,
            totalLines: refreshedLines.length,
            adjustedLines,
          },
        },
      });

      return { id: audit.id, status: "COMPLETED", adjustedLines };
    });

    return NextResponse.json({ result });
  },
);
