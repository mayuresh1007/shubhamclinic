import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, maskPhone, withPermission } from "@/lib/auth/api-guard";
import { hashPassword } from "@/lib/auth/password";
import { updateStaffSchema } from "@/lib/validation/admin";

export const PATCH = withPermission(
  "users:manage",
  async (
    { session, tenantScope },
    request: Request,
    context: { params: Promise<{ id: string }> },
  ) => {
    const { id } = await context.params;
    const body = await request.json();
    const input = updateStaffSchema.parse(body);

    const existing = await prisma.user.findFirst({
      where: tenantScope({ id }),
    });
    if (!existing) {
      throw new DomainError("Staff account not found.", 404);
    }

    if (existing.id === session.userId && input.isActive === false) {
      throw new DomainError("You cannot deactivate your own active Owner account.", 400);
    }
    if (existing.id === session.userId && input.role && input.role !== "OWNER") {
      throw new DomainError("You cannot downgrade your own Owner role.", 400);
    }

    const shouldBumpTokenVersion = Boolean(
      input.revokeSessions ||
        input.newPassword ||
        input.isActive === false ||
        (input.role && input.role !== existing.role),
    );

    const updateData: Prisma.UserUpdateInput = {
      ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
      ...(input.role !== undefined ? { role: input.role } : {}),
      ...(input.phone !== undefined ? { phone: input.phone || null } : {}),
      ...(input.doctorQualification !== undefined
        ? { doctorQualification: input.doctorQualification || null }
        : {}),
      ...(input.medicalCouncilRegNo !== undefined
        ? { medicalCouncilRegNo: input.medicalCouncilRegNo || null }
        : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.newPassword ? { passwordHash: hashPassword(input.newPassword) } : {}),
      ...(shouldBumpTokenVersion ? { tokenVersion: { increment: 1 } } : {}),
    };

    const action = input.revokeSessions
      ? "USER_REVOKED"
      : input.role && input.role !== existing.role
        ? "USER_ROLE_CHANGED"
        : "USER_UPDATED";

    const user = await prisma.$transaction(async (tx) => {
      const saved = await tx.user.update({
        where: { id: existing.id },
        data: updateData,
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
          updatedAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: session.tenantId,
          actorId: session.userId,
          actorRole: session.role,
          action,
          entityType: "users",
          entityId: saved.id,
          beforeJson: {
            fullName: existing.fullName,
            role: existing.role,
            isActive: existing.isActive,
            tokenVersion: existing.tokenVersion,
            phoneMasked: maskPhone(existing.phone),
          },
          afterJson: {
            fullName: saved.fullName,
            role: saved.role,
            isActive: saved.isActive,
            tokenVersion: saved.tokenVersion,
            phoneMasked: maskPhone(saved.phone),
            passwordReset: Boolean(input.newPassword),
            sessionsRevoked: shouldBumpTokenVersion,
          },
        },
      });

      return saved;
    });

    return NextResponse.json({ user });
  },
);
