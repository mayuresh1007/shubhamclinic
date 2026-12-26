import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withPermission } from "@/lib/auth/api-guard";
import { resolveStoreBrand } from "@/lib/domain/store-brand";

/**
 * Returns non-sensitive store UPI configuration for rendering dynamic
 * `upi://pay` QR codes directly on the POS billing screen.
 */
export const GET = withPermission("pos:bill", async ({ session }) => {
  const tenant = await prisma.tenant.findUnique({
    where: { id: session.tenantId },
    select: {
      name: true,
      upiVpa: true,
      upiPayeeName: true,
      defaultPrintFormat: true,
    },
  });

  const brand = resolveStoreBrand(tenant?.name);
  return NextResponse.json({
    upiVpa: tenant?.upiVpa ?? null,
    upiPayeeName: tenant?.upiPayeeName || brand.medicalStoreName,
    defaultPrintFormat: tenant?.defaultPrintFormat ?? "THERMAL_80MM",
  });
});
