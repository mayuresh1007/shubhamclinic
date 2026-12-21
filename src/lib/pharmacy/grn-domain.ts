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
}

export interface GrnInvoiceCalculation {
  lines: ComputedGrnLine[];
  totals: InvoiceTotalsResult;
}

/**
 * Computes GRN line landed unit cost (accounting for free schemes like 10+1),
 * GSTR-2B ITC eligibility, and exact-paisa GST split.
 */
export function computeGrnLine(input: GrnLineInput): ComputedGrnLine {
  if (!VALID_GST_RATES.includes(input.gstRatePercent)) {
    throw new Error(`Unsupported GST rate: ${input.gstRatePercent}%`);
  }
  if (!input.batchNumber.trim()) {
    throw new Error("Batch number is required for GRN intake.");
  }

  const scheme = calculateGrnScheme({
    paidUnits: input.paidUnits,
    freeUnits: input.freeUnits,
    totalInvoiceCostPaise: input.totalInvoiceCostPaise,
    isSample: input.isSample,
  });

  const isSample = Boolean(input.isSample);
  const taxablePaise = isSample ? 0n : input.totalInvoiceCostPaise;
  const totalTaxPaise =
    isSample || input.gstRatePercent === 0
      ? 0n
      : divRoundHalfUp(taxablePaise * BigInt(input.gstRatePercent), 100n);

  const igstPaise = input.isInterState ? totalTaxPaise : 0n;
  const cgstPaise = input.isInterState ? 0n : totalTaxPaise / 2n;
  const sgstPaise = input.isInterState ? 0n : totalTaxPaise - cgstPaise;
  const lineTotalPaise = taxablePaise + cgstPaise + sgstPaise + igstPaise;

  const unitMrpPaise = computeUnitMrpPaise(input.mrpPerStripPaise, input.unitsPerStrip);
  const purchaseRatePerStripPaise =
    isSample || input.paidUnits === 0
      ? 0n
      : divRoundHalfUp(
          input.totalInvoiceCostPaise * BigInt(input.unitsPerStrip),
          BigInt(input.paidUnits),
        );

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
    totalInvoiceCostPaise: taxablePaise,
    landedUnitCostPaise: scheme.landedUnitCostPaise,
    purchaseRatePerStripPaise,
    mrpPerStripPaise: input.mrpPerStripPaise,
    unitMrpPaise,
    gstRatePercent: input.gstRatePercent,
    taxablePaise,
    discountPaise: 0n,
    cgstPaise,
    sgstPaise,
    igstPaise,
    lineTotalPaise,
    billedLineGrossPaise: lineTotalPaise,
    rackLocation: input.rackLocation?.trim() || undefined,
  };
}

/**
 * Aggregates GRN lines and computes nearest-rupee round-off + grand total.
 */
export function buildGrnInvoiceCalculation(input: {
  lines: readonly Omit<GrnLineInput, "isInterState">[];
  isInterState: boolean;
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
  return { lines: computedLines, totals };
}
