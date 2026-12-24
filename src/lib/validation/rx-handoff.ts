import { z } from "zod";
import { baseUnitQtySchema } from "./compliance";

/**
 * Shared contract for `prescriptions.itemsJson` between the Clinic e-Rx writer
 * and the Pharmacy pending-prescriptions reader.
 *
 * Instruction fields are optional when reading so legacy/seeded rows remain
 * compatible while new Clinic writes continue using the stricter `erxItemSchema`.
 */
export const rxHandoffItemSchema = z.object({
  medicineId: z.string().min(1).optional(),
  skuCode: z.string().min(1).optional(),
  medicineName: z.string().trim().min(1),
  genericName: z.string().trim().optional(),
  pattern: z.string().trim().optional(),
  mealTiming: z.string().trim().optional(),
  durationDays: z.coerce.number().int().positive().optional(),
  qtyUnits: baseUnitQtySchema,
  instructionEn: z.string().trim().optional(),
  instructionMr: z.string().trim().optional(),
  instructionHi: z.string().trim().optional(),
  customNote: z.string().trim().max(200).optional(),
});

export type RxHandoffItem = z.infer<typeof rxHandoffItemSchema>;

export interface ParsedRxItemsResult {
  items: RxHandoffItem[];
  invalidCount: number;
}

/**
 * Validates persisted `prescriptions.itemsJson` at the Pharmacy boundary
 * instead of relying on unchecked TypeScript casts.
 */
export function parseRxItemsJson(raw: unknown): ParsedRxItemsResult {
  if (!Array.isArray(raw)) {
    return { items: [], invalidCount: 0 };
  }

  const items: RxHandoffItem[] = [];
  let invalidCount = 0;

  for (const entry of raw) {
    const parsed = rxHandoffItemSchema.safeParse(entry);
    if (parsed.success) {
      items.push(parsed.data);
    } else {
      invalidCount += 1;
    }
  }

  return { items, invalidCount };
}
