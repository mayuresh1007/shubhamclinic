import { isBatchExpired } from "@/lib/domain/fefo";
import { getDbDateKeyMs, getIstCalendarDayStartMs } from "@/lib/domain/ist-date";

export type MedicineStockStatus = "OUT_OF_STOCK" | "LOW_STOCK" | "OK";

export interface AlertBatchInput {
  id: string;
  batchNumber: string;
  expiryDate: Date;
  availableUnits: number;
  isActive: boolean;
  isSample: boolean;
  isQuarantined?: boolean;
  rackLocation: string | null;
}

export interface AlertMedicineInput {
  id: string;
  skuCode: string;
  brandName: string;
  genericName: string;
  packLabel: string;
  unitsPerStrip: number;
  reorderLevelUnits: number;
  batches: readonly AlertBatchInput[];
}

export interface LowStockAlertItem {
  medicineId: string;
  skuCode: string;
  brandName: string;
  genericName: string;
  packLabel: string;
  unitsPerStrip: number;
  sellableUnits: number;
  reorderLevelUnits: number;
  deficitUnits: number;
  suggestedRestockStrips: number;
  status: "OUT_OF_STOCK" | "LOW_STOCK";
  earliestExpiryDate: string | null;
}

export interface ExpiryAlertBatchItem {
  batchId: string;
  medicineId: string;
  skuCode: string;
  brandName: string;
  batchNumber: string;
  expiryDate: string;
  availableUnits: number;
  isSample: boolean;
  rackLocation: string | null;
  daysRemaining: number;
  status: "EXPIRED_QUARANTINE" | "NEAR_EXPIRY";
}

export interface InventoryAlertsReport {
  nearExpiryDays: number;
  lowStockItems: LowStockAlertItem[];
  expiredBatches: ExpiryAlertBatchItem[];
  nearExpiryBatches: ExpiryAlertBatchItem[];
  summary: {
    outOfStockCount: number;
    lowStockCount: number;
    expiredBatchCount: number;
    nearExpiryBatchCount: number;
    totalAlertCount: number;
  };
}

const MS_PER_DAY = 86_400_000;

/**
 * Sums only actively sellable units:
 * excludes expired (`expiryDate <= today`), inactive, zero/negative, and doctor-sample batches.
 */
export function computeSellableUnits(
  batches: readonly Pick<
    AlertBatchInput,
    "availableUnits" | "isActive" | "isSample" | "isQuarantined" | "expiryDate"
  >[],
  today: Date = new Date(),
): number {
  return batches.reduce((sum, batch) => {
    if (
      batch.isActive &&
      !batch.isSample &&
      !batch.isQuarantined &&
      batch.availableUnits > 0 &&
      !isBatchExpired(batch.expiryDate, today)
    ) {
      return sum + batch.availableUnits;
    }
    return sum;
  }, 0);
}

/**
 * Classifies medicine stock strictly against sellable base units.
 */
export function getMedicineStockStatus(
  sellableUnits: number,
  reorderLevelUnits: number,
): MedicineStockStatus {
  if (sellableUnits <= 0) {
    return "OUT_OF_STOCK";
  }
  if (reorderLevelUnits > 0 && sellableUnits <= reorderLevelUnits) {
    return "LOW_STOCK";
  }
  return "OK";
}

/**
 * Evaluates low-stock, out-of-stock, expired quarantine, and near-expiry alerts across medicines.
 */
export function evaluateInventoryAlerts(
  medicines: readonly AlertMedicineInput[],
  options?: { today?: Date; nearExpiryDays?: number },
): InventoryAlertsReport {
  const today = options?.today ?? new Date();
  const rawWindow = options?.nearExpiryDays ?? 90;
  const nearExpiryDays = Math.min(Math.max(Math.floor(rawWindow), 1), 365);
  const todayMs = getIstCalendarDayStartMs(today);

  const lowStockItems: LowStockAlertItem[] = [];
  const expiredBatches: ExpiryAlertBatchItem[] = [];
  const nearExpiryBatches: ExpiryAlertBatchItem[] = [];

  for (const med of medicines) {
    const sellableUnits = computeSellableUnits(med.batches, today);
    const status = getMedicineStockStatus(sellableUnits, med.reorderLevelUnits);

    const validNonSampleBatches = med.batches
      .filter(
        (b) =>
          b.isActive &&
          !b.isSample &&
          !b.isQuarantined &&
          b.availableUnits > 0 &&
          !isBatchExpired(b.expiryDate, today),
      )
      .sort((a, b) => getDbDateKeyMs(a.expiryDate) - getDbDateKeyMs(b.expiryDate));

    if (status === "OUT_OF_STOCK" || status === "LOW_STOCK") {
      const targetBufferUnits = Math.max(med.reorderLevelUnits * 2, med.unitsPerStrip);
      const deficitUnits = Math.max(1, med.reorderLevelUnits - sellableUnits);
      const replenishUnits = Math.max(med.unitsPerStrip, targetBufferUnits - sellableUnits);
      const suggestedRestockStrips = Math.max(
        1,
        Math.ceil(replenishUnits / Math.max(1, med.unitsPerStrip)),
      );

      lowStockItems.push({
        medicineId: med.id,
        skuCode: med.skuCode,
        brandName: med.brandName,
        genericName: med.genericName,
        packLabel: med.packLabel,
        unitsPerStrip: med.unitsPerStrip,
        sellableUnits,
        reorderLevelUnits: med.reorderLevelUnits,
        deficitUnits,
        suggestedRestockStrips,
        status,
        earliestExpiryDate: validNonSampleBatches[0]?.expiryDate.toISOString() ?? null,
      });
    }

    for (const batch of med.batches) {
      if (!batch.isActive || batch.availableUnits <= 0) {
        continue;
      }
      const expMs = getDbDateKeyMs(batch.expiryDate);
      const daysRemaining = Math.round((expMs - todayMs) / MS_PER_DAY);

      if (daysRemaining <= 0) {
        expiredBatches.push({
          batchId: batch.id,
          medicineId: med.id,
          skuCode: med.skuCode,
          brandName: med.brandName,
          batchNumber: batch.batchNumber,
          expiryDate: batch.expiryDate.toISOString(),
          availableUnits: batch.availableUnits,
          isSample: batch.isSample,
          rackLocation: batch.rackLocation,
          daysRemaining,
          status: "EXPIRED_QUARANTINE",
        });
      } else if (daysRemaining <= nearExpiryDays) {
        nearExpiryBatches.push({
          batchId: batch.id,
          medicineId: med.id,
          skuCode: med.skuCode,
          brandName: med.brandName,
          batchNumber: batch.batchNumber,
          expiryDate: batch.expiryDate.toISOString(),
          availableUnits: batch.availableUnits,
          isSample: batch.isSample,
          rackLocation: batch.rackLocation,
          daysRemaining,
          status: "NEAR_EXPIRY",
        });
      }
    }
  }

  // Sort out-of-stock first, then tightest stock ratio / largest deficit
  lowStockItems.sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === "OUT_OF_STOCK" ? -1 : 1;
    }
    const aRatio = a.reorderLevelUnits > 0 ? a.sellableUnits / a.reorderLevelUnits : 0;
    const bRatio = b.reorderLevelUnits > 0 ? b.sellableUnits / b.reorderLevelUnits : 0;
    if (aRatio !== bRatio) {
      return aRatio - bRatio;
    }
    return b.deficitUnits - a.deficitUnits;
  });

  expiredBatches.sort((a, b) => a.daysRemaining - b.daysRemaining);
  nearExpiryBatches.sort((a, b) => a.daysRemaining - b.daysRemaining);

  const outOfStockCount = lowStockItems.filter((i) => i.status === "OUT_OF_STOCK").length;
  const lowStockCount = lowStockItems.filter((i) => i.status === "LOW_STOCK").length;

  return {
    nearExpiryDays,
    lowStockItems,
    expiredBatches,
    nearExpiryBatches,
    summary: {
      outOfStockCount,
      lowStockCount,
      expiredBatchCount: expiredBatches.length,
      nearExpiryBatchCount: nearExpiryBatches.length,
      totalAlertCount:
        outOfStockCount + lowStockCount + expiredBatches.length + nearExpiryBatches.length,
    },
  };
}
