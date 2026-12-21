import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, maskPhone, withAnyPermission } from "@/lib/auth/api-guard";
import { updateDistributorInputSchema } from "@/lib/validation/pharmacy";

export const PATCH = withAnyPermission(
  ["inventory:grn", "tenant:manage"],
  async (
    { session, tenantScope },
    request: Request,
    context: { params: Promise<{ id: string }> },
  ) => {
    const { id } = await context.params;
    const body = await request.json();
    const input = updateDistributorInputSchema.parse(body);

    const existing = await prisma.distributor.findFirst({
      where: tenantScope({ id }),
    });

    if (!existing) {
      throw new DomainError("Distributor not found for this clinic.", 404);
    }

    const nextGstin = input.gstin ?? existing.gstin;
    const nextStateCode =
      input.stateCode ?? (input.gstin ? input.gstin.slice(0, 2) : existing.stateCode);

    if (nextGstin.slice(0, 2) !== nextStateCode) {
      throw new DomainError(
        `State code (${nextStateCode}) must match the first 2 digits of GSTIN (${nextGstin.slice(0, 2)}).`,
        400,
      );
    }

    if (input.gstin && input.gstin !== existing.gstin) {
      const duplicate = await prisma.distributor.findFirst({
        where: tenantScope({ gstin: input.gstin, NOT: { id } }),
        select: { id: true, name: true },
      });
      if (duplicate) {
        throw new DomainError(
          `Another distributor ("${duplicate.name}") already uses GSTIN ${input.gstin}.`,
          409,
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.distributor.update({
        where: { id: existing.id },
        data: {
          name: input.name ?? existing.name,
          gstin: nextGstin,
          stateCode: nextStateCode,
          drugLicenseNo: input.drugLicenseNo ?? existing.drugLicenseNo,
          phone: input.phone ?? existing.phone,
          email: input.email !== undefined ? input.email || null : existing.email,
          address: input.address ?? existing.address,
          isActive: input.isActive !== undefined ? input.isActive : existing.isActive,
        },
        select: {
          id: true,
          name: true,
          gstin: true,
          stateCode: true,
          drugLicenseNo: true,
          phone: true,
          email: true,
          address: true,
          isActive: true,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: session.tenantId,
          actorId: session.userId,
          actorRole: session.role,
          action: "DISTRIBUTOR_UPDATED",
          entityType: "distributors",
          entityId: saved.id,
          beforeJson: {
            name: existing.name,
            gstin: existing.gstin,
            stateCode: existing.stateCode,
            drugLicenseNo: existing.drugLicenseNo,
            phoneMasked: maskPhone(existing.phone),
            isActive: existing.isActive,
          },
          afterJson: {
            name: saved.name,
            gstin: saved.gstin,
            stateCode: saved.stateCode,
            drugLicenseNo: saved.drugLicenseNo,
            phoneMasked: maskPhone(saved.phone),
            isActive: saved.isActive,
          },
        },
      });

      return saved;
    });

    return NextResponse.json({ distributor: updated });
  },
);
