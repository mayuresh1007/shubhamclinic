import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withAnyPermission } from "@/lib/auth/api-guard";
import { hasPermission } from "@/lib/auth/rbac";
import { evaluateInventoryAlerts } from "@/lib/pharmacy/inventory-alerts";
import { calculateStockValuationAndRadar } from "@/lib/pharmacy/stock-valuation";

export const GET = withAnyPermission(
  ["pos:bill", "inventory:grn", "inventory:adjust", "reports:gst"],
  async ({ session, tenantScope }, request: Request) => {
    const url = new URL(request.url);
    const daysRaw = Number(url.searchParams.get("nearExpiryDays") ?? "90");
    const nearExpiryDays = Number.isFinite(daysRaw)
      ? Math.min(Math.max(Math.floor(daysRaw), 1), 365)
      : 90;

    const includePurchaseCost = hasPermission(session.role, "purchase_rates:read");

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
            isQuarantined: true,
            quarantineReason: true,
            rackLocation: true,
            unitMrp: true,
            ...(includePurchaseCost ? { landedUnitCost: true } : {}),
          },
        },
      },
    });

    const report = evaluateInventoryAlerts(medicines, { nearExpiryDays });
    const valuationAndRadar = calculateStockValuationAndRadar(
      medicines.map((med) => ({
        id: med.id,
        skuCode: med.skuCode,
        brandName: med.brandName,
        genericName: med.genericName,
        unitsPerStrip: med.unitsPerStrip,
        batches: med.batches.map((b) => ({
          id: b.id,
          batchNumber: b.batchNumber,
          expiryDate: b.expiryDate,
          availableUnits: b.availableUnits,
          isActive: b.isActive,
          isSample: b.isSample,
          isQuarantined: b.isQuarantined,
          quarantineReason: b.quarantineReason,
          rackLocation: b.rackLocation,
          unitMrp: b.unitMrp.toFixed(2),
          landedUnitCost:
            includePurchaseCost && "landedUnitCost" in b && b.landedUnitCost
              ? b.landedUnitCost.toFixed(2)
              : "0.00",
        })),
      })),
      { includePurchaseCost },
    );

    return NextResponse.json({
      ...report,
      ...valuationAndRadar,
      canRestock: hasPermission(session.role, "inventory:grn"),
      canAdjust: hasPermission(session.role, "inventory:adjust"),
      canViewPurchaseRates: includePurchaseCost,
    });
  },
);
