import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, withPermission } from "@/lib/auth/api-guard";

export const GET = withPermission(
  "prescriptions:write",
  async (
    { tenantScope },
    _request: Request,
    context: { params: Promise<{ id: string }> },
  ) => {
    const { id: consultationId } = await context.params;

    const consultation = await prisma.consultation.findFirst({
      where: tenantScope({ id: consultationId }),
      include: {
        patient: true,
        doctor: {
          select: {
            id: true,
            fullName: true,
            doctorQualification: true,
            medicalCouncilRegNo: true,
          },
        },
        prescription: true,
        tenant: {
          select: {
            id: true,
            name: true,
            legalName: true,
            address: true,
            city: true,
            pincode: true,
            phone: true,
          },
        },
      },
    });

    if (!consultation) {
      throw new DomainError("Consultation not found.", 404);
    }

    return NextResponse.json({ consultation });
  },
);
