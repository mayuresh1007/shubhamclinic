import { getDbDateKeyMs, getIstCalendarDayStartMs } from "./ist-date";

export interface FefoBatchCandidate {
  id: string;
  batchNumber: string;
  expiryDate: Date;
  availableUnits: number;
  isActive: boolean;
  isSample?: boolean;
  isQuarantined?: boolean;
}

export class ExpiredBatchError extends Error {
  constructor(batchNumber: string) {
    super(`Batch ${batchNumber} is expired and cannot be billed.`);
    this.name = "ExpiredBatchError";
  }
}

/**
 * Hard check: a batch is expired if its calendar expiryDate <= today in IST (Asia/Kolkata).
 */
export function isBatchExpired(expiryDate: Date, today: Date = new Date()): boolean {
  return getDbDateKeyMs(expiryDate) <= getIstCalendarDayStartMs(today);
}

/**
 * Throws ExpiredBatchError if the batch cannot legally be billed today (IST).
 */
export function assertBatchNotExpired(
  batch: Pick<FefoBatchCandidate, "batchNumber" | "expiryDate">,
  today: Date = new Date(),
): void {
  if (isBatchExpired(batch.expiryDate, today)) {
    throw new ExpiredBatchError(batch.batchNumber);
  }
}

/**
 * FEFO auto-selection: returns the active, non-sample batch with earliest valid
 * expiryDate > today (IST) and availableUnits > 0.
 */
export function selectFefoBatch<T extends FefoBatchCandidate>(
  batches: readonly T[],
  today: Date = new Date(),
): T | null {
  const eligible = batches.filter(
    (b) =>
      b.isActive &&
      !b.isSample &&
      !b.isQuarantined &&
      b.availableUnits > 0 &&
      !isBatchExpired(b.expiryDate, today),
  );

  if (eligible.length === 0) {
    return null;
  }

  eligible.sort((a, b) => getDbDateKeyMs(a.expiryDate) - getDbDateKeyMs(b.expiryDate));
  return eligible[0] ?? null;
}
