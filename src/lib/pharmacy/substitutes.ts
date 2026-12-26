import { divRoundHalfUp, paiseToRupees, rupeesToPaise } from "@/lib/domain/billing-math";
import { selectFefoBatch, type FefoBatchCandidate } from "@/lib/domain/fefo";
import { computeSellableUnits } from "@/lib/pharmacy/inventory-alerts";

export interface SubstituteBatchCandidate extends FefoBatchCandidate {
  isSample: boolean;
  mrpPerStrip: string;
  unitMrp: string;
  landedUnitCost?: string;
  rackLocation: string | null;
}

export interface SubstituteMedicineCandidate {
  id: string;
  skuCode: string;
  barcode: string | null;
  brandName: string;
  genericName: string;
  manufacturer: string;
  composition: string;
  hsnCode: string;
  gstRate: number;
  scheduleType: "OTC" | "H" | "H1" | "X";
  dosageForm: string;
  packLabel: string;
  unitsPerStrip: number;
  normalizedSaltKey: string | null;
  batches: readonly SubstituteBatchCandidate[];
}

export interface RankedSubstituteItem {
  id: string;
  skuCode: string;
  brandName: string;
  genericName: string;
  manufacturer: string;
  composition: string;
  scheduleType: "OTC" | "H" | "H1" | "X";
  packLabel: string;
  unitsPerStrip: number;
  sellableUnits: number;
  recommendedBatchId: string;
  batchNumber: string;
  expiryDate: string;
  rackLocation: string | null;
  mrpPerStrip: string;
  unitMrp: string;
  /** Strictly omitted for non-OWNER callers (`purchase_rates:read`). */
  marginPct?: number;
}

/**
 * Ranks in-stock, non-expired, non-quarantined, non-sample same-salt alternatives.
 * Omits `marginPct` whenever `includeMargin` is false.
 */
export function rankSubstitutes(
  sourceMedicineId: string,
  candidates: readonly SubstituteMedicineCandidate[],
  options: { includeMargin: boolean; today?: Date },
): RankedSubstituteItem[] {
  const today = options.today ?? new Date();
  const ranked: Array<RankedSubstituteItem & { unitMrpPaise: bigint }> = [];

  for (const med of candidates) {
    if (med.id === sourceMedicineId) continue;
    const sellableUnits = computeSellableUnits(med.batches, today);
    if (sellableUnits <= 0) continue;

    const fefo = selectFefoBatch(med.batches, today);
    if (!fefo) continue;

    const unitMrpPaise = rupeesToPaise(fefo.unitMrp);
    let marginPct: number | undefined;

    if (options.includeMargin && fefo.landedUnitCost && unitMrpPaise > 0n) {
      const landedPaise = rupeesToPaise(fefo.landedUnitCost);
      const scaled = divRoundHalfUp((unitMrpPaise - landedPaise) * 10_000n, unitMrpPaise);
      marginPct = Number(scaled) / 100;
    }

    ranked.push({
      id: med.id,
      skuCode: med.skuCode,
      brandName: med.brandName,
      genericName: med.genericName,
      manufacturer: med.manufacturer,
      composition: med.composition,
      scheduleType: med.scheduleType,
      packLabel: med.packLabel,
      unitsPerStrip: med.unitsPerStrip,
      sellableUnits,
      recommendedBatchId: fefo.id,
      batchNumber: fefo.batchNumber,
      expiryDate: fefo.expiryDate.toISOString(),
      rackLocation: fefo.rackLocation,
      mrpPerStrip: fefo.mrpPerStrip,
      unitMrp: paiseToRupees(unitMrpPaise),
      ...(options.includeMargin && marginPct !== undefined ? { marginPct } : {}),
      unitMrpPaise,
    });
  }

  // Sort lowest unit MRP first (best patient value), then highest stock
  ranked.sort((a, b) => {
    if (a.unitMrpPaise !== b.unitMrpPaise) {
      return a.unitMrpPaise < b.unitMrpPaise ? -1 : 1;
    }
    return b.sellableUnits - a.sellableUnits;
  });

  return ranked.map(({ unitMrpPaise: _ignored, ...rest }) => rest);
}
