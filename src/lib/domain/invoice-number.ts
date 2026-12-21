/**
 * Computes Indian Financial Year label (April 1 to March 31).
 * Example: 2026-03-31 -> "25-26", 2026-04-01 -> "26-27".
 */
export function getIndianFiscalYear(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const monthZeroIndexed = date.getUTCMonth(); // 0 = Jan, 3 = Apr
  const startYear = monthZeroIndexed >= 3 ? year : year - 1;
  const endYear = startYear + 1;
  const fmt = (y: number) => String(y % 100).padStart(2, "0");
  return `${fmt(startYear)}-${fmt(endYear)}`;
}

/**
 * Formats sequential FY invoice or OPD receipt numbers.
 * Example: ("INV", "26-27", 1) -> "INV/26-27/00001"
 */
export function formatSequentialDocNumber(
  prefix: string,
  fiscalYear: string,
  sequence: number,
  padLength = 5,
): string {
  if (!prefix.trim()) {
    throw new Error("Document prefix cannot be empty.");
  }
  if (!/^\d{2}-\d{2}$/.test(fiscalYear)) {
    throw new Error(`Invalid fiscal year format: "${fiscalYear}"`);
  }
  if (!Number.isInteger(sequence) || sequence <= 0) {
    throw new Error("Sequence number must be a positive integer.");
  }
  return `${prefix.trim().toUpperCase()}/${fiscalYear}/${String(sequence).padStart(padLength, "0")}`;
}
