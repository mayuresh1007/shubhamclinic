import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withAnyPermission } from "@/lib/auth/api-guard";
import { isBatchExpired, selectFefoBatch } from "@/lib/domain/fefo";
import { computeSellableUnits, getMedicineStockStatus } from "@/lib/pharmacy/inventory-alerts";

export const GET = withAnyPermission(
  ["pos:bill", "inventory:grn", "inventory:adjust"],
  async ({ tenantScope }, request: Request) => {
    const url = new URL(request.url);
    const q = url.searchParams.get("q")?.trim() ?? "";
    const barcode = url.searchParams.get("barcode")?.trim() ?? "";
    const limitParam = Number(url.searchParams.get("limit") ?? "25");
    const take = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 60) : 25;

    let where: Prisma.MedicineWhereInput;
    if (barcode) {
      where = tenantScope({ isActive: true, barcode });
    } else if (q) {
      where = tenantScope({
        isActive: true,
        OR: [
          { barcode: q },
          { skuCode: { contains: q, mode: Prisma.QueryMode.insensitive } },
          { brandName: { contains: q, mode: Prisma.QueryMode.insensitive } },
          { genericName: { contains: q, mode: Prisma.QueryMode.insensitive } },
          { composition: { contains: q, mode: Prisma.QueryMode.insensitive } },
        ],
      });
    } else {
      where = tenantScope({ isActive: true });
    }

    const medicines = await prisma.medicine.findMany({
      where,
      take,
      orderBy: [{ brandName: "asc" }],
      select: {
        id: true,
        skuCode: true,
        barcode: true,
        brandName: true,
        genericName: true,
        normalizedSaltKey: true,
        manufacturer: true,
        composition: true,
        hsnCode: true,
        gstRate: true,
        scheduleType: true,
        dosageForm: true,
        packLabel: true,
        unitsPerStrip: true,
        reorderLevelUnits: true,
        defaultRackLocation: true,
        batches: {
          where: { isActive: true },
          orderBy: [{ expiryDate: "asc" }],
          select: {
            id: true,
            batchNumber: true,
            expiryDate: true,
            mrpPerStrip: true,
            unitMrp: true,
            availableUnits: true,
            isSample: true,
            isQuarantined: true,
            rackLocation: true,
            isActive: true,
          },
        },
      },
    });

    const today = new Date();
    const serialized = medicines.map((med) => {
      const fefoBatch = selectFefoBatch(med.batches, today);
      const totalAvailableUnits = computeSellableUnits(med.batches, today);
      const stockStatus = getMedicineStockStatus(totalAvailableUnits, med.reorderLevelUnits);

      return {
        id: med.id,
        skuCode: med.skuCode,
        barcode: med.barcode,
        brandName: med.brandName,
        genericName: med.genericName,
        normalizedSaltKey: med.normalizedSaltKey,
        manufacturer: med.manufacturer,
        composition: med.composition,
        hsnCode: med.hsnCode,
        gstRate: Number(med.gstRate.toString()),
        scheduleType: med.scheduleType,
        dosageForm: med.dosageForm,
        packLabel: med.packLabel,
        unitsPerStrip: med.unitsPerStrip,
        reorderLevelUnits: med.reorderLevelUnits,
        defaultRackLocation: med.defaultRackLocation,
        stockStatus,
        recommendedBatchId: fefoBatch?.id ?? null,
        totalAvailableUnits,
        batches: med.batches.map((b) => ({
          id: b.id,
          batchNumber: b.batchNumber,
          expiryDate: b.expiryDate.toISOString(),
          mrpPerStrip: b.mrpPerStrip.toFixed(2),
          unitMrp: b.unitMrp.toFixed(2),
          availableUnits: b.availableUnits,
          isSample: b.isSample,
          isQuarantined: b.isQuarantined,
          rackLocation: b.rackLocation,
          isActive: b.isActive,
          isExpired: isBatchExpired(b.expiryDate, today),
        })),
      };
    });

    return NextResponse.json({ medicines: serialized });
  },
);
