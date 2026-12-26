import { getIstDateParts } from "./ist-date";

/**
 * Computes Indian Financial Year label (April 1 00:00 IST to March 31 23:59:59 IST).
 * Example: 2026-03-31 18:29 UTC (23:59 IST) -> "25-26",
 *          2026-03-31 18:30 UTC (00:00 IST Apr 1) -> "26-27".
 */
export function getIndianFiscalYear(date: Date = new Date()): string {
  const { year, month } = getIstDateParts(date); // month is 1-indexed (4 = April)
  const startYear = month >= 4 ? year : year - 1;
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

/**
 * Extracts the numeric sequence from the end of a sequential document number
 * (e.g. "OPD/26-27/00005" -> 5, "UHID-0007" -> 7). Returns 0 if unparseable.
 */
export function extractTrailingSequence(docNumber: string | null | undefined): number {
  if (!docNumber) return 0;
  const match = /(\d+)$/.exec(docNumber.trim());
  if (!match?.[1]) return 0;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * Computes the next collision-free positive integer sequence from existing
 * document numbers and/or row count + stored counter floor.
 */
export function getNextSequenceNumber(
  existingValues: readonly (string | null | undefined)[],
  minimumFloor = 0,
): number {
  let maxSeq = Math.max(0, Math.floor(minimumFloor));
  for (const val of existingValues) {
    const seq = extractTrailingSequence(val);
    if (seq > maxSeq) {
      maxSeq = seq;
    }
  }
  return maxSeq + 1;
}
