import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withPermission } from "@/lib/auth/api-guard";

/**
 * OWNER-only endpoint (`purchase_rates:read`) returning the latest non-sample
 * landed unit cost per medicine plus tenant alert thresholds so the GRN grid
 * can display live Rate-Hike & Low-Margin warnings before posting.
 */
export const GET = withPermission("purchase_rates:read", async ({ session, tenantScope }) => {
  const [tenant, recentItems] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: session.tenantId },
      select: {
        lowMarginThresholdPct: true,
        rateHikeAlertPct: true,
      },
    }),
    prisma.purchaseInvoiceItem.findMany({
      where: tenantScope({ isSample: false }),
      orderBy: [{ createdAt: "desc" }],
      take: 400,
      select: {
        medicineId: true,
        landedUnitCost: true,
        createdAt: true,
      },
    }),
  ]);

  const lastRates: Record<string, string> = {};
  for (const row of recentItems) {
    if (!lastRates[row.medicineId]) {
      lastRates[row.medicineId] = row.landedUnitCost.toFixed(2);
    }
  }

  return NextResponse.json({
    lowMarginThresholdPct: Number(tenant?.lowMarginThresholdPct.toString() ?? "10"),
    rateHikeAlertPct: Number(tenant?.rateHikeAlertPct.toString() ?? "5"),
    lastRates,
  });
});
