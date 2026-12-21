import { describe, expect, it } from "vitest";
import {
  calculateGrnScheme,
  calculateGstInclusiveLine,
  calculateInvoiceTotals,
  computeMaxLoosePricePaise,
  computeUnitMrpPaise,
  paiseToRupees,
  rupeesToPaise,
} from "@/lib/domain/billing-math";

describe("billing-math (exact integer paise)", () => {
  it("converts rupee strings to paise and back without float drift", () => {
    expect(rupeesToPaise("123.45")).toBe(12345n);
    expect(rupeesToPaise("40")).toBe(4000n);
    expect(rupeesToPaise("-0.34")).toBe(-34n);
    expect(paiseToRupees(12345n)).toBe("123.45");
    expect(paiseToRupees(-34n)).toBe("-0.34");
    expect(() => rupeesToPaise("12.345")).toThrow();
  });

  it("caps loose-tablet pro-rata price so it NEVER exceeds unitMrp * qtyUnits", () => {
    // Strip of 15 tablets at ₹33.75 => ₹2.25/tablet
    expect(computeUnitMrpPaise(rupeesToPaise("33.75"), 15)).toBe(225n);
    expect(computeMaxLoosePricePaise(rupeesToPaise("33.75"), 15, 6)).toBe(1350n);

    // Non-divisible strip: ₹10.00 / 3 tablets => floor ₹3.33/tablet => 3 tablets = ₹9.99 <= ₹10.00
    expect(computeUnitMrpPaise(rupeesToPaise("10.00"), 3)).toBe(333n);
    expect(computeMaxLoosePricePaise(rupeesToPaise("10.00"), 3, 3)).toBe(999n);

    expect(() =>
      calculateGstInclusiveLine({
        stripMrpPaise: rupeesToPaise("33.75"),
        unitsPerStrip: 15,
        qtyUnits: 6,
        billedLineGrossPaise: 1351n, // 1 paisa above MRP cap
        gstRatePercent: 5,
        isInterState: false,
      }),
    ).toThrow(/exceeds legal MRP cap/);
  });

  it("splits intra-state GST into CGST + SGST and reconciles to exact paisa", () => {
    const rates = [0, 5, 12, 18] as const;
    for (const rate of rates) {
      const line = calculateGstInclusiveLine({
        stripMrpPaise: rupeesToPaise("118.00"),
        unitsPerStrip: 10,
        qtyUnits: 10,
        billedLineGrossPaise: rupeesToPaise("118.00"),
        gstRatePercent: rate,
        isInterState: false,
      });
      expect(line.igstPaise).toBe(0n);
      expect(line.taxablePaise + line.cgstPaise + line.sgstPaise).toBe(line.billedLineGrossPaise);
    }

    const eighteen = calculateGstInclusiveLine({
      stripMrpPaise: rupeesToPaise("118.00"),
      unitsPerStrip: 10,
      qtyUnits: 10,
      billedLineGrossPaise: rupeesToPaise("118.00"),
      gstRatePercent: 18,
      isInterState: false,
    });
    expect(eighteen.taxablePaise).toBe(10000n);
    expect(eighteen.cgstPaise).toBe(900n);
    expect(eighteen.sgstPaise).toBe(900n);
  });

  it("uses IGST for inter-state B2B invoices", () => {
    const line = calculateGstInclusiveLine({
      stripMrpPaise: rupeesToPaise("105.00"),
      unitsPerStrip: 10,
      qtyUnits: 10,
      billedLineGrossPaise: rupeesToPaise("105.00"),
      gstRatePercent: 5,
      isInterState: true,
    });
    expect(line.cgstPaise).toBe(0n);
    expect(line.sgstPaise).toBe(0n);
    expect(line.taxablePaise).toBe(10000n);
    expect(line.igstPaise).toBe(500n);
  });

  it("rounds grand total to nearest ₹1 with exact roundOff reconciliation", () => {
    const line1 = calculateGstInclusiveLine({
      stripMrpPaise: rupeesToPaise("33.75"),
      unitsPerStrip: 15,
      qtyUnits: 6,
      billedLineGrossPaise: rupeesToPaise("13.50"),
      gstRatePercent: 5,
      isInterState: false,
    });
    const line2 = calculateGstInclusiveLine({
      stripMrpPaise: rupeesToPaise("118.00"),
      unitsPerStrip: 10,
      qtyUnits: 10,
      billedLineGrossPaise: rupeesToPaise("118.00"),
      gstRatePercent: 5,
      isInterState: false,
    });

    const totals = calculateInvoiceTotals([line1, line2]);
    expect(totals.rawTotalPaise).toBe(13150n); // ₹131.50
    expect(totals.grandTotalPaise).toBe(13200n); // ₹132.00 (half-up)
    expect(totals.roundOffPaise).toBe(50n);
    expect(
      totals.taxablePaise +
        totals.cgstPaise +
        totals.sgstPaise +
        totals.igstPaise +
        totals.roundOffPaise,
    ).toBe(totals.grandTotalPaise);
  });

  it("computes GRN 10+1 free scheme landed cost and excludes doctor samples from ITC", () => {
    const paid = calculateGrnScheme({
      paidUnits: 100,
      freeUnits: 10,
      totalInvoiceCostPaise: rupeesToPaise("1100.00"),
      isSample: false,
    });
    expect(paid.totalReceivedUnits).toBe(110);
    expect(paid.landedUnitCostPaise).toBe(1000n); // ₹10.00/unit
    expect(paid.eligibleForItc).toBe(true);

    const sample = calculateGrnScheme({
      paidUnits: 0,
      freeUnits: 30,
      totalInvoiceCostPaise: 0n,
      isSample: true,
    });
    expect(sample.landedUnitCostPaise).toBe(0n);
    expect(sample.eligibleForItc).toBe(false);
  });
});
