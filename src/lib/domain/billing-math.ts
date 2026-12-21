export const VALID_GST_RATES = [0, 5, 12, 18] as const;
export type GstRatePercent = (typeof VALID_GST_RATES)[number];

/**
 * Converts a decimal rupee string (e.g. "123.45", "-0.34", "40") to exact integer paise (BigInt).
 * Never uses JavaScript floating-point math.
 */
export function rupeesToPaise(input: string): bigint {
  const trimmed = input.trim();
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid monetary rupee string: "${input}"`);
  }
  const sign = match[1] === "-" ? -1n : 1n;
  const whole = BigInt(match[2] ?? "0");
  const fracRaw = (match[3] ?? "").padEnd(2, "0");
  const frac = BigInt(fracRaw);
  return sign * (whole * 100n + frac);
}

/**
 * Formats integer paise (BigInt) into a canonical 2-decimal rupee string (e.g. "123.45").
 */
export function paiseToRupees(paise: bigint): string {
  const isNegative = paise < 0n;
  const abs = isNegative ? -paise : paise;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, "0");
  return `${isNegative ? "-" : ""}${whole.toString()}.${frac}`;
}

/**
 * Exact BigInt division with half-up rounding away from zero.
 */
export function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) {
    throw new Error("Denominator must be positive.");
  }
  const isNegative = numerator < 0n;
  const absNum = isNegative ? -numerator : numerator;
  const quotient = absNum / denominator;
  const remainder = absNum % denominator;
  const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient;
  return isNegative ? -rounded : rounded;
}

/**
 * Floor unit MRP per base unit (e.g. 1 tablet) so loose sales NEVER exceed strip MRP.
 */
export function computeUnitMrpPaise(stripMrpPaise: bigint, unitsPerStrip: number): bigint {
  if (!Number.isInteger(unitsPerStrip) || unitsPerStrip <= 0) {
    throw new Error("unitsPerStrip must be a positive integer.");
  }
  if (stripMrpPaise < 0n) {
    throw new Error("stripMrpPaise cannot be negative.");
  }
  return stripMrpPaise / BigInt(unitsPerStrip);
}

/**
 * Maximum legal billed amount for `qtyUnits` base units based on pro-rata strip MRP (floored).
 */
export function computeMaxLoosePricePaise(
  stripMrpPaise: bigint,
  unitsPerStrip: number,
  qtyUnits: number,
): bigint {
  if (!Number.isInteger(qtyUnits) || qtyUnits <= 0) {
    throw new Error("qtyUnits must be a positive integer.");
  }
  const unitMrpPaise = computeUnitMrpPaise(stripMrpPaise, unitsPerStrip);
  return unitMrpPaise * BigInt(qtyUnits);
}

export interface GstInclusiveLineInput {
  stripMrpPaise: bigint;
  unitsPerStrip: number;
  qtyUnits: number;
  billedLineGrossPaise: bigint;
  gstRatePercent: GstRatePercent;
  isInterState: boolean;
}

export interface GstInclusiveLineResult {
  unitMrpPaise: bigint;
  maxAllowedPaise: bigint;
  billedLineGrossPaise: bigint;
  discountPaise: bigint;
  taxablePaise: bigint;
  cgstPaise: bigint;
  sgstPaise: bigint;
  igstPaise: bigint;
}

/**
 * Calculates GST-inclusive line breakdown in exact integer paise.
 * Enforces the loose-tablet MRP cap and guarantees:
 *   taxablePaise + cgstPaise + sgstPaise + igstPaise === billedLineGrossPaise
 */
export function calculateGstInclusiveLine(input: GstInclusiveLineInput): GstInclusiveLineResult {
  if (!VALID_GST_RATES.includes(input.gstRatePercent)) {
    throw new Error(`Unsupported GST rate: ${input.gstRatePercent}%`);
  }
  if (input.billedLineGrossPaise < 0n) {
    throw new Error("billedLineGrossPaise cannot be negative.");
  }

  const unitMrpPaise = computeUnitMrpPaise(input.stripMrpPaise, input.unitsPerStrip);
  const maxAllowedPaise = computeMaxLoosePricePaise(
    input.stripMrpPaise,
    input.unitsPerStrip,
    input.qtyUnits,
  );

  if (input.billedLineGrossPaise > maxAllowedPaise) {
    throw new Error(
      `Billed amount ₹${paiseToRupees(input.billedLineGrossPaise)} exceeds legal MRP cap ₹${paiseToRupees(maxAllowedPaise)}.`,
    );
  }

  const discountPaise = maxAllowedPaise - input.billedLineGrossPaise;
  const taxablePaise =
    input.gstRatePercent === 0
      ? input.billedLineGrossPaise
      : divRoundHalfUp(input.billedLineGrossPaise * 100n, BigInt(100 + input.gstRatePercent));

  const totalTaxPaise = input.billedLineGrossPaise - taxablePaise;

  const igstPaise = input.isInterState ? totalTaxPaise : 0n;
  const cgstPaise = input.isInterState ? 0n : totalTaxPaise / 2n;
  const sgstPaise = input.isInterState ? 0n : totalTaxPaise - cgstPaise;

  return {
    unitMrpPaise,
    maxAllowedPaise,
    billedLineGrossPaise: input.billedLineGrossPaise,
    discountPaise,
    taxablePaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
  };
}

export interface InvoiceTotalsResult {
  taxablePaise: bigint;
  discountPaise: bigint;
  cgstPaise: bigint;
  sgstPaise: bigint;
  igstPaise: bigint;
  rawTotalPaise: bigint;
  roundOffPaise: bigint;
  grandTotalPaise: bigint;
}

/**
 * Aggregates GST lines and rounds grand total to nearest ₹1 (100 paise).
 * Guarantees: taxablePaise + cgstPaise + sgstPaise + igstPaise + roundOffPaise === grandTotalPaise.
 */
export function calculateInvoiceTotals(
  lines: readonly Pick<
    GstInclusiveLineResult,
    "taxablePaise" | "discountPaise" | "cgstPaise" | "sgstPaise" | "igstPaise" | "billedLineGrossPaise"
  >[],
): InvoiceTotalsResult {
  let taxablePaise = 0n;
  let discountPaise = 0n;
  let cgstPaise = 0n;
  let sgstPaise = 0n;
  let igstPaise = 0n;
  let rawTotalPaise = 0n;

  for (const line of lines) {
    taxablePaise += line.taxablePaise;
    discountPaise += line.discountPaise;
    cgstPaise += line.cgstPaise;
    sgstPaise += line.sgstPaise;
    igstPaise += line.igstPaise;
    rawTotalPaise += line.billedLineGrossPaise;
  }

  const roundedRupees = divRoundHalfUp(rawTotalPaise, 100n);
  const grandTotalPaise = roundedRupees * 100n;
  const roundOffPaise = grandTotalPaise - rawTotalPaise;

  return {
    taxablePaise,
    discountPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    rawTotalPaise,
    roundOffPaise,
    grandTotalPaise,
  };
}

export interface GrnSchemeInput {
  paidUnits: number;
  freeUnits: number;
  totalInvoiceCostPaise: bigint;
  isSample?: boolean;
}

export interface GrnSchemeResult {
  totalReceivedUnits: number;
  landedUnitCostPaise: bigint;
  eligibleForItc: boolean;
}

/**
 * Distributor GRN free-scheme math (e.g. 10 + 1 Free).
 * Doctor samples are excluded from GSTR-2B ITC reports.
 */
export function calculateGrnScheme(input: GrnSchemeInput): GrnSchemeResult {
  if (!Number.isInteger(input.paidUnits) || input.paidUnits < 0) {
    throw new Error("paidUnits must be a non-negative integer.");
  }
  if (!Number.isInteger(input.freeUnits) || input.freeUnits < 0) {
    throw new Error("freeUnits must be a non-negative integer.");
  }
  const totalReceivedUnits = input.paidUnits + input.freeUnits;
  if (totalReceivedUnits <= 0) {
    throw new Error("Total received units must be greater than zero.");
  }
  if (input.totalInvoiceCostPaise < 0n) {
    throw new Error("totalInvoiceCostPaise cannot be negative.");
  }

  const isSample = Boolean(input.isSample);
  const landedUnitCostPaise = isSample
    ? 0n
    : divRoundHalfUp(input.totalInvoiceCostPaise, BigInt(totalReceivedUnits));

  return {
    totalReceivedUnits,
    landedUnitCostPaise,
    eligibleForItc: !isSample,
  };
}
