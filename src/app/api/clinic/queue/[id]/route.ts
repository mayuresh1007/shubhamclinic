import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, withPermission } from "@/lib/auth/api-guard";
import { paiseToRupees } from "@/lib/domain/billing-math";
import { calculateOpdConsultationBilling } from "@/lib/domain/opd-billing";
import { updateQueueStatusSchema } from "@/lib/validation/clinic";

export const PATCH = withPermission(
  "consultations:write",
  async (
    { session, tenantScope },
    request: Request,
    context: { params: Promise<{ id: string }> },
  ) => {
    const { id } = await context.params;
    const body = await request.json();
    const input = updateQueueStatusSchema.parse(body);

    const existing = await prisma.consultation.findFirst({
      where: tenantScope({ id }),
    });

    if (!existing) {
      throw new DomainError("Consultation not found.", 404);
    }

    const updateData: Prisma.ConsultationUpdateInput = {};

    if (input.queueStatus) {
      updateData.queueStatus = input.queueStatus;
    }

    if (input.chiefComplaint !== undefined) {
      updateData.chiefComplaint = input.chiefComplaint;
    }

    if (input.consultationFee !== undefined || input.paymentMode !== undefined) {
      const allowedOpdModes = ["CASH", "UPI", "SPLIT", "CREDIT"] as const;
      type OpdPaymentMode = (typeof allowedOpdModes)[number];
      const nextPaymentMode: OpdPaymentMode =
        input.paymentMode ??
        (allowedOpdModes.includes(existing.paymentMode as OpdPaymentMode)
          ? (existing.paymentMode as OpdPaymentMode)
          : "CASH");
      const nextFeeRupees = input.consultationFee ?? existing.consultationFee.toFixed(2);

      try {
        const billing = calculateOpdConsultationBilling({
          consultationFeeRupees: nextFeeRupees,
          paymentMode: nextPaymentMode,
          cashAmountRupees:
            input.cashAmount ??
            (nextPaymentMode === "SPLIT" ? existing.cashAmount.toFixed(2) : undefined),
          upiAmountRupees:
            input.upiAmount ??
            (nextPaymentMode === "SPLIT" ? existing.upiAmount.toFixed(2) : undefined),
        });
        updateData.consultationFee = new Prisma.Decimal(paiseToRupees(billing.consultationFeePaise));
        updateData.paymentMode = nextPaymentMode;
        updateData.paymentStatus = billing.paymentStatus;
        updateData.cashAmount = new Prisma.Decimal(paiseToRupees(billing.cashPaise));
        updateData.upiAmount = new Prisma.Decimal(paiseToRupees(billing.upiPaise));
      } catch (error) {
        throw new DomainError(error instanceof Error ? error.message : "Invalid payment split.", 400);
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.consultation.update({
        where: { id: existing.id },
        data: updateData,
      });

      if (input.consultationFee !== undefined || input.paymentMode !== undefined) {
        await tx.auditLog.create({
          data: {
            tenantId: session.tenantId,
            actorId: session.userId,
            actorRole: session.role,
            action: "CONSULTATION_PAYMENT_UPDATED",
            entityType: "consultations",
            entityId: saved.id,
            beforeJson: {
              consultationFee: existing.consultationFee.toFixed(2),
              paymentMode: existing.paymentMode,
              paymentStatus: existing.paymentStatus,
              cashAmount: existing.cashAmount.toFixed(2),
              upiAmount: existing.upiAmount.toFixed(2),
            },
            afterJson: {
              consultationFee: saved.consultationFee.toFixed(2),
              paymentMode: saved.paymentMode,
              paymentStatus: saved.paymentStatus,
              cashAmount: saved.cashAmount.toFixed(2),
              upiAmount: saved.upiAmount.toFixed(2),
            },
          },
        });
      }

      return saved;
    });

    return NextResponse.json({ consultation: updated });
  },
);
