import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, maskPhone, withPermission } from "@/lib/auth/api-guard";
import { getNextSequenceNumber } from "@/lib/domain/invoice-number";
import { patientRegistrationSchema } from "@/lib/validation/clinic";

export const POST = withPermission(
  "patients:write",
  async ({ session, tenantScope }, request: Request) => {
    const body = await request.json();
    const input = patientRegistrationSchema.parse(body);

    const normalizedPhone = input.noPhone ? null : input.phone?.trim() || null;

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

      // Resolve familyGroupId strictly within the caller's tenant
      let familyGroupId: string | null = null;
      if (input.familyOfPatientId) {
        const anchor = await tx.patient.findFirst({
          where: tenantScope({ id: input.familyOfPatientId }),
          select: { id: true, familyGroupId: true },
        });
        if (!anchor) {
          throw new DomainError("Primary family member not found in this clinic.", 404);
        }
        familyGroupId = anchor.familyGroupId ?? anchor.id;
        if (!anchor.familyGroupId) {
          await tx.patient.updateMany({
            where: {
              id: anchor.id,
              tenantId: session.tenantId,
              familyGroupId: null,
            },
            data: { familyGroupId },
          });
        }
      } else if (normalizedPhone) {
        // Auto-link when reusing an existing household mobile number within the same clinic
        const existingHousehold = await tx.patient.findFirst({
          where: tenantScope({ phone: normalizedPhone }),
          orderBy: { createdAt: "asc" },
          select: { id: true, familyGroupId: true },
        });
        if (existingHousehold) {
          familyGroupId = existingHousehold.familyGroupId ?? existingHousehold.id;
          if (!existingHousehold.familyGroupId) {
            await tx.patient.updateMany({
              where: {
                id: existingHousehold.id,
                tenantId: session.tenantId,
                familyGroupId: null,
              },
              data: { familyGroupId },
            });
          }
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
          phone: normalizedPhone,
          address: input.address,
          familyGroupId,
          relationLabel:
            input.relationLabel || (input.familyOfPatientId ? "Family Member" : "Self"),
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
            hasPhone: Boolean(created.phone),
            familyGroupId: created.familyGroupId,
            linkedFromPatientId: input.familyOfPatientId ?? null,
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
