import { describe, expect, it } from "vitest";
import { ExpiredBatchError } from "@/lib/domain/fefo";
import {
  InsufficientStockError,
  resolveBatchForSale,
  type PosBatchCandidate,
} from "../pos-domain";

const TODAY = new Date("2026-12-21T00:00:00.000Z");

function makeBatch(overrides: Partial<PosBatchCandidate> & { id: string; batchNumber: string }): PosBatchCandidate {
  return {
    expiryDate: new Date("2027-06-30T00:00:00.000Z"),
    availableUnits: 100,
    isActive: true,
    isSample: false,
    mrpPerStripPaise: 15000n,
    unitMrpPaise: 1500n,
    ...overrides,
  };
}

describe("Pharmacy FEFO auto-selection & expiry hard block", () => {
  it("selects the active non-sample batch with earliest valid expiry > today and stock >= qtyUnits", () => {
    const batches: PosBatchCandidate[] = [
      makeBatch({
        id: "b-expired",
        batchNumber: "EXP-01",
        expiryDate: new Date("2026-11-30T00:00:00.000Z"),
        availableUnits: 50,
      }),
      makeBatch({
        id: "b-today",
        batchNumber: "EXP-TODAY",
        expiryDate: new Date("2026-12-21T00:00:00.000Z"),
        availableUnits: 50,
      }),
      makeBatch({
        id: "b-sample",
        batchNumber: "SMP-01",
        expiryDate: new Date("2027-01-15T00:00:00.000Z"),
        isSample: true,
        availableUnits: 50,
      }),
      makeBatch({
        id: "b-empty",
        batchNumber: "ZERO-01",
        expiryDate: new Date("2027-02-01T00:00:00.000Z"),
        availableUnits: 0,
      }),
      makeBatch({
        id: "b-later",
        batchNumber: "B27-LATE",
        expiryDate: new Date("2028-03-01T00:00:00.000Z"),
        availableUnits: 80,
      }),
      makeBatch({
        id: "b-fefo",
        batchNumber: "B27-FEFO",
        expiryDate: new Date("2027-04-01T00:00:00.000Z"),
        availableUnits: 15,
      }),
    ];

    const chosen = resolveBatchForSale(batches, { qtyUnits: 4, today: TODAY });
    expect(chosen.id).toBe("b-fefo");
    expect(chosen.batchNumber).toBe("B27-FEFO");
  });

  it("hard-blocks an explicitly requested batch when expiryDate < today", () => {
    const expired = makeBatch({
      id: "b-exp",
      batchNumber: "EXP-OLD-99",
      expiryDate: new Date("2026-10-01T00:00:00.000Z"),
    });

    expect(() =>
      resolveBatchForSale([expired], { requestedBatchId: "b-exp", qtyUnits: 3, today: TODAY }),
    ).toThrow(ExpiredBatchError);
  });

  it("hard-blocks an explicitly requested batch when expiryDate === today", () => {
    const expiresToday = makeBatch({
      id: "b-today",
      batchNumber: "EXP-DAY-0",
      expiryDate: new Date("2026-12-21T18:30:00.000Z"),
    });

    expect(() =>
      resolveBatchForSale([expiresToday], { requestedBatchId: "b-today", qtyUnits: 1, today: TODAY }),
    ).toThrow(ExpiredBatchError);
  });

  it("throws InsufficientStockError when active valid batches lack requested qtyUnits", () => {
    const lowStock = makeBatch({
      id: "b-low",
      batchNumber: "B27-LOW",
      expiryDate: new Date("2027-05-01T00:00:00.000Z"),
      availableUnits: 2,
    });

    expect(() =>
      resolveBatchForSale([lowStock], { requestedBatchId: "b-low", qtyUnits: 3, today: TODAY }),
    ).toThrow(InsufficientStockError);
  });
});
