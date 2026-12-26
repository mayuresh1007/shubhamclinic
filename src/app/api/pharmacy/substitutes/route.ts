import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, withPermission } from "@/lib/auth/api-guard";
import { hasPermission } from "@/lib/auth/rbac";
import { normalizeSaltKey } from "@/lib/domain/salt-normalizer";
import { rankSubstitutes } from "@/lib/pharmacy/substitutes";

/**
 * Finds in-stock, non-expired, non-quarantined substitutes sharing the exact
 * normalized salt/strength key. Margin % is returned strictly to OWNER (`purchase_rates:read`).
 */
export const GET = withPermission("pos:bill", async ({ session, tenantScope }, request: Request) => {
  const url = new URL(request.url);
  const medicineId = url.searchParams.get("medicineId")?.trim() ?? "";
  if (!medicineId) {
    throw new DomainError("medicineId query parameter is required.", 400);
  }

  const includeMargin = hasPermission(session.role, "purchase_rates:read");

  const source = await prisma.medicine.findFirst({
    where: tenantScope({ id: medicineId }),
    select: {
      id: true,
      brandName: true,
      genericName: true,
      composition: true,
      normalizedSaltKey: true,
    },
  });
  if (!source) {
    throw new DomainError("Medicine not found.", 404);
  }

  const saltKey =
    source.normalizedSaltKey || normalizeSaltKey(source.composition, source.genericName);
  if (!saltKey) {
    return NextResponse.json({
      source,
      saltKey: "",
      substitutes: [],
      canViewMargins: includeMargin,
    });
  }

  const candidates = await prisma.medicine.findMany({
    where: tenantScope({
      isActive: true,
      id: { not: source.id },
      OR: [
        { normalizedSaltKey: saltKey },
        { genericName: { equals: source.genericName, mode: Prisma.QueryMode.insensitive } },
      ],
    }),
    select: {
      id: true,
      skuCode: true,
      barcode: true,
      brandName: true,
      genericName: true,
      manufacturer: true,
      composition: true,
      hsnCode: true,
      gstRate: true,
      scheduleType: true,
      dosageForm: true,
      packLabel: true,
      unitsPerStrip: true,
      normalizedSaltKey: true,
      batches: {
        where: { isActive: true },
        orderBy: [{ expiryDate: "asc" }],
        select: {
          id: true,
          batchNumber: true,
          expiryDate: true,
          mrpPerStrip: true,
          unitMrp: true,
          ...(includeMargin ? { landedUnitCost: true } : {}),
          availableUnits: true,
          isSample: true,
          isQuarantined: true,
          rackLocation: true,
          isActive: true,
        },
      },
    },
  });

  // Keep only exact normalized salt match so different strengths are never mixed
  const exactSaltMatches = candidates.filter((c) => {
    const key = c.normalizedSaltKey || normalizeSaltKey(c.composition, c.genericName);
    return key === saltKey;
  });

  const substitutes = rankSubstitutes(
    source.id,
    exactSaltMatches.map((m) => ({
      id: m.id,
      skuCode: m.skuCode,
      barcode: m.barcode,
      brandName: m.brandName,
      genericName: m.genericName,
      manufacturer: m.manufacturer,
      composition: m.composition,
      hsnCode: m.hsnCode,
      gstRate: Number(m.gstRate.toString()),
      scheduleType: m.scheduleType,
      dosageForm: m.dosageForm,
      packLabel: m.packLabel,
      unitsPerStrip: m.unitsPerStrip,
      normalizedSaltKey: m.normalizedSaltKey,
      batches: m.batches.map((b) => ({
        id: b.id,
        batchNumber: b.batchNumber,
        expiryDate: b.expiryDate,
        availableUnits: b.availableUnits,
        isActive: b.isActive,
        isSample: b.isSample,
        isQuarantined: b.isQuarantined,
        rackLocation: b.rackLocation,
        mrpPerStrip: b.mrpPerStrip.toFixed(2),
        unitMrp: b.unitMrp.toFixed(2),
        ...(includeMargin && "landedUnitCost" in b && b.landedUnitCost
          ? { landedUnitCost: b.landedUnitCost.toFixed(2) }
          : {}),
      })),
    })),
    { includeMargin },
  );

  return NextResponse.json({
    source,
    saltKey,
    substitutes,
    canViewMargins: includeMargin,
  });
});
