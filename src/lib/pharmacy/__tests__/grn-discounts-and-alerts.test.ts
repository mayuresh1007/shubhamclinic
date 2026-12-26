import { describe, expect, it } from "vitest";
import { rupeesToPaise } from "@/lib/domain/billing-math";
import {
  buildGrnInvoiceCalculation,
  computeGrnLine,
  computeRateAndMarginMetrics,
  computeWeightedAverageUnitCostPaise,
} from "../grn-domain";

describe("GRN trade/cash discounts, weighted cost & rate-hike/margin alerts", () => {
  it("applies trade discount percentage before GST and free-scheme landed cost", () => {
    const line = computeGrnLine({
      medicineId: "m1",
      medicineName: "Dolo 650",
      batchNumber: "B27-001",
      expiryDate: new Date("2028-06-30T00:00:00.000Z"),
      paidUnits: 150, // 10 strips
      freeUnits: 15, // +1 free strip
      totalInvoiceCostPaise: rupeesToPaise("1000.00"),
      tradeDiscountPct: 10, // -100.00 -> net taxable 900.00
      mrpPerStripPaise: rupeesToPaise("150.00"), // unit MRP 10.00
      unitsPerStrip: 15,
      gstRatePercent: 5,
      isInterState: false,
      previousLandedUnitCostPaise: rupeesToPaise("5.00"),
      lowMarginThresholdPct: 10,
      rateHikeAlertPct: 5,
    });

    expect(line.grossInvoiceCostPaise).toBe(100_000n);
    expect(line.discountPaise).toBe(10_000n);
    expect(line.taxablePaise).toBe(90_000n);
    expect(line.cgstPaise + line.sgstPaise).toBe(4_500n); // 5% of 900.00 = 45.00
    // Landed cost = 90000 / 165 = 545 paise (round half up)
    expect(line.landedUnitCostPaise).toBe(545n);
    expect(line.rateVariancePct).toBe(9); // +9% vs 5.00
    expect(line.isRateHikeAlert).toBe(true);
    expect(line.marginPct).toBe(45.5); // (10.00 - 5.45) / 10.00
    expect(line.isLowMarginAlert).toBe(false);
  });

  it("computes weighted-average unit cost when re-receiving into an existing batch", () => {
    // 100 units @ ₹1.00 + 100 units @ ₹2.00 = ₹1.50/unit
    expect(computeWeightedAverageUnitCostPaise(100, 100n, 100, 200n)).toBe(150n);
    // 150 units @ ₹1.60 + 50 units @ ₹2.00 = (24000 + 10000) / 200 = ₹1.70
    expect(computeWeightedAverageUnitCostPaise(150, 160n, 50, 200n)).toBe(170n);
  });

  it("flags low margin when landed cost squeezes below threshold", () => {
    const metrics = computeRateAndMarginMetrics({
      newLandedUnitCostPaise: 930n,
      unitMrpPaise: 1000n,
      previousLandedUnitCostPaise: 920n,
      lowMarginThresholdPct: 10,
      rateHikeAlertPct: 5,
    });
    expect(metrics.marginPct).toBe(7);
    expect(metrics.isLowMarginAlert).toBe(true);
    expect(metrics.isRateHikeAlert).toBe(false);
  });

  it("subtracts header cash discount cleanly in buildGrnInvoiceCalculation", () => {
    const calc = buildGrnInvoiceCalculation({
      isInterState: false,
      cashDiscountPaise: 5_000n, // ₹50 cash discount
      lines: [
        {
          medicineId: "m1",
          medicineName: "Pan 40",
          batchNumber: "B27-PAN",
          expiryDate: new Date("2028-06-30T00:00:00.000Z"),
          paidUnits: 150,
          freeUnits: 0,
          totalInvoiceCostPaise: rupeesToPaise("1000.00"),
          mrpPerStripPaise: rupeesToPaise("165.00"),
          unitsPerStrip: 15,
          gstRatePercent: 5,
        },
      ],
    });

    expect(calc.totals.grandTotalPaise).toBe(105_000n);
    expect(calc.cashDiscountPaise).toBe(5_000n);
    expect(calc.netPayablePaise).toBe(100_000n);
  });
});
