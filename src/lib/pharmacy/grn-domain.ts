import {
  calculateGrnScheme,
  calculateInvoiceTotals,
  computeUnitMrpPaise,
  divRoundHalfUp,
  VALID_GST_RATES,
  type GstRatePercent,
  type InvoiceTotalsResult,
} from "@/lib/domain/billing-math";

export interface GrnLineInput {
  medicineId: string;
  medicineName: string;
  batchNumber: string;
  expiryDate: Date;
  paidUnits: number;
  freeUnits: number;
  totalInvoiceCostPaise: bigint;
  mrpPerStripPaise: bigint;
  unitsPerStrip: number;
  gstRatePercent: GstRatePercent;
  isInterState: boolean;
  isSample?: boolean;
  rackLocation?: string;
  /** Percentage trade discount (0..99.99), applied before GST. */
  tradeDiscountPct?: number;
  /** Optional flat rupee trade discount in paise (added to pct discount before GST). */
  flatDiscountPaise?: bigint;
  /** Optional previous non-sample landed unit cost for rate-hike detection. */
  previousLandedUnitCostPaise?: bigint | null;
  lowMarginThresholdPct?: number;
  rateHikeAlertPct?: number;
}

export interface ComputedGrnLine {
  medicineId: string;
  medicineName: string;
  batchNumber: string;
  expiryDate: Date;
  paidUnits: number;
  freeUnits: number;
  totalReceivedUnits: number;
  isSample: boolean;
  eligibleForItc: boolean;
  grossInvoiceCostPaise: bigint;
  tradeDiscountPct: number;
  totalInvoiceCostPaise: bigint;
  landedUnitCostPaise: bigint;
  purchaseRatePerStripPaise: bigint;
  mrpPerStripPaise: bigint;
  unitMrpPaise: bigint;
  gstRatePercent: GstRatePercent;
  taxablePaise: bigint;
  discountPaise: bigint;
  cgstPaise: bigint;
  sgstPaise: bigint;
  igstPaise: bigint;
  lineTotalPaise: bigint;
  billedLineGrossPaise: bigint;
  rackLocation?: string;
  previousLandedUnitCostPaise: bigint | null;
  rateVariancePct: number | null;
  marginPct: number | null;
  isRateHikeAlert: boolean;
  isLowMarginAlert: boolean;
}

export interface GrnInvoiceCalculation {
  lines: ComputedGrnLine[];
  totals: InvoiceTotalsResult;
  tradeDiscountTotalPaise: bigint;
  cashDiscountPaise: bigint;
  netPayablePaise: bigint;
}

/**
 * Exact BigInt-paise weighted average landed cost when re-receiving stock into
 * an already-existing inventory batch (avoids overwriting earlier purchase cost).
 */
export function computeWeightedAverageUnitCostPaise(
  existingUnits: number,
  existingUnitCostPaise: bigint,
  addedUnits: number,
  addedUnitCostPaise: bigint,
): bigint {
  const safeExisting = Math.max(0, existingUnits);
  const safeAdded = Math.max(0, addedUnits);
  const totalUnits = safeExisting + safeAdded;
  if (totalUnits <= 0) return 0n;

  const totalCostPaise =
    BigInt(safeExisting) * existingUnitCostPaise + BigInt(safeAdded) * addedUnitCostPaise;
  return divRoundHalfUp(totalCostPaise, BigInt(totalUnits));
}

/**
 * Computes basis-point rounded percentages using BigInt math (2 decimal places).
 */
function ratioPercent2dp(numerator: bigint, denominator: bigint): number {
  if (denominator <= 0n) return 0;
  const scaled = divRoundHalfUp(numerator * 10_000n, denominator);
  return Number(scaled) / 100;
}

export interface RateAndMarginMetrics {
  rateVariancePct: number | null;
  marginPct: number | null;
  isRateHikeAlert: boolean;
  isLowMarginAlert: boolean;
}

export function computeRateAndMarginMetrics(input: {
  newLandedUnitCostPaise: bigint;
  unitMrpPaise: bigint;
  previousLandedUnitCostPaise?: bigint | null;
  lowMarginThresholdPct?: number;
  rateHikeAlertPct?: number;
  isSample?: boolean;
}): RateAndMarginMetrics {
  if (input.isSample) {
    return {
      rateVariancePct: null,
      marginPct: null,
      isRateHikeAlert: false,
      isLowMarginAlert: false,
    };
  }

  const lowMarginThreshold = input.lowMarginThresholdPct ?? 10;
  const rateHikeThreshold = input.rateHikeAlertPct ?? 5;

  const marginPct =
    input.unitMrpPaise > 0n
      ? ratioPercent2dp(input.unitMrpPaise - input.newLandedUnitCostPaise, input.unitMrpPaise)
      : null;

  const prev = input.previousLandedUnitCostPaise;
  const rateVariancePct =
    prev !== null && prev !== undefined && prev > 0n
      ? ratioPercent2dp(input.newLandedUnitCostPaise - prev, prev)
      : null;

  return {
    rateVariancePct,
    marginPct,
    isRateHikeAlert: rateVariancePct !== null && rateVariancePct >= rateHikeThreshold,
    isLowMarginAlert: marginPct !== null && marginPct < lowMarginThreshold,
  };
}

/**
 * Computes GRN line landed unit cost (accounting for free schemes like 10+1 AND
 * trade discounts before GST), GSTR-2B ITC eligibility, exact-paisa GST split,
 * and rate-hike / low-margin alerts.
 */
export function computeGrnLine(input: GrnLineInput): ComputedGrnLine {
  if (!VALID_GST_RATES.includes(input.gstRatePercent)) {
    throw new Error(`Unsupported GST rate: ${input.gstRatePercent}%`);
  }
  if (!input.batchNumber.trim()) {
    throw new Error("Batch number is required for GRN intake.");
  }

  const isSample = Boolean(input.isSample);
  const pct = isSample ? 0 : Math.min(Math.max(input.tradeDiscountPct ?? 0, 0), 99.99);
  const pctBps = BigInt(Math.round(pct * 100));
  const grossInvoiceCostPaise = isSample ? 0n : input.totalInvoiceCostPaise;

  const pctDiscountPaise = isSample
    ? 0n
    : divRoundHalfUp(grossInvoiceCostPaise * pctBps, 10_000n);
  const flatDiscountPaise = isSample ? 0n : (input.flatDiscountPaise ?? 0n);
  if (flatDiscountPaise < 0n) {
    throw new Error("Discount cannot be negative.");
  }
  const rawDiscountPaise = pctDiscountPaise + flatDiscountPaise;
  if (!isSample && rawDiscountPaise > grossInvoiceCostPaise) {
    throw new Error("Line discount cannot exceed gross invoice cost.");
  }

  const netTaxablePaise = isSample ? 0n : grossInvoiceCostPaise - rawDiscountPaise;

  const scheme = calculateGrnScheme({
    paidUnits: input.paidUnits,
    freeUnits: input.freeUnits,
    totalInvoiceCostPaise: netTaxablePaise,
    isSample,
  });

  const totalTaxPaise =
    isSample || input.gstRatePercent === 0
      ? 0n
      : divRoundHalfUp(netTaxablePaise * BigInt(input.gstRatePercent), 100n);

  const igstPaise = input.isInterState ? totalTaxPaise : 0n;
  const cgstPaise = input.isInterState ? 0n : totalTaxPaise / 2n;
  const sgstPaise = input.isInterState ? 0n : totalTaxPaise - cgstPaise;
  const lineTotalPaise = netTaxablePaise + cgstPaise + sgstPaise + igstPaise;

  const unitMrpPaise = computeUnitMrpPaise(input.mrpPerStripPaise, input.unitsPerStrip);
  const purchaseRatePerStripPaise =
    isSample || input.paidUnits === 0
      ? 0n
      : divRoundHalfUp(netTaxablePaise * BigInt(input.unitsPerStrip), BigInt(input.paidUnits));

  const alerts = computeRateAndMarginMetrics({
    newLandedUnitCostPaise: scheme.landedUnitCostPaise,
    unitMrpPaise,
    previousLandedUnitCostPaise: input.previousLandedUnitCostPaise,
    lowMarginThresholdPct: input.lowMarginThresholdPct,
    rateHikeAlertPct: input.rateHikeAlertPct,
    isSample,
  });

  return {
    medicineId: input.medicineId,
    medicineName: input.medicineName,
    batchNumber: input.batchNumber.trim(),
    expiryDate: input.expiryDate,
    paidUnits: input.paidUnits,
    freeUnits: input.freeUnits,
    totalReceivedUnits: scheme.totalReceivedUnits,
    isSample,
    eligibleForItc: scheme.eligibleForItc,
    grossInvoiceCostPaise,
    tradeDiscountPct: pct,
    totalInvoiceCostPaise: netTaxablePaise,
    landedUnitCostPaise: scheme.landedUnitCostPaise,
    purchaseRatePerStripPaise,
    mrpPerStripPaise: input.mrpPerStripPaise,
    unitMrpPaise,
    gstRatePercent: input.gstRatePercent,
    taxablePaise: netTaxablePaise,
    discountPaise: rawDiscountPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    lineTotalPaise,
    billedLineGrossPaise: lineTotalPaise,
    rackLocation: input.rackLocation?.trim() || undefined,
    previousLandedUnitCostPaise: input.previousLandedUnitCostPaise ?? null,
    rateVariancePct: alerts.rateVariancePct,
    marginPct: alerts.marginPct,
    isRateHikeAlert: alerts.isRateHikeAlert,
    isLowMarginAlert: alerts.isLowMarginAlert,
  };
}

/**
 * Aggregates GRN lines, applies optional header-level cash discount, and
 * computes nearest-rupee round-off + grand total.
 */
export function buildGrnInvoiceCalculation(input: {
  lines: readonly Omit<GrnLineInput, "isInterState">[];
  isInterState: boolean;
  cashDiscountPaise?: bigint;
}): GrnInvoiceCalculation {
  if (input.lines.length === 0) {
    throw new Error("GRN must contain at least one item.");
  }

  const computedLines = input.lines.map((line) =>
    computeGrnLine({
      ...line,
      isInterState: input.isInterState,
    }),
  );

  const totals = calculateInvoiceTotals(computedLines);
  const cashDiscountPaise = input.cashDiscountPaise ?? 0n;
  if (cashDiscountPaise < 0n) {
    throw new Error("Cash discount cannot be negative.");
  }
  if (cashDiscountPaise > totals.grandTotalPaise) {
    throw new Error("Cash discount cannot exceed GRN grand total.");
  }

  const netPayablePaise = totals.grandTotalPaise - cashDiscountPaise;

  return {
    lines: computedLines,
    totals,
    tradeDiscountTotalPaise: totals.discountPaise,
    cashDiscountPaise,
    netPayablePaise,
  };
}
