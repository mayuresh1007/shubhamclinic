import { PaymentStatus, Prisma, QueueStatus, UserRole } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, withPermission } from "@/lib/auth/api-guard";
import { paiseToRupees, rupeesToPaise } from "@/lib/domain/billing-math";
import {
  formatSequentialDocNumber,
  getIndianFiscalYear,
  getNextSequenceNumber,
} from "@/lib/domain/invoice-number";
import { calculateOpdConsultationBilling } from "@/lib/domain/opd-billing";
import { createQueueTokenSchema } from "@/lib/validation/clinic";

function getUtcDayBounds(dateStr?: string | null) {
  const base = dateStr ? new Date(`${dateStr}T00:00:00.000Z`) : new Date();
  const start = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), 0, 0, 0));
  const end = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), 23, 59, 59, 999));
  return { start, end };
}

function computeBalancePaise(row: {
  consultationFee: Prisma.Decimal;
  cashAmount: Prisma.Decimal;
  upiAmount: Prisma.Decimal;
}): bigint {
  const fee = rupeesToPaise(row.consultationFee.toFixed(2));
  const paid =
    rupeesToPaise(row.cashAmount.toFixed(2)) +
    rupeesToPaise(row.upiAmount.toFixed(2));
  return fee > paid ? fee - paid : 0n;
}

export const GET = withPermission(
  "consultations:write",
  async ({ session, tenantScope }, request: Request) => {
    const { searchParams } = new URL(request.url);
    const unpaidOnly = searchParams.get("unpaidOnly") === "true";

    if (unpaidOnly) {
      const unpaidRows = await prisma.consultation.findMany({
        where: tenantScope({
          paymentStatus: { in: [PaymentStatus.PENDING, PaymentStatus.PARTIAL] },
          queueStatus: { not: QueueStatus.CANCELLED },
        }),
        orderBy: [{ visitDate: "desc" }, { createdAt: "desc" }],
        take: 100,
        include: {
          patient: {
            select: {
              id: true,
              uhid: true,
              fullName: true,
              age: true,
              gender: true,
              phone: true,
              relationLabel: true,
              allergies: true,
              chronicConditions: true,
            },
          },
          doctor: {
            select: {
              id: true,
              fullName: true,
              doctorQualification: true,
              medicalCouncilRegNo: true,
            },
          },
          prescription: {
            select: {
              id: true,
              prescriptionNumber: true,
              pharmacyHandoffStatus: true,
              status: true,
            },
          },
        },
      });

      let totalPendingPaise = 0n;
      const unpaidConsultations = unpaidRows.map((row) => {
        const balancePaise = computeBalancePaise(row);
        totalPendingPaise += balancePaise;
        return {
          ...row,
          balanceDue: paiseToRupees(balancePaise),
        };
      });

      return NextResponse.json({
        consultations: unpaidConsultations,
        unpaidSummary: {
          count: unpaidConsultations.length,
          totalPendingRupees: paiseToRupees(totalPendingPaise),
        },
      });
    }

    const { start, end } = getUtcDayBounds(searchParams.get("date"));

    const [consultations, doctors, tenant, unpaidAggRows] = await Promise.all([
      prisma.consultation.findMany({
        where: tenantScope({
          visitDate: { gte: start, lte: end },
        }),
        orderBy: [{ tokenNumber: "asc" }, { createdAt: "asc" }],
        include: {
          patient: {
            select: {
              id: true,
              uhid: true,
              fullName: true,
              age: true,
              gender: true,
              phone: true,
              relationLabel: true,
              allergies: true,
              chronicConditions: true,
            },
          },
          doctor: {
            select: {
              id: true,
              fullName: true,
              doctorQualification: true,
              medicalCouncilRegNo: true,
            },
          },
          prescription: {
            select: {
              id: true,
              prescriptionNumber: true,
              pharmacyHandoffStatus: true,
              status: true,
            },
          },
        },
      }),
      prisma.user.findMany({
        where: tenantScope({ role: UserRole.DOCTOR, isActive: true }),
        select: {
          id: true,
          fullName: true,
          doctorQualification: true,
          medicalCouncilRegNo: true,
        },
        orderBy: { fullName: "asc" },
      }),
      prisma.tenant.findUnique({
        where: { id: session.tenantId },
        select: {
          id: true,
          name: true,
          opdPrefix: true,
          currentFiscalYear: true,
        },
      }),
      prisma.consultation.findMany({
        where: tenantScope({
          paymentStatus: { in: [PaymentStatus.PENDING, PaymentStatus.PARTIAL] },
          queueStatus: { not: QueueStatus.CANCELLED },
        }),
        select: {
          consultationFee: true,
          cashAmount: true,
          upiAmount: true,
        },
      }),
    ]);

    let totalPendingPaise = 0n;
    for (const row of unpaidAggRows) {
      totalPendingPaise += computeBalancePaise(row);
    }

    const orderedDoctors = [...doctors].sort((a, b) => {
      const aIsDefault = a.fullName.toLowerCase().includes("shubham") ? 0 : 1;
      const bIsDefault = b.fullName.toLowerCase().includes("shubham") ? 0 : 1;
      if (aIsDefault !== bIsDefault) return aIsDefault - bIsDefault;
      return a.fullName.localeCompare(b.fullName);
    });

    return NextResponse.json({
      consultations,
      doctors: orderedDoctors,
      tenant,
      unpaidSummary: {
        count: unpaidAggRows.length,
        totalPendingRupees: paiseToRupees(totalPendingPaise),
      },
    });
  },
);

export const POST = withPermission(
  "consultations:write",
  async ({ session, tenantScope }, request: Request) => {
    const body = await request.json();
    const input = createQueueTokenSchema.parse(body);

    let billing;
    try {
      billing = calculateOpdConsultationBilling({
        consultationFeeRupees: input.consultationFee,
        paymentMode: input.paymentMode,
        cashAmountRupees: input.cashAmount,
        upiAmountRupees: input.upiAmount,
      });
    } catch (error) {
      throw new DomainError(error instanceof Error ? error.message : "Invalid OPD payment split.", 400);
    }

    const consultation = await prisma.$transaction(async (tx) => {
      if (input.clientTxnId) {
        const existing = await tx.consultation.findUnique({
          where: {
            tenantId_clientTxnId: {
              tenantId: session.tenantId,
              clientTxnId: input.clientTxnId,
            },
          },
        });
        if (existing) {
          return existing;
        }
      }

      const [patient, doctor] = await Promise.all([
        tx.patient.findFirst({
          where: tenantScope({ id: input.patientId }),
        }),
        tx.user.findFirst({
          where: tenantScope({ id: input.doctorId, role: UserRole.DOCTOR, isActive: true }),
        }),
      ]);

      if (!patient) {
        throw new DomainError("Patient not found in this clinic.", 404);
      }
      if (!doctor) {
        throw new DomainError("Doctor not found in this clinic.", 404);
      }

      const currentFy = getIndianFiscalYear();
      const [currentTenant, latestConsultation, fyCount] = await Promise.all([
        tx.tenant.findUniqueOrThrow({ where: { id: session.tenantId } }),
        tx.consultation.findFirst({
          where: tenantScope({ fiscalYear: currentFy }),
          orderBy: { receiptNumber: "desc" },
          select: { receiptNumber: true },
        }),
        tx.consultation.count({
          where: tenantScope({ fiscalYear: currentFy }),
        }),
      ]);

      const storedFloor = currentTenant.currentFiscalYear === currentFy ? currentTenant.lastOpdSeq : 0;
      const nextOpdSeq = getNextSequenceNumber(
        [latestConsultation?.receiptNumber],
        Math.max(storedFloor, fyCount),
      );
      await tx.tenant.update({
        where: { id: session.tenantId },
        data: {
          currentFiscalYear: currentFy,
          lastOpdSeq: nextOpdSeq,
        },
      });

      const receiptNumber = formatSequentialDocNumber(currentTenant.opdPrefix, currentFy, nextOpdSeq);

      const { start, end } = getUtcDayBounds();
      const maxTokenAgg = await tx.consultation.aggregate({
        where: tenantScope({ visitDate: { gte: start, lte: end } }),
        _max: { tokenNumber: true },
      });
      const tokenNumber = (maxTokenAgg._max.tokenNumber ?? 0) + 1;

      const created = await tx.consultation.create({
        data: {
          tenantId: session.tenantId,
          receiptNumber,
          fiscalYear: currentFy,
          patientId: patient.id,
          doctorId: doctor.id,
          tokenNumber,
          queueType: input.queueType,
          queueStatus: input.queueStatus ?? "WAITING",
          scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
          chiefComplaint: input.chiefComplaint,
          vitalsJson: input.vitals ? (input.vitals as Prisma.InputJsonValue) : Prisma.JsonNull,
          consultationFee: new Prisma.Decimal(paiseToRupees(billing.consultationFeePaise)),
          cashAmount: new Prisma.Decimal(paiseToRupees(billing.cashPaise)),
          upiAmount: new Prisma.Decimal(paiseToRupees(billing.upiPaise)),
          paymentMode: input.paymentMode,
          paymentStatus: billing.paymentStatus,
          snapshotDoctorName: doctor.fullName,
          snapshotDoctorQualification: doctor.doctorQualification,
          snapshotDoctorRegNo: doctor.medicalCouncilRegNo,
          snapshotPatientName: patient.fullName,
          clientTxnId: input.clientTxnId ?? null,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: session.tenantId,
          actorId: session.userId,
          actorRole: session.role,
          action: "CONSULTATION_CREATED",
          entityType: "consultations",
          entityId: created.id,
          afterJson: {
            receiptNumber,
            tokenNumber,
            queueType: input.queueType,
            queueStatus: created.queueStatus,
            gstExemptEntry74: true,
            fee: paiseToRupees(billing.consultationFeePaise),
            cash: paiseToRupees(billing.cashPaise),
            upi: paiseToRupees(billing.upiPaise),
          },
        },
      });

      return created;
    });

    return NextResponse.json({ consultation }, { status: 201 });
  },
);
