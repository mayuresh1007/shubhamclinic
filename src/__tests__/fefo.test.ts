import { describe, expect, it } from "vitest";
import {
  ExpiredBatchError,
  assertBatchNotExpired,
  isBatchExpired,
  selectFefoBatch,
} from "@/lib/domain/fefo";

describe("FEFO batch selection & expiry guard", () => {
  const today = new Date("2026-12-21T00:00:00.000Z");

  it("blocks batches expiring on or before today", () => {
    expect(isBatchExpired(new Date("2026-12-20T00:00:00.000Z"), today)).toBe(true);
    expect(isBatchExpired(new Date("2026-12-21T00:00:00.000Z"), today)).toBe(true);
    expect(isBatchExpired(new Date("2026-12-22T00:00:00.000Z"), today)).toBe(false);

    expect(() =>
      assertBatchNotExpired(
        { batchNumber: "EXP-01", expiryDate: new Date("2026-12-21T00:00:00.000Z") },
        today,
      ),
    ).toThrow(ExpiredBatchError);
  });

  it("auto-selects earliest valid non-sample active batch with stock > 0", () => {
    const selected = selectFefoBatch(
      [
        {
          id: "expired",
          batchNumber: "B-EXP",
          expiryDate: new Date("2026-11-01T00:00:00.000Z"),
          availableUnits: 50,
          isActive: true,
        },
        {
          id: "zero",
          batchNumber: "B-ZERO",
          expiryDate: new Date("2027-01-15T00:00:00.000Z"),
          availableUnits: 0,
          isActive: true,
        },
        {
          id: "sample",
          batchNumber: "B-SMP",
          expiryDate: new Date("2027-02-01T00:00:00.000Z"),
          availableUnits: 30,
          isActive: true,
          isSample: true,
        },
        {
          id: "later",
          batchNumber: "B-LATE",
          expiryDate: new Date("2028-03-01T00:00:00.000Z"),
          availableUnits: 100,
          isActive: true,
        },
        {
          id: "earliest-valid",
          batchNumber: "B-FEFO",
          expiryDate: new Date("2027-05-01T00:00:00.000Z"),
          availableUnits: 12,
          isActive: true,
        },
      ],
      today,
    );

    expect(selected?.id).toBe("earliest-valid");
  });
});
