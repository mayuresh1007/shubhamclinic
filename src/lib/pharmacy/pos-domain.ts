import { z } from "zod";
import {
  calculateGstInclusiveLine,
  calculateInvoiceTotals,
  divRoundHalfUp,
  type GstInclusiveLineResult,
  type GstRatePercent,
  type InvoiceTotalsResult,
} from "@/lib/domain/billing-math";
import {
  assertBatchNotExpired,
  selectFefoBatch,
  type FefoBatchCandidate,
} from "@/lib/domain/fefo";
import { scheduleH1CaptureSchema } from "@/lib/validation/compliance";

export interface PosBatchCandidate extends FefoBatchCandidate {
  mrpPerStripPaise: bigint;
  unitMrpPaise: bigint;
  rackLocation?: string | null;
}

export class InsufficientStockError extends Error {
  constructor(medicineOrBatch: string, availableUnits: number, requestedUnits: number) {
    super(
      `Insufficient stock for ${medicineOrBatch}: requested ${requestedUnits} units, available ${availableUnits}.`,
    );
    this.name = "InsufficientStockError";
  }
}

export class ScheduleH1ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScheduleH1ValidationError";
  }
}

/**
 * Selects an eligible FEFO batch automatically, or validates an explicitly chosen batch.
 * Enforces hard expiry block (`expiryDate <= today`) and integer stock availability.
 */
export function resolveBatchForSale<T extends PosBatchCandidate>(
  batches: readonly T[],
  options: {
    requestedBatchId?: string;
    qtyUnits: number;
    today?: Date;
  },
): T {
  if (!Number.isInteger(options.qtyUnits) || options.qtyUnits <= 0) {
    throw new Error("qtyUnits must be a positive integer.");
  }
  const today = options.today ?? new Date();

  if (options.requestedBatchId) {
    const requested = batches.find((b) => b.id === options.requestedBatchId);
    if (!requested || !requested.isActive || requested.isSample || requested.isQuarantined) {
      throw new InsufficientStockError(options.requestedBatchId, 0, options.qtyUnits);
    }
    assertBatchNotExpired(requested, today);
    if (requested.availableUnits < options.qtyUnits) {
      throw new InsufficientStockError(
        requested.batchNumber,
        requested.availableUnits,
        options.qtyUnits,
      );
    }
    return requested;
  }

  // Filter batches with enough stock for the single-line quantity, falling back cleanly
  const enoughStock = batches.filter((b) => b.availableUnits >= options.qtyUnits);
  const fefoEnough = selectFefoBatch(enoughStock, today);
  if (fefoEnough) {
    return fefoEnough;
  }

  // Check if any valid batch exists at all to provide an accurate stock error
  const anyFefo = selectFefoBatch(batches, today);
  if (anyFefo) {
    throw new InsufficientStockError(anyFefo.batchNumber, anyFefo.availableUnits, options.qtyUnits);
  }

  throw new InsufficientStockError("selected medicine", 0, options.qtyUnits);
}

export interface LooseUnitLineInput {
  stripMrpPaise: bigint;
  unitsPerStrip: number;
  qtyUnits: number;
  gstRatePercent: GstRatePercent;
  isInterState: boolean;
  billedLineGrossPaise?: bigint;
}

export interface LooseUnitLineResult extends GstInclusiveLineResult {
  isLoose: boolean;
  unitBilledPricePaise: bigint;
}

/**
 * Computes loose-tablet / full-strip pro-rata MRP and GST-inclusive tax breakdown.
 * Guarantees billed price never exceeds `floor(stripMrp / unitsPerStrip) * qtyUnits`.
 */
export function computeLooseUnitLine(input: LooseUnitLineInput): LooseUnitLineResult {
  const probe = calculateGstInclusiveLine({
    stripMrpPaise: input.stripMrpPaise,
    unitsPerStrip: input.unitsPerStrip,
    qtyUnits: input.qtyUnits,
    billedLineGrossPaise: 0n,
    gstRatePercent: input.gstRatePercent,
    isInterState: input.isInterState,
  });

  const targetGrossPaise = input.billedLineGrossPaise ?? probe.maxAllowedPaise;
  const line = calculateGstInclusiveLine({
    stripMrpPaise: input.stripMrpPaise,
    unitsPerStrip: input.unitsPerStrip,
    qtyUnits: input.qtyUnits,
    billedLineGrossPaise: targetGrossPaise,
    gstRatePercent: input.gstRatePercent,
    isInterState: input.isInterState,
  });

  return {
    ...line,
    isLoose: input.qtyUnits % input.unitsPerStrip !== 0,
    unitBilledPricePaise: divRoundHalfUp(line.billedLineGrossPaise, BigInt(input.qtyUnits)),
  };
}

export interface PosCheckoutLineInput {
  medicineId: string;
  medicineName: string;
  hsnCode: string;
  scheduleType: "OTC" | "H" | "H1" | "X";
  batchId: string;
  batchNumber: string;
  expiryDate: Date;
  availableUnits: number;
  isActive: boolean;
  isSample: boolean;
  isQuarantined?: boolean;
  stripMrpPaise: bigint;
  unitsPerStrip: number;
  qtyUnits: number;
  gstRatePercent: GstRatePercent;
  billedLineGrossPaise?: bigint;
}

export interface ComputedPosLine extends LooseUnitLineResult {
  medicineId: string;
  medicineName: string;
  hsnCode: string;
  scheduleType: "OTC" | "H" | "H1" | "X";
  batchId: string;
  batchNumber: string;
  expiryDate: Date;
  stripMrpPaise: bigint;
  unitsPerStrip: number;
  qtyUnits: number;
  gstRatePercent: GstRatePercent;
}

export interface PosInvoiceCalculation {
  lines: ComputedPosLine[];
  totals: InvoiceTotalsResult;
}

/**
 * Validates stock/expiry on every line and computes full GST + round-off invoice totals.
 */
export function buildPosInvoiceCalculation(input: {
  lines: readonly PosCheckoutLineInput[];
  isInterState: boolean;
  today?: Date;
}): PosInvoiceCalculation {
  if (input.lines.length === 0) {
    throw new Error("Invoice must contain at least one line item.");
  }
  const today = input.today ?? new Date();

  const computedLines: ComputedPosLine[] = input.lines.map((line) => {
    if (!line.isActive || line.isSample || line.isQuarantined) {
      throw new InsufficientStockError(line.batchNumber, 0, line.qtyUnits);
    }
    assertBatchNotExpired(
      { batchNumber: line.batchNumber, expiryDate: line.expiryDate },
      today,
    );
    if (line.availableUnits < line.qtyUnits) {
      throw new InsufficientStockError(line.batchNumber, line.availableUnits, line.qtyUnits);
    }

    const billed = computeLooseUnitLine({
      stripMrpPaise: line.stripMrpPaise,
      unitsPerStrip: line.unitsPerStrip,
      qtyUnits: line.qtyUnits,
      gstRatePercent: line.gstRatePercent,
      isInterState: input.isInterState,
      billedLineGrossPaise: line.billedLineGrossPaise,
    });

    return {
      ...billed,
      medicineId: line.medicineId,
      medicineName: line.medicineName,
      hsnCode: line.hsnCode,
      scheduleType: line.scheduleType,
      batchId: line.batchId,
      batchNumber: line.batchNumber,
      expiryDate: line.expiryDate,
      stripMrpPaise: line.stripMrpPaise,
      unitsPerStrip: line.unitsPerStrip,
      qtyUnits: line.qtyUnits,
      gstRatePercent: line.gstRatePercent,
    };
  });

  const totals = calculateInvoiceTotals(computedLines);
  return { lines: computedLines, totals };
}

export type ScheduleH1EntryInput = z.infer<typeof scheduleH1CaptureSchema>;

export interface H1CartRequirement {
  medicineName: string;
  batchNumber: string;
  scheduleType: "OTC" | "H" | "H1" | "X";
  qtyUnits: number;
}

/**
 * Enforces mandatory Schedule H1 register capture before pharmacy checkout can succeed.
 */
export function validateScheduleH1ForCheckout(
  cartItems: readonly H1CartRequirement[],
  scheduleH1Entries?: readonly unknown[],
): ScheduleH1EntryInput[] {
  const h1Items = cartItems.filter((item) => item.scheduleType === "H1");
  if (h1Items.length === 0) {
    return [];
  }

  if (!scheduleH1Entries || scheduleH1Entries.length < h1Items.length) {
    throw new ScheduleH1ValidationError(
      "Schedule H1 medicines require full patient details and prescribing doctor registration details before checkout.",
    );
  }

  const parsedEntries: ScheduleH1EntryInput[] = [];
  for (const rawEntry of scheduleH1Entries) {
    const parsed = scheduleH1CaptureSchema.safeParse(rawEntry);
    if (!parsed.success) {
      throw new ScheduleH1ValidationError(
        parsed.error.issues[0]?.message ?? "Invalid Schedule H1 register details.",
      );
    }
    parsedEntries.push(parsed.data);
  }

  for (const h1Item of h1Items) {
    const matched = parsedEntries.find(
      (entry) =>
        entry.medicineName === h1Item.medicineName &&
        entry.batchNumber === h1Item.batchNumber &&
        entry.dispensedQtyUnits === h1Item.qtyUnits,
    );
    if (!matched) {
      throw new ScheduleH1ValidationError(
        `Missing Schedule H1 register entry matching ${h1Item.medicineName} (Batch ${h1Item.batchNumber}, Qty ${h1Item.qtyUnits}).`,
      );
    }
  }

  return parsedEntries;
}
