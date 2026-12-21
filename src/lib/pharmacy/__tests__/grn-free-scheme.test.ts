import { describe, expect, it } from "vitest";
import { rupeesToPaise } from "@/lib/domain/billing-math";
import { buildGrnInvoiceCalculation, computeGrnLine } from "../grn-domain";

describe("Distributor GRN 10+1 free scheme effective cost & ITC math", () => {
  it("computes effective landed unit cost for 10+1 free scheme on 15-tablet strip (150 paid + 15 free)", () => {
    const line = computeGrnLine({
      medicineId: "med-dolo",
      medicineName: "Dolo 650",
      batchNumber: "B26-001A",
      expiryDate: new Date("2028-03-31T00:00:00.000Z"),
      paidUnits: 150, // 10 strips
      freeUnits: 15, // 1 free strip
      totalInvoiceCostPaise: rupeesToPaise("240.00"),
      mrpPerStripPaise: rupeesToPaise("30.00"),
      unitsPerStrip: 15,
      gstRatePercent: 5,
      isInterState: false,
      isSample: false,
    });

    expect(line.totalReceivedUnits).toBe(165);
    // 24000 / 165 = 145.45... -> half-up = 145 paise (₹1.45/tab vs ₹1.60 without free strip)
    expect(line.landedUnitCostPaise).toBe(145n);
    expect(line.unitMrpPaise).toBe(200n);
    expect(line.eligibleForItc).toBe(true);
    expect(line.taxablePaise).toBe(24000n);
    expect(line.cgstPaise).toBe(600n);
    expect(line.sgstPaise).toBe(600n);
    expect(line.igstPaise).toBe(0n);
    expect(line.lineTotalPaise).toBe(25200n);
  });

  it("excludes doctor samples (isSample = true) from GSTR-2B ITC", () => {
    const sampleLine = computeGrnLine({
      medicineId: "med-pan40",
      medicineName: "Pan 40",
      batchNumber: "SMP-PAN40-02",
      expiryDate: new Date("2027-12-31T00:00:00.000Z"),
      paidUnits: 0,
      freeUnits: 30,
      totalInvoiceCostPaise: 0n,
      mrpPerStripPaise: rupeesToPaise("155.00"),
      unitsPerStrip: 15,
      gstRatePercent: 12,
      isInterState: false,
      isSample: true,
    });

    expect(sampleLine.totalReceivedUnits).toBe(30);
    expect(sampleLine.landedUnitCostPaise).toBe(0n);
    expect(sampleLine.eligibleForItc).toBe(false);
    expect(sampleLine.cgstPaise).toBe(0n);
    expect(sampleLine.sgstPaise).toBe(0n);
  });

  it("calculates inter-state IGST and reconciles GRN invoice totals", () => {
    const grn = buildGrnInvoiceCalculation({
      isInterState: true,
      lines: [
        {
          medicineId: "med-1",
          medicineName: "Azithral 500",
          batchNumber: "B27-AZI",
          expiryDate: new Date("2028-01-31T00:00:00.000Z"),
          paidUnits: 50, // 10 strips of 5
          freeUnits: 5, // 1 free strip of 5 (10+1)
          totalInvoiceCostPaise: rupeesToPaise("880.00"),
          mrpPerStripPaise: rupeesToPaise("119.00"),
          unitsPerStrip: 5,
          gstRatePercent: 12,
          isSample: false,
        },
      ],
    });

    expect(grn.lines[0]?.totalReceivedUnits).toBe(55);
    expect(grn.lines[0]?.landedUnitCostPaise).toBe(1600n); // 88000 / 55 = 1600 paise (₹16.00)
    expect(grn.totals.cgstPaise).toBe(0n);
    expect(grn.totals.sgstPaise).toBe(0n);
    expect(grn.totals.igstPaise).toBe(10560n); // 12% of ₹880 = ₹105.60
    expect(
      grn.totals.taxablePaise +
        grn.totals.cgstPaise +
        grn.totals.sgstPaise +
        grn.totals.igstPaise +
        grn.totals.roundOffPaise,
    ).toBe(grn.totals.grandTotalPaise);
  });
});
