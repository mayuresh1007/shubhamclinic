export interface FefoBatchCandidate {
  id: string;
  batchNumber: string;
  expiryDate: Date;
  availableUnits: number;
  isActive: boolean;
  isSample?: boolean;
}

export class ExpiredBatchError extends Error {
  constructor(batchNumber: string) {
    super(`Batch ${batchNumber} is expired and cannot be billed.`);
    this.name = "ExpiredBatchError";
  }
}

/**
 * Normalizes a Date to UTC calendar-day midnight for reliable expiry comparison.
 */
function toUtcDayStartMs(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/**
 * Hard check: a batch is expired if expiryDate <= today.
 */
export function isBatchExpired(expiryDate: Date, today: Date = new Date()): boolean {
  return toUtcDayStartMs(expiryDate) <= toUtcDayStartMs(today);
}

/**
 * Throws ExpiredBatchError if the batch cannot legally be billed today.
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
 * expiryDate > today and availableUnits > 0.
 */
export function selectFefoBatch<T extends FefoBatchCandidate>(
  batches: readonly T[],
  today: Date = new Date(),
): T | null {
  const eligible = batches.filter(
    (b) => b.isActive && !b.isSample && b.availableUnits > 0 && !isBatchExpired(b.expiryDate, today),
  );

  if (eligible.length === 0) {
    return null;
  }

  eligible.sort((a, b) => toUtcDayStartMs(a.expiryDate) - toUtcDayStartMs(b.expiryDate));
  return eligible[0] ?? null;
}
