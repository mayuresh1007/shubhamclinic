import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { maskPhone, withPermission } from "@/lib/auth/api-guard";
import { getNextSequenceNumber } from "@/lib/domain/invoice-number";
import { patientRegistrationSchema } from "@/lib/validation/clinic";

export const POST = withPermission(
  "patients:write",
  async ({ session, tenantScope }, request: Request) => {
    const body = await request.json();
    const input = patientRegistrationSchema.parse(body);

    const patient = await prisma.$transaction(async (tx) => {
      if (input.clientTxnId) {
        const existing = await tx.patient.findUnique({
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

      const [existingCount, latestPatient] = await Promise.all([
        tx.patient.count({ where: tenantScope({}) }),
        tx.patient.findFirst({
          where: tenantScope({}),
          orderBy: { uhid: "desc" },
          select: { uhid: true },
        }),
      ]);
      const nextUhidSeq = getNextSequenceNumber([latestPatient?.uhid], existingCount);
      const uhid = `UHID-${String(nextUhidSeq).padStart(4, "0")}`;

      const created = await tx.patient.create({
        data: {
          tenantId: session.tenantId,
          uhid,
          fullName: input.fullName,
          age: input.age,
          gender: input.gender,
          phone: input.phone,
          address: input.address,
          relationLabel: input.relationLabel || "Self",
          allergies: input.allergies,
          chronicConditions: input.chronicConditions,
          consentGivenAt: new Date(),
          consentVersion: input.consentVersion,
          clientTxnId: input.clientTxnId ?? null,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: session.tenantId,
          actorId: session.userId,
          actorRole: session.role,
          action: "PATIENT_CREATED",
          entityType: "patients",
          entityId: created.id,
          afterJson: {
            uhid: created.uhid,
            phoneMasked: maskPhone(created.phone),
            consentVersion: created.consentVersion,
            consentGivenAt: created.consentGivenAt.toISOString(),
            allergiesCount: created.allergies.length,
            chronicCount: created.chronicConditions.length,
          },
        },
      });

      return created;
    });

    return NextResponse.json({ patient }, { status: 201 });
  },
);
