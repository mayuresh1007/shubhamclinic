import { PharmacyHandoffStatus } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withPermission } from "@/lib/auth/api-guard";
import { isBatchExpired, selectFefoBatch } from "@/lib/domain/fefo";
import { getRxItemKey, parseDispensedQtyMap } from "@/lib/pharmacy/rx-dispense";
import { parseRxItemsJson } from "@/lib/validation/rx-handoff";

export const GET = withPermission("pos:bill", async ({ tenantScope }) => {
  const prescriptions = await prisma.prescription.findMany({
    where: tenantScope({
      pharmacyHandoffStatus: {
        in: [PharmacyHandoffStatus.PENDING, PharmacyHandoffStatus.PARTIAL],
      },
    }),
    orderBy: [{ sentToPharmacyAt: "asc" }, { createdAt: "desc" }],
    take: 30,
    include: {
      patient: {
        select: {
          id: true,
          uhid: true,
          fullName: true,
          age: true,
          gender: true,
          phone: true,
          address: true,
          allergies: true,
          chronicConditions: true,
        },
      },
      doctor: {
        select: {
          id: true,
          fullName: true,
          doctorQualification: true,
          medicalCouncilRegNo: true,
        },
      },
      consultation: {
        select: {
          id: true,
          receiptNumber: true,
          visitDate: true,
        },
      },
    },
  });

  // Validate persisted itemsJson through shared Zod contract and collect medicine references
  const parsedItemsByRx = new Map<string, ReturnType<typeof parseRxItemsJson>>();
  const allMedIds = new Set<string>();
  const allSkuCodes = new Set<string>();
  for (const rx of prescriptions) {
    const parsed = parseRxItemsJson(rx.itemsJson);
    if (parsed.invalidCount > 0) {
      console.warn(
        `Skipped ${parsed.invalidCount} malformed Rx item(s) on prescription ${rx.id}.`,
      );
    }
    parsedItemsByRx.set(rx.id, parsed);
    for (const item of parsed.items) {
      if (item.medicineId) allMedIds.add(item.medicineId);
      if (item.skuCode) allSkuCodes.add(item.skuCode);
    }
  }

  const medicines =
    allMedIds.size > 0 || allSkuCodes.size > 0
      ? await prisma.medicine.findMany({
          where: tenantScope({
            isActive: true,
            OR: [
              ...(allMedIds.size > 0 ? [{ id: { in: Array.from(allMedIds) } }] : []),
              ...(allSkuCodes.size > 0 ? [{ skuCode: { in: Array.from(allSkuCodes) } }] : []),
            ],
          }),
          select: {
            id: true,
            skuCode: true,
            barcode: true,
            brandName: true,
            genericName: true,
            hsnCode: true,
            gstRate: true,
            scheduleType: true,
            packLabel: true,
            unitsPerStrip: true,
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
        })
      : [];

  const medById = new Map(medicines.map((m) => [m.id, m]));
  const medBySku = new Map(medicines.map((m) => [m.skuCode, m]));
  const today = new Date();

  const payload = prescriptions.map((rx) => {
    const rawItems = parsedItemsByRx.get(rx.id)?.items ?? [];
    const dispensedMap = parseDispensedQtyMap(rx.dispensedQtyJson);
    const resolvedItems = rawItems.map((item) => {
      const itemKey = getRxItemKey(item);
      const dispensedSoFar = dispensedMap[itemKey] ?? 0;
      const remainingQtyUnits = Math.max(0, item.qtyUnits - dispensedSoFar);
      const med =
        (item.medicineId ? medById.get(item.medicineId) : undefined) ??
        (item.skuCode ? medBySku.get(item.skuCode) : undefined);

      if (!med) {
        return {
          ...item,
          dispensedQtyUnits: dispensedSoFar,
          remainingQtyUnits,
          matchedMedicine: null,
        };
      }

      const fefoBatch = selectFefoBatch(med.batches, today);
      return {
        ...item,
        dispensedQtyUnits: dispensedSoFar,
        remainingQtyUnits,
        matchedMedicine: {
          id: med.id,
          skuCode: med.skuCode,
          barcode: med.barcode,
          brandName: med.brandName,
          genericName: med.genericName,
          hsnCode: med.hsnCode,
          gstRate: Number(med.gstRate.toString()),
          scheduleType: med.scheduleType,
          packLabel: med.packLabel,
          unitsPerStrip: med.unitsPerStrip,
          recommendedBatchId: fefoBatch?.id ?? null,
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
        },
      };
    });

    return {
      id: rx.id,
      prescriptionNumber: rx.prescriptionNumber,
      consultationId: rx.consultationId,
      diagnosis: rx.diagnosis,
      instructionLanguage: rx.instructionLanguage,
      pharmacyHandoffStatus: rx.pharmacyHandoffStatus,
      sentToPharmacyAt: rx.sentToPharmacyAt?.toISOString() ?? rx.createdAt.toISOString(),
      patient: rx.patient,
      doctor: rx.doctor,
      consultation: rx.consultation,
      items: resolvedItems,
    };
  });

  return NextResponse.json({ prescriptions: payload });
});
