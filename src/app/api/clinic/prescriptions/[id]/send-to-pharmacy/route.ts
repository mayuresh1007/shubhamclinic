import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, withPermission } from "@/lib/auth/api-guard";

export const POST = withPermission(
  "prescriptions:write",
  async (
    { session, tenantScope },
    _request: Request,
    context: { params: Promise<{ id: string }> },
  ) => {
    const { id } = await context.params;

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.prescription.findFirst({
        where: tenantScope({ id }),
      });

      if (!existing) {
        throw new DomainError("Prescription not found.", 404);
      }

      // Atomic transition guard: never reset DISPENSED or CANCELLED prescriptions back to PENDING
      const sentAt = new Date();
      const transition = await tx.prescription.updateMany({
        where: {
          id: existing.id,
          tenantId: session.tenantId,
          pharmacyHandoffStatus: { in: ["DRAFT", "PENDING"] },
        },
        data: {
          pharmacyHandoffStatus: "PENDING",
          status: "PENDING",
          sentToPharmacyAt: sentAt,
        },
      });

      if (transition.count !== 1) {
        throw new DomainError(
          `Prescription cannot be sent to pharmacy from status ${existing.pharmacyHandoffStatus}.`,
          409,
        );
      }

      const handoff = await tx.prescription.findFirstOrThrow({
        where: tenantScope({ id: existing.id }),
      });

      if (existing.consultationId) {
        await tx.consultation.update({
          where: { id: existing.consultationId },
          data: { queueStatus: "COMPLETED" },
        });
      }

      await tx.auditLog.create({
        data: {
          tenantId: session.tenantId,
          actorId: session.userId,
          actorRole: session.role,
          action: "PRESCRIPTION_CREATED",
          entityType: "prescriptions",
          entityId: handoff.id,
          beforeJson: { pharmacyHandoffStatus: existing.pharmacyHandoffStatus },
          afterJson: {
            pharmacyHandoffStatus: "PENDING",
            sentToPharmacyAt: handoff.sentToPharmacyAt?.toISOString(),
          },
          reason: "One-click Send to Pharmacy handoff",
        },
      });

      return handoff;
    });

    return NextResponse.json({ prescription: updated });
  },
);
