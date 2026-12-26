import { paiseToRupees, rupeesToPaise } from "@/lib/domain/billing-math";
import { getDbDateKeyMs, getIstCalendarDayStartMs } from "@/lib/domain/ist-date";

export type ExpiryRadarBucketKey = "EXPIRED" | "D0_30" | "D31_60" | "D61_90";

export interface ValuationBatchInput {
  id: string;
  batchNumber: string;
  expiryDate: Date;
  availableUnits: number;
  isActive: boolean;
  isSample: boolean;
  isQuarantined?: boolean;
  quarantineReason?: string | null;
  rackLocation: string | null;
  unitMrp: string; // exact decimal string e.g. "2.25"
  landedUnitCost: string; // exact decimal string e.g. "1.45"
}

export interface ValuationMedicineInput {
  id: string;
  skuCode: string;
  brandName: string;
  genericName: string;
  unitsPerStrip: number;
  batches: readonly ValuationBatchInput[];
}

export interface ExpiryRadarBatchRow {
  batchId: string;
  medicineId: string;
  skuCode: string;
  brandName: string;
  batchNumber: string;
  expiryDate: string;
  availableUnits: number;
  isSample: boolean;
  isQuarantined: boolean;
  quarantineReason: string | null;
  rackLocation: string | null;
  daysRemaining: number;
  bucket: ExpiryRadarBucketKey;
  mrpValue: string;
  purchaseCostValue?: string;
}

export interface ExpiryRadarBucketSummary {
  bucket: ExpiryRadarBucketKey;
  label: string;
  batchCount: number;
  totalUnits: number;
  mrpValue: string;
  purchaseCostValue?: string;
}

export interface StockValuationAndRadarReport {
  valuation: {
    sellableBatchCount: number;
    sellableUnits: number;
    sellableMrpValue: string;
    sellablePurchaseCostValue?: string;
    potentialGrossMarginValue?: string;
    quarantinedBatchCount: number;
    quarantinedUnits: number;
    quarantinedMrpValue: string;
    quarantinedPurchaseCostValue?: string;
    sampleUnits: number;
  };
  expiryRadar: {
    buckets: ExpiryRadarBucketSummary[];
    batches: ExpiryRadarBatchRow[];
  };
}

const MS_PER_DAY = 86_400_000;

export function classifyExpiryBucket(
  daysRemaining: number,
): ExpiryRadarBucketKey | "SAFE" {
  if (daysRemaining <= 0) return "EXPIRED";
  if (daysRemaining <= 30) return "D0_30";
  if (daysRemaining <= 60) return "D31_60";
  if (daysRemaining <= 90) return "D61_90";
  return "SAFE";
}

const BUCKET_META: ReadonlyArray<{ key: ExpiryRadarBucketKey; label: string }> = [
  { key: "EXPIRED", label: "Expired" },
  { key: "D0_30", label: "0–30 Days" },
  { key: "D31_60", label: "31–60 Days" },
  { key: "D61_90", label: "61–90 Days" },
];

/**
 * Exact BigInt-paise live stock valuation (MRP vs Purchase Cost) and
 * 4-bucket Expiry Radar (Expired / 0-30 / 31-60 / 61-90 days in IST).
 *
 * When `includePurchaseCost` is false (non-OWNER roles), purchase cost and
 * margin fields are strictly omitted from the returned object.
 */
export function calculateStockValuationAndRadar(
  medicines: readonly ValuationMedicineInput[],
  options: { today?: Date; includePurchaseCost: boolean },
): StockValuationAndRadarReport {
  const today = options.today ?? new Date();
  const todayMs = getIstCalendarDayStartMs(today);
  const { includePurchaseCost } = options;

  let sellableBatchCount = 0;
  let sellableUnits = 0;
  let sellableMrpPaise = 0n;
  let sellableCostPaise = 0n;

  let quarantinedBatchCount = 0;
  let quarantinedUnits = 0;
  let quarantinedMrpPaise = 0n;
  let quarantinedCostPaise = 0n;

  let sampleUnits = 0;

  const bucketAgg = new Map<
    ExpiryRadarBucketKey,
    { batchCount: number; totalUnits: number; mrpPaise: bigint; costPaise: bigint }
  >();
  for (const meta of BUCKET_META) {
    bucketAgg.set(meta.key, { batchCount: 0, totalUnits: 0, mrpPaise: 0n, costPaise: 0n });
  }

  const radarBatches: ExpiryRadarBatchRow[] = [];

  for (const med of medicines) {
    for (const batch of med.batches) {
      if (!batch.isActive || batch.availableUnits <= 0) {
        continue;
      }

      const unitsBig = BigInt(batch.availableUnits);
      const batchMrpPaise = rupeesToPaise(batch.unitMrp) * unitsBig;
      const batchCostPaise = batch.isSample
        ? 0n
        : rupeesToPaise(batch.landedUnitCost) * unitsBig;

      const expMs = getDbDateKeyMs(batch.expiryDate);
      const daysRemaining = Math.round((expMs - todayMs) / MS_PER_DAY);
      const isExpired = daysRemaining <= 0;
      const isQuarantined = Boolean(batch.isQuarantined);

      if (batch.isSample) {
        sampleUnits += batch.availableUnits;
      } else if (isExpired || isQuarantined) {
        quarantinedBatchCount += 1;
        quarantinedUnits += batch.availableUnits;
        quarantinedMrpPaise += batchMrpPaise;
        quarantinedCostPaise += batchCostPaise;
      } else {
        sellableBatchCount += 1;
        sellableUnits += batch.availableUnits;
        sellableMrpPaise += batchMrpPaise;
        sellableCostPaise += batchCostPaise;
      }

      const bucket = classifyExpiryBucket(daysRemaining);
      if (bucket !== "SAFE") {
        const agg = bucketAgg.get(bucket)!;
        agg.batchCount += 1;
        agg.totalUnits += batch.availableUnits;
        agg.mrpPaise += batchMrpPaise;
        agg.costPaise += batchCostPaise;

        radarBatches.push({
          batchId: batch.id,
          medicineId: med.id,
          skuCode: med.skuCode,
          brandName: med.brandName,
          batchNumber: batch.batchNumber,
          expiryDate: batch.expiryDate.toISOString(),
          availableUnits: batch.availableUnits,
          isSample: batch.isSample,
          isQuarantined,
          quarantineReason: batch.quarantineReason ?? null,
          rackLocation: batch.rackLocation,
          daysRemaining,
          bucket,
          mrpValue: paiseToRupees(batchMrpPaise),
          ...(includePurchaseCost
            ? { purchaseCostValue: paiseToRupees(batchCostPaise) }
            : {}),
        });
      }
    }
  }

  radarBatches.sort((a, b) => a.daysRemaining - b.daysRemaining);

  const buckets: ExpiryRadarBucketSummary[] = BUCKET_META.map((meta) => {
    const agg = bucketAgg.get(meta.key)!;
    return {
      bucket: meta.key,
      label: meta.label,
      batchCount: agg.batchCount,
      totalUnits: agg.totalUnits,
      mrpValue: paiseToRupees(agg.mrpPaise),
      ...(includePurchaseCost ? { purchaseCostValue: paiseToRupees(agg.costPaise) } : {}),
    };
  });

  const potentialMarginPaise = sellableMrpPaise - sellableCostPaise;

  return {
    valuation: {
      sellableBatchCount,
      sellableUnits,
      sellableMrpValue: paiseToRupees(sellableMrpPaise),
      ...(includePurchaseCost
        ? {
            sellablePurchaseCostValue: paiseToRupees(sellableCostPaise),
            potentialGrossMarginValue: paiseToRupees(potentialMarginPaise),
          }
        : {}),
      quarantinedBatchCount,
      quarantinedUnits,
      quarantinedMrpValue: paiseToRupees(quarantinedMrpPaise),
      ...(includePurchaseCost
        ? { quarantinedPurchaseCostValue: paiseToRupees(quarantinedCostPaise) }
        : {}),
      sampleUnits,
    },
    expiryRadar: {
      buckets,
      batches: radarBatches,
    },
  };
}
