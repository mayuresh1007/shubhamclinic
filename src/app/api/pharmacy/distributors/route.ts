import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, maskPhone, withAnyPermission } from "@/lib/auth/api-guard";
import { distributorInputSchema } from "@/lib/validation/pharmacy";

export const GET = withAnyPermission(
  ["inventory:grn", "reports:gst"],
  async ({ tenantScope }, request: Request) => {
    const url = new URL(request.url);
    const includeInactive = url.searchParams.get("includeInactive") === "true";

    const distributors = await prisma.distributor.findMany({
      where: tenantScope(includeInactive ? {} : { isActive: true }),
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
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

    return NextResponse.json({ distributors });
  },
);

export const POST = withAnyPermission(
  ["inventory:grn", "tenant:manage"],
  async ({ session, tenantScope }, request: Request) => {
    const body = await request.json();
    const input = distributorInputSchema.parse(body);

    const existing = await prisma.distributor.findFirst({
      where: tenantScope({ gstin: input.gstin }),
      select: { id: true, name: true, isActive: true },
    });

    if (existing) {
      throw new DomainError(
        existing.isActive
          ? `Distributor "${existing.name}" with GSTIN ${input.gstin} already exists.`
          : `An inactive distributor "${existing.name}" already uses GSTIN ${input.gstin}. Reactivate it from supplier management instead.`,
        409,
      );
    }

    const distributor = await prisma.$transaction(async (tx) => {
      const created = await tx.distributor.create({
        data: {
          tenantId: session.tenantId,
          name: input.name,
          gstin: input.gstin,
          stateCode: input.stateCode,
          drugLicenseNo: input.drugLicenseNo,
          phone: input.phone,
          email: input.email ?? null,
          address: input.address,
          isActive: true,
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
          action: "DISTRIBUTOR_CREATED",
          entityType: "distributors",
          entityId: created.id,
          afterJson: {
            name: created.name,
            gstin: created.gstin,
            stateCode: created.stateCode,
            drugLicenseNo: created.drugLicenseNo,
            phoneMasked: maskPhone(created.phone),
          },
        },
      });

      return created;
    });

    return NextResponse.json({ distributor }, { status: 201 });
  },
);
