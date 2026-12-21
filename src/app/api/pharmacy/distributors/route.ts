import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withAnyPermission } from "@/lib/auth/api-guard";

export const GET = withAnyPermission(
  ["inventory:grn", "reports:gst"],
  async ({ tenantScope }) => {
    const distributors = await prisma.distributor.findMany({
      where: tenantScope({ isActive: true }),
      orderBy: [{ name: "asc" }],
      select: {
        id: true,
        name: true,
        gstin: true,
        stateCode: true,
        drugLicenseNo: true,
        phone: true,
        address: true,
      },
    });

    return NextResponse.json({ distributors });
  },
);
