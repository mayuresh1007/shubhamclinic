import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withAnyPermission } from "@/lib/auth/api-guard";
import { hasPermission } from "@/lib/auth/rbac";
import { evaluateInventoryAlerts } from "@/lib/pharmacy/inventory-alerts";

export const GET = withAnyPermission(
  ["pos:bill", "inventory:grn", "inventory:adjust", "reports:gst"],
  async ({ session, tenantScope }, request: Request) => {
    const url = new URL(request.url);
    const daysRaw = Number(url.searchParams.get("nearExpiryDays") ?? "90");
    const nearExpiryDays = Number.isFinite(daysRaw)
      ? Math.min(Math.max(Math.floor(daysRaw), 1), 365)
      : 90;

    const medicines = await prisma.medicine.findMany({
      where: tenantScope({ isActive: true }),
      orderBy: [{ brandName: "asc" }],
      select: {
        id: true,
        skuCode: true,
        brandName: true,
        genericName: true,
        packLabel: true,
        unitsPerStrip: true,
        reorderLevelUnits: true,
        batches: {
          where: { isActive: true },
          orderBy: [{ expiryDate: "asc" }],
          select: {
            id: true,
            batchNumber: true,
            expiryDate: true,
            availableUnits: true,
            isActive: true,
            isSample: true,
            rackLocation: true,
          },
        },
      },
    });

    const report = evaluateInventoryAlerts(medicines, { nearExpiryDays });

    return NextResponse.json({
      ...report,
      canRestock: hasPermission(session.role, "inventory:grn"),
    });
  },
);
