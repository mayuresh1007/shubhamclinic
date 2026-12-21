import { describe, expect, it } from "vitest";
import { formatSequentialDocNumber, getIndianFiscalYear } from "@/lib/domain/invoice-number";

describe("Indian FY sequential document numbering", () => {
  it("rolls over cleanly on April 1", () => {
    expect(getIndianFiscalYear(new Date("2026-03-31T23:59:59.000Z"))).toBe("25-26");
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
});
