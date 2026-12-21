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

    if (input.paymentMode) {
      try {
        const billing = calculateOpdConsultationBilling({
          consultationFeeRupees: existing.consultationFee.toFixed(2),
          paymentMode: input.paymentMode,
          cashAmountRupees: input.cashAmount,
          upiAmountRupees: input.upiAmount,
        });
        updateData.paymentMode = input.paymentMode;
        updateData.paymentStatus = billing.paymentStatus;
        updateData.cashAmount = new Prisma.Decimal(paiseToRupees(billing.cashPaise));
        updateData.upiAmount = new Prisma.Decimal(paiseToRupees(billing.upiPaise));
      } catch (error) {
        throw new DomainError(error instanceof Error ? error.message : "Invalid payment split.", 400);
      }
    }

    const updated = await prisma.consultation.update({
      where: { id: existing.id },
      data: updateData,
    });

    return NextResponse.json({ consultation: updated });
  },
);
