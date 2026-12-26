import type { RxHandoffItem } from "@/lib/validation/rx-handoff";

export type DispensedQtyMap = Record<string, number>;

export function getRxItemKey(item: Pick<RxHandoffItem, "medicineId" | "skuCode" | "medicineName">): string {
  return item.medicineId ?? item.skuCode ?? item.medicineName.trim().toLowerCase();
}

export function parseDispensedQtyMap(raw: unknown): DispensedQtyMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const map: DispensedQtyMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "number" && Number.isInteger(v) && v >= 0) {
      map[k] = v;
    }
  }
  return map;
}

export interface RxDispenseOutcome {
  nextDispensedMap: DispensedQtyMap;
  nextStatus: "PARTIAL" | "DISPENSED";
  remainingLines: Array<{ key: string; medicineName: string; remainingQty: number }>;
}

/**
 * Adds newly sold units (keyed by medicineId / skuCode / name) onto a prescription's
 * cumulative dispensed map and returns `PARTIAL` if any prescribed line still has
 * remaining units > 0, else `DISPENSED`.
 */
export function evaluateRxHandoffOutcome(
  rxItems: readonly RxHandoffItem[],
  previousDispensedRaw: unknown,
  newlySold: ReadonlyArray<{ medicineId: string; skuCode?: string | null; medicineName: string; qtyUnits: number }>,
): RxDispenseOutcome {
  const nextDispensedMap: DispensedQtyMap = { ...parseDispensedQtyMap(previousDispensedRaw) };

  for (const sold of newlySold) {
    const matchingRxItem = rxItems.find(
      (item) =>
        (item.medicineId && item.medicineId === sold.medicineId) ||
        (item.skuCode && sold.skuCode && item.skuCode === sold.skuCode) ||
        item.medicineName.trim().toLowerCase() === sold.medicineName.trim().toLowerCase(),
    );
    const key = matchingRxItem ? getRxItemKey(matchingRxItem) : sold.medicineId;
    nextDispensedMap[key] = (nextDispensedMap[key] ?? 0) + sold.qtyUnits;
  }

  const remainingLines: Array<{ key: string; medicineName: string; remainingQty: number }> = [];
  for (const item of rxItems) {
    const key = getRxItemKey(item);
    const already = nextDispensedMap[key] ?? 0;
    const remaining = Math.max(0, item.qtyUnits - already);
    if (remaining > 0) {
      remainingLines.push({
        key,
        medicineName: item.medicineName,
        remainingQty: remaining,
      });
    }
  }

  return {
    nextDispensedMap,
    nextStatus: remainingLines.length > 0 ? "PARTIAL" : "DISPENSED",
    remainingLines,
  };
}
