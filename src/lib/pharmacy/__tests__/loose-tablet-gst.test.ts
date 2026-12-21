import { describe, expect, it } from "vitest";
import { rupeesToPaise } from "@/lib/domain/billing-math";
import { buildPosInvoiceCalculation, computeLooseUnitLine } from "../pos-domain";

describe("Loose-tablet pro-rata MRP & GST rounding (3, 4, 7 tablets from 10- and 15-tab strips)", () => {
  it.each([
    // 10-tablet strip cases (strip MRP ₹147.00 -> unit MRP ₹14.70; ₹99.50 -> ₹9.95; ₹215.00 -> ₹21.50)
    { stripMrp: "147.00", unitsPerStrip: 10, qtyUnits: 3, gstRate: 12 as const, expectedUnitPaise: 1470n, expectedGrossPaise: 4410n },
    { stripMrp: "99.50", unitsPerStrip: 10, qtyUnits: 4, gstRate: 5 as const, expectedUnitPaise: 995n, expectedGrossPaise: 3980n },
    { stripMrp: "215.00", unitsPerStrip: 10, qtyUnits: 7, gstRate: 18 as const, expectedUnitPaise: 2150n, expectedGrossPaise: 15050n },
    // 15-tablet strip cases (strip MRP ₹30.00 -> ₹2.00/tab; ₹100.00 -> floor(10000/15)=666p; ₹218.50 -> floor(21850/15)=1456p)
    { stripMrp: "30.00", unitsPerStrip: 15, qtyUnits: 3, gstRate: 5 as const, expectedUnitPaise: 200n, expectedGrossPaise: 600n },
    { stripMrp: "100.00", unitsPerStrip: 15, qtyUnits: 4, gstRate: 12 as const, expectedUnitPaise: 666n, expectedGrossPaise: 2664n },
    { stripMrp: "218.50", unitsPerStrip: 15, qtyUnits: 7, gstRate: 18 as const, expectedUnitPaise: 1456n, expectedGrossPaise: 10192n },
  ])(
    "calculates exact loose MRP & intra-state GST for $qtyUnits tabs of $unitsPerStrip-tab strip (₹$stripMrp @ $gstRate% GST)",
    ({ stripMrp, unitsPerStrip, qtyUnits, gstRate, expectedUnitPaise, expectedGrossPaise }) => {
      const result = computeLooseUnitLine({
        stripMrpPaise: rupeesToPaise(stripMrp),
        unitsPerStrip,
        qtyUnits,
        gstRatePercent: gstRate,
        isInterState: false,
      });

      expect(result.isLoose).toBe(true);
      expect(result.unitMrpPaise).toBe(expectedUnitPaise);
      expect(result.maxAllowedPaise).toBe(expectedGrossPaise);
      expect(result.billedLineGrossPaise).toBe(expectedGrossPaise);
      // Billed loose price must never exceed pro-rata strip MRP
      expect(result.billedLineGrossPaise * BigInt(unitsPerStrip)).toBeLessThanOrEqual(
        rupeesToPaise(stripMrp) * BigInt(qtyUnits),
      );
      // Exact paisa reconciliation
      expect(result.taxablePaise + result.cgstPaise + result.sgstPaise + result.igstPaise).toBe(
        result.billedLineGrossPaise,
      );
      expect(result.igstPaise).toBe(0n);
    },
  );

  it("supports 0% GST loose tablets and reconciles multi-line invoice totals with roundOff to exact paisa", () => {
    const calc = buildPosInvoiceCalculation({
      today: new Date("2026-12-21T00:00:00.000Z"),
      isInterState: false,
      lines: [
        {
          medicineId: "m1",
          medicineName: "Augmentin 625 Duo",
          hsnCode: "30042099",
          scheduleType: "H",
          batchId: "b1",
          batchNumber: "B27-01",
          expiryDate: new Date("2027-08-01T00:00:00.000Z"),
          availableUnits: 40,
          isActive: true,
          isSample: false,
          stripMrpPaise: rupeesToPaise("218.50"),
          unitsPerStrip: 15,
          qtyUnits: 7,
          gstRatePercent: 12,
        },
        {
          medicineId: "m2",
          medicineName: "Oral Electrolyte Powder",
          hsnCode: "30049099",
          scheduleType: "OTC",
          batchId: "b2",
          batchNumber: "B27-02",
          expiryDate: new Date("2027-09-01T00:00:00.000Z"),
          availableUnits: 50,
          isActive: true,
          isSample: false,
          stripMrpPaise: rupeesToPaise("100.00"),
          unitsPerStrip: 10,
          qtyUnits: 3,
          gstRatePercent: 0,
        },
      ],
    });

    const t = calc.totals;
    expect(t.grandTotalPaise % 100n).toBe(0n);
    expect(t.taxablePaise + t.cgstPaise + t.sgstPaise + t.igstPaise + t.roundOffPaise).toBe(
      t.grandTotalPaise,
    );
  });

  it("rejects billed loose price exceeding pro-rata unitMrp * qtyUnits", () => {
    expect(() =>
      computeLooseUnitLine({
        stripMrpPaise: rupeesToPaise("100.00"),
        unitsPerStrip: 15, // floor(10000/15) = 666 paise -> 4 tabs = 2664 paise
        qtyUnits: 4,
        billedLineGrossPaise: 2668n,
        gstRatePercent: 12,
        isInterState: false,
      }),
    ).toThrow(/exceeds legal MRP cap/);
  });
});
