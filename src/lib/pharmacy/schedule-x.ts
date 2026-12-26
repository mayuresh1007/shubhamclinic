import type { z } from "zod";
import { scheduleXCaptureSchema } from "@/lib/validation/compliance";

export type ScheduleXEntryInput = z.infer<typeof scheduleXCaptureSchema>;

export class ScheduleXValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScheduleXValidationError";
  }
}

export interface ScheduleXCartItem {
  medicineName: string;
  batchNumber: string;
  scheduleType: "OTC" | "H" | "H1" | "X";
  qtyUnits: number;
}

/**
 * Blocks pharmacy checkout unless every Schedule X cart line has a matching
 * statutory entry (patient ID proof type + last 4 chars, doctor reg no., and
 * duplicate signed prescription retention confirmation).
 */
export function validateScheduleXForCheckout(
  cartItems: readonly ScheduleXCartItem[],
  scheduleXEntries?: readonly unknown[],
): ScheduleXEntryInput[] {
  const xItems = cartItems.filter((i) => i.scheduleType === "X");
  if (xItems.length === 0) return [];

  if (!scheduleXEntries || scheduleXEntries.length < xItems.length) {
    throw new ScheduleXValidationError(
      "Schedule X medicines require patient ID proof (last 4 digits), doctor registration, and duplicate Rx retention confirmation before checkout.",
    );
  }

  const parsedEntries: ScheduleXEntryInput[] = [];
  for (const raw of scheduleXEntries) {
    const parsed = scheduleXCaptureSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ScheduleXValidationError(
        parsed.error.issues[0]?.message ?? "Invalid Schedule X register details.",
      );
    }
    parsedEntries.push(parsed.data);
  }

  const consumed = new Set<number>();
  for (const xItem of xItems) {
    const idx = parsedEntries.findIndex(
      (entry, eIdx) =>
        !consumed.has(eIdx) &&
        entry.medicineName === xItem.medicineName &&
        entry.batchNumber === xItem.batchNumber &&
        entry.dispensedQtyUnits === xItem.qtyUnits,
    );
    if (idx < 0) {
      throw new ScheduleXValidationError(
        `Missing Schedule X register entry matching ${xItem.medicineName} (Batch ${xItem.batchNumber}, Qty ${xItem.qtyUnits}).`,
      );
    }
    consumed.add(idx);
  }

  return parsedEntries;
}
