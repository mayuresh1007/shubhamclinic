import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withAnyPermission } from "@/lib/auth/api-guard";
import { getNextSequenceNumber } from "@/lib/domain/invoice-number";
import { importCatalogSchema } from "@/lib/validation/admin";

export const POST = withAnyPermission(
  ["inventory:grn", "tenant:manage"],
  async ({ session, tenantScope }, request: Request) => {
    const body = await request.json();
    const input = importCatalogSchema.parse(body);

    const uniqueIds = Array.from(new Set(input.catalogIds));

    const result = await prisma.$transaction(async (tx) => {
      const [catalogItems, existingLinked, existingBrands, existingCount, latestMed] =
        await Promise.all([
          tx.globalMedicineCatalog.findMany({
            where: { id: { in: uniqueIds } },
            orderBy: { catalogCode: "asc" },
          }),
          tx.medicine.findMany({
            where: tenantScope({ globalCatalogId: { in: uniqueIds } }),
            select: { globalCatalogId: true },
          }),
          tx.medicine.findMany({
            where: tenantScope({}),
            select: { brandName: true },
          }),
          tx.medicine.count({ where: tenantScope({}) }),
          tx.medicine.findFirst({
            where: tenantScope({ skuCode: { startsWith: "MED-" } }),
            orderBy: { skuCode: "desc" },
            select: { skuCode: true },
          }),
        ]);

      const alreadyLinked = new Set(
        existingLinked.map((r) => r.globalCatalogId).filter((v): v is string => Boolean(v)),
      );
      const existingBrandKeys = new Set(
        existingBrands.map((b) => b.brandName.trim().toLowerCase()),
      );

      let nextSeq = getNextSequenceNumber([latestMed?.skuCode], existingCount);
      const imported: Array<{ id: string; skuCode: string; brandName: string }> = [];
      const skipped: string[] = [];

      for (const item of catalogItems) {
        if (
          alreadyLinked.has(item.id) ||
          existingBrandKeys.has(item.brandName.trim().toLowerCase())
        ) {
          skipped.push(item.brandName);
          continue;
        }

        const skuCode = `MED-${String(nextSeq).padStart(3, "0")}`;
        nextSeq += 1;

        const created = await tx.medicine.create({
          data: {
            tenantId: session.tenantId,
            skuCode,
            barcode: item.barcode,
            brandName: item.brandName,
            genericName: item.genericName,
            normalizedSaltKey: item.normalizedSaltKey,
            manufacturer: item.manufacturer,
            composition: item.composition,
            hsnCode: item.hsnCode,
            gstRate: item.gstRate,
            scheduleType: item.scheduleType,
            dosageForm: item.dosageForm,
            packLabel: item.packLabel,
            unitsPerStrip: item.unitsPerStrip,
            reorderLevelUnits: Math.max(10, item.unitsPerStrip * 2),
            isChronic: item.isChronic,
            defaultRefillDays: item.defaultRefillDays,
            globalCatalogId: item.id,
            isActive: true,
          },
          select: { id: true, skuCode: true, brandName: true },
        });
        imported.push(created);
        existingBrandKeys.add(item.brandName.trim().toLowerCase());
      }

      if (imported.length > 0) {
        await tx.auditLog.create({
          data: {
            tenantId: session.tenantId,
            actorId: session.userId,
            actorRole: session.role,
            action: "MEDICINE_CREATED",
            entityType: "medicines",
            entityId: imported[0]!.id,
            afterJson: {
              source: "global_medicine_catalog",
              importedCount: imported.length,
              skippedCount: skipped.length,
              sampleBrands: imported.slice(0, 5).map((m) => m.brandName),
            },
          },
        });
      }

      return { imported, skipped };
    });

    return NextResponse.json(result, { status: 201 });
  },
);
