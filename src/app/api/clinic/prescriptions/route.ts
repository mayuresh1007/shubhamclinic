import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, withPermission } from "@/lib/auth/api-guard";
import {
  formatSequentialDocNumber,
  getIndianFiscalYear,
  getNextSequenceNumber,
} from "@/lib/domain/invoice-number";
import { savePrescriptionSchema } from "@/lib/validation/clinic";

export const POST = withPermission(
  "prescriptions:write",
  async ({ session, tenantScope }, request: Request) => {
    const body = await request.json();
    const input = savePrescriptionSchema.parse(body);

    const prescription = await prisma.$transaction(async (tx) => {
      const consultation = await tx.consultation.findFirst({
        where: tenantScope({ id: input.consultationId }),
        include: { prescription: true },
      });

      if (!consultation) {
        throw new DomainError("Consultation not found.", 404);
      }

      await tx.consultation.update({
        where: { id: consultation.id },
        data: {
          diagnosis: input.diagnosis,
          vitalsJson: input.vitals ? (input.vitals as Prisma.InputJsonValue) : Prisma.JsonNull,
          queueStatus:
            consultation.queueStatus === "WAITING" ? "IN_CONSULTATION" : consultation.queueStatus,
        },
      });

      if (consultation.prescription) {
        const updated = await tx.prescription.update({
          where: { id: consultation.prescription.id },
          data: {
            vitalsJson: input.vitals ? (input.vitals as Prisma.InputJsonValue) : Prisma.JsonNull,
            diagnosis: input.diagnosis,
            instructionLanguage: input.instructionLanguage,
            notes: input.notes ?? null,
            followUpDate: input.followUpDate ? new Date(`${input.followUpDate}T00:00:00.000Z`) : null,
            itemsJson: input.items as unknown as Prisma.InputJsonValue,
          },
        });
        return updated;
      }

      const currentFy = getIndianFiscalYear();
      const [rxCount, latestRx] = await Promise.all([
        tx.prescription.count({ where: tenantScope({}) }),
        tx.prescription.findFirst({
          where: tenantScope({ prescriptionNumber: { startsWith: `RX/${currentFy}/` } }),
          orderBy: { prescriptionNumber: "desc" },
          select: { prescriptionNumber: true },
        }),
      ]);
      const nextRxSeq = getNextSequenceNumber([latestRx?.prescriptionNumber], rxCount);
      const prescriptionNumber = formatSequentialDocNumber("RX", currentFy, nextRxSeq);

      const created = await tx.prescription.create({
        data: {
          tenantId: session.tenantId,
          prescriptionNumber,
          consultationId: consultation.id,
          patientId: consultation.patientId,
          doctorId: consultation.doctorId,
          vitalsJson: input.vitals ? (input.vitals as Prisma.InputJsonValue) : Prisma.JsonNull,
          diagnosis: input.diagnosis,
          instructionLanguage: input.instructionLanguage,
          notes: input.notes ?? null,
          followUpDate: input.followUpDate ? new Date(`${input.followUpDate}T00:00:00.000Z`) : null,
          status: "PENDING",
          pharmacyHandoffStatus: "DRAFT",
          itemsJson: input.items as unknown as Prisma.InputJsonValue,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: session.tenantId,
          actorId: session.userId,
          actorRole: session.role,
          action: "PRESCRIPTION_CREATED",
          entityType: "prescriptions",
          entityId: created.id,
          afterJson: {
            prescriptionNumber,
            consultationId: consultation.id,
            diagnosis: input.diagnosis,
            itemCount: input.items.length,
            pharmacyHandoffStatus: created.pharmacyHandoffStatus,
          },
        },
      });

      return created;
    });

    return NextResponse.json({ prescription });
  },
);
