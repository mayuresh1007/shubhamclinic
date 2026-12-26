import { Prisma, type ScheduleType } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, withAnyPermission } from "@/lib/auth/api-guard";
import { getNextSequenceNumber } from "@/lib/domain/invoice-number";
import { normalizeSaltKey } from "@/lib/domain/salt-normalizer";
import { computeSellableUnits } from "@/lib/pharmacy/inventory-alerts";
import { createMedicineSchema } from "@/lib/validation/admin";

const VALID_SCHEDULES = new Set<string>(["OTC", "H", "H1", "X"]);

export const GET = withAnyPermission(
  ["inventory:grn", "inventory:adjust", "tenant:manage"],
  async ({ tenantScope }, request: Request) => {
    const url = new URL(request.url);
    const source = url.searchParams.get("source") === "global" ? "global" : "tenant";
    const q = url.searchParams.get("q")?.trim() ?? "";
    const schedule = url.searchParams.get("schedule")?.trim().toUpperCase() ?? "";
    const includeInactive = url.searchParams.get("includeInactive") === "true";
    const limitRaw = Number(url.searchParams.get("limit") ?? "100");
    const take = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 200) : 100;

    if (source === "global") {
      const globalWhere: Prisma.GlobalMedicineCatalogWhereInput = {
        ...(VALID_SCHEDULES.has(schedule) ? { scheduleType: schedule as ScheduleType } : {}),
        ...(q
          ? {
              OR: [
                { brandName: { contains: q, mode: Prisma.QueryMode.insensitive } },
                { genericName: { contains: q, mode: Prisma.QueryMode.insensitive } },
                { composition: { contains: q, mode: Prisma.QueryMode.insensitive } },
                { manufacturer: { contains: q, mode: Prisma.QueryMode.insensitive } },
                { catalogCode: { contains: q, mode: Prisma.QueryMode.insensitive } },
              ],
            }
          : {}),
      };

      const [catalogItems, existingLinks] = await Promise.all([
        prisma.globalMedicineCatalog.findMany({
          where: globalWhere,
          orderBy: [{ brandName: "asc" }],
          take,
        }),
        prisma.medicine.findMany({
          where: tenantScope({ globalCatalogId: { not: null } }),
          select: { globalCatalogId: true, brandName: true },
        }),
      ]);

      const importedIds = new Set(
        existingLinks.map((row) => row.globalCatalogId).filter((v): v is string => Boolean(v)),
      );

      return NextResponse.json({
        items: catalogItems.map((item) => ({
          id: item.id,
          catalogCode: item.catalogCode,
          brandName: item.brandName,
          genericName: item.genericName,
          normalizedSaltKey: item.normalizedSaltKey,
          manufacturer: item.manufacturer,
          composition: item.composition,
          hsnCode: item.hsnCode,
          gstRate: Number(item.gstRate.toString()),
          scheduleType: item.scheduleType,
          dosageForm: item.dosageForm,
          packLabel: item.packLabel,
          unitsPerStrip: item.unitsPerStrip,
          barcode: item.barcode,
          isChronic: item.isChronic,
          defaultRefillDays: item.defaultRefillDays,
          alreadyImported: importedIds.has(item.id),
        })),
      });
    }

    const where: Prisma.MedicineWhereInput = tenantScope({
      ...(includeInactive ? {} : { isActive: true }),
      ...(VALID_SCHEDULES.has(schedule) ? { scheduleType: schedule as ScheduleType } : {}),
      ...(q
        ? {
            OR: [
              { skuCode: { contains: q, mode: Prisma.QueryMode.insensitive } },
              { barcode: q },
              { brandName: { contains: q, mode: Prisma.QueryMode.insensitive } },
              { genericName: { contains: q, mode: Prisma.QueryMode.insensitive } },
              { composition: { contains: q, mode: Prisma.QueryMode.insensitive } },
              { manufacturer: { contains: q, mode: Prisma.QueryMode.insensitive } },
            ],
          }
        : {}),
    });

    const medicines = await prisma.medicine.findMany({
      where,
      orderBy: [{ isActive: "desc" }, { brandName: "asc" }],
      take,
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
        maxStockLevelUnits: true,
        defaultRackLocation: true,
        isChronic: true,
        defaultRefillDays: true,
        globalCatalogId: true,
        isActive: true,
        batches: {
          where: { isActive: true },
          select: {
            availableUnits: true,
            isActive: true,
            isSample: true,
            expiryDate: true,
          },
        },
      },
    });

    const today = new Date();
    return NextResponse.json({
      medicines: medicines.map((m) => ({
        id: m.id,
        skuCode: m.skuCode,
        barcode: m.barcode,
        brandName: m.brandName,
        genericName: m.genericName,
        normalizedSaltKey: m.normalizedSaltKey,
        manufacturer: m.manufacturer,
        composition: m.composition,
        hsnCode: m.hsnCode,
        gstRate: Number(m.gstRate.toString()),
        scheduleType: m.scheduleType,
        dosageForm: m.dosageForm,
        packLabel: m.packLabel,
        unitsPerStrip: m.unitsPerStrip,
        reorderLevelUnits: m.reorderLevelUnits,
        maxStockLevelUnits: m.maxStockLevelUnits,
        defaultRackLocation: m.defaultRackLocation,
        isChronic: m.isChronic,
        defaultRefillDays: m.defaultRefillDays,
        globalCatalogId: m.globalCatalogId,
        isActive: m.isActive,
        sellableUnits: computeSellableUnits(m.batches, today),
      })),
    });
  },
);

export const POST = withAnyPermission(
  ["inventory:grn", "tenant:manage"],
  async ({ session, tenantScope }, request: Request) => {
    const body = await request.json();
    const input = createMedicineSchema.parse(body);

    const created = await prisma.$transaction(async (tx) => {
      let skuCode = input.skuCode;
      if (!skuCode) {
        const [medCount, latestMed] = await Promise.all([
          tx.medicine.count({ where: tenantScope({}) }),
          tx.medicine.findFirst({
            where: tenantScope({ skuCode: { startsWith: "MED-" } }),
            orderBy: { skuCode: "desc" },
            select: { skuCode: true },
          }),
        ]);
        const nextSeq = getNextSequenceNumber([latestMed?.skuCode], medCount);
        skuCode = `MED-${String(nextSeq).padStart(3, "0")}`;
      }

      const duplicate = await tx.medicine.findFirst({
        where: tenantScope({ skuCode }),
        select: { id: true, brandName: true },
      });
      if (duplicate) {
        throw new DomainError(
          `SKU "${skuCode}" is already used by ${duplicate.brandName}.`,
          409,
        );
      }

      const saltKey = normalizeSaltKey(input.composition, input.genericName);
      const medicine = await tx.medicine.create({
        data: {
          tenantId: session.tenantId,
          skuCode,
          barcode: input.barcode || null,
          brandName: input.brandName,
          genericName: input.genericName,
          normalizedSaltKey: saltKey,
          manufacturer: input.manufacturer,
          composition: input.composition,
          hsnCode: input.hsnCode,
          gstRate: new Prisma.Decimal(input.gstRate.toFixed(2)),
          scheduleType: input.scheduleType,
          dosageForm: input.dosageForm,
          packLabel: input.packLabel,
          unitsPerStrip: input.unitsPerStrip,
          reorderLevelUnits: input.reorderLevelUnits,
          maxStockLevelUnits: input.maxStockLevelUnits ?? null,
          defaultRackLocation: input.defaultRackLocation || null,
          isChronic: input.isChronic,
          defaultRefillDays: input.defaultRefillDays ?? (input.isChronic ? 30 : null),
          globalCatalogId: input.globalCatalogId ?? null,
          isActive: true,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: session.tenantId,
          actorId: session.userId,
          actorRole: session.role,
          action: "MEDICINE_CREATED",
          entityType: "medicines",
          entityId: medicine.id,
          afterJson: {
            skuCode: medicine.skuCode,
            brandName: medicine.brandName,
            hsnCode: medicine.hsnCode,
            gstRate: Number(medicine.gstRate.toString()),
            scheduleType: medicine.scheduleType,
            unitsPerStrip: medicine.unitsPerStrip,
          },
        },
      });

      return medicine;
    });

    return NextResponse.json(
      {
        medicine: {
          ...created,
          gstRate: Number(created.gstRate.toString()),
          sellableUnits: 0,
        },
      },
      { status: 201 },
    );
  },
);
