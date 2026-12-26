import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, maskPhone, withPermission } from "@/lib/auth/api-guard";
import { hashPassword } from "@/lib/auth/password";
import { createStaffSchema } from "@/lib/validation/admin";

export const GET = withPermission("users:manage", async ({ tenantScope }) => {
  const users = await prisma.user.findMany({
    where: tenantScope({}),
    orderBy: [{ isActive: "desc" }, { role: "asc" }, { fullName: "asc" }],
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      phone: true,
      doctorQualification: true,
      medicalCouncilRegNo: true,
      tokenVersion: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return NextResponse.json({ users });
});

export const POST = withPermission("users:manage", async ({ session, tenantScope }, request: Request) => {
  const body = await request.json();
  const input = createStaffSchema.parse(body);

  const duplicate = await prisma.user.findFirst({
    where: tenantScope({ email: input.email }),
    select: { id: true },
  });
  if (duplicate) {
    throw new DomainError(`Staff account with email ${input.email} already exists.`, 409);
  }

  const passwordHash = hashPassword(input.password);

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        tenantId: session.tenantId,
        email: input.email,
        passwordHash,
        fullName: input.fullName,
        role: input.role,
        phone: input.phone || null,
        doctorQualification: input.doctorQualification || null,
        medicalCouncilRegNo: input.medicalCouncilRegNo || null,
        isActive: true,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        phone: true,
        doctorQualification: true,
        medicalCouncilRegNo: true,
        tokenVersion: true,
        isActive: true,
        createdAt: true,
      },
    });

    await tx.auditLog.create({
      data: {
        tenantId: session.tenantId,
        actorId: session.userId,
        actorRole: session.role,
        action: "USER_CREATED",
        entityType: "users",
        entityId: created.id,
        afterJson: {
          fullName: created.fullName,
          role: created.role,
          email: created.email,
          phoneMasked: maskPhone(created.phone),
        },
      },
    });

    return created;
  });

  return NextResponse.json({ user }, { status: 201 });
});
