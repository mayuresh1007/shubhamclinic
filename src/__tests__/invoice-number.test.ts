import { describe, expect, it } from "vitest";
import {
  extractTrailingSequence,
  formatSequentialDocNumber,
  getIndianFiscalYear,
  getNextSequenceNumber,
} from "@/lib/domain/invoice-number";

describe("Indian FY sequential document numbering", () => {
  it("rolls over cleanly on April 1 00:00 IST (Asia/Kolkata)", () => {
    // 2026-03-31 18:29:59 UTC == 2026-03-31 23:59:59 IST -> FY 25-26
    expect(getIndianFiscalYear(new Date("2026-03-31T18:29:59.000Z"))).toBe("25-26");
    // 2026-03-31 18:30:00 UTC == 2026-04-01 00:00:00 IST -> FY 26-27
    expect(getIndianFiscalYear(new Date("2026-03-31T18:30:00.000Z"))).toBe("26-27");
    expect(getIndianFiscalYear(new Date("2026-04-01T00:00:00.000Z"))).toBe("26-27");
    expect(getIndianFiscalYear(new Date("2026-12-21T00:00:00.000Z"))).toBe("26-27");
    expect(getIndianFiscalYear(new Date("2027-01-15T00:00:00.000Z"))).toBe("26-27");
  });

  it("formats INV and OPD sequences with zero padding", () => {
    expect(formatSequentialDocNumber("INV", "26-27", 1)).toBe("INV/26-27/00001");
    expect(formatSequentialDocNumber("opd", "26-27", 42)).toBe("OPD/26-27/00042");
    expect(() => formatSequentialDocNumber("INV", "2026", 1)).toThrow();
    expect(() => formatSequentialDocNumber("INV", "26-27", 0)).toThrow();
  });

  it("derives next collision-free sequence above existing records and tenant counters", () => {
    expect(extractTrailingSequence("OPD/26-27/00005")).toBe(5);
    expect(extractTrailingSequence("UHID-0007")).toBe(7);
    expect(extractTrailingSequence(null)).toBe(0);
    expect(getNextSequenceNumber(["OPD/26-27/00005", "OPD/26-27/00003"], 3)).toBe(6);
    expect(getNextSequenceNumber([], 1)).toBe(2);
  });
});
