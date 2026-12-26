import { describe, expect, it } from "vitest";
import {
  calculateStockValuationAndRadar,
  classifyExpiryBucket,
} from "../stock-valuation";

describe("stock valuation & 4-bucket expiry radar", () => {
  const today = new Date("2026-12-26T05:00:00.000Z"); // 2026-12-26 10:30 IST

  const sampleMedicines = [
    {
      id: "m1",
      skuCode: "MED-001",
      brandName: "Dolo 650",
      genericName: "Paracetamol",
      unitsPerStrip: 15,
      batches: [
        {
          id: "b-exp",
          batchNumber: "EXP-01",
          expiryDate: new Date("2026-12-20T00:00:00.000Z"),
          availableUnits: 10,
          isActive: true,
          isSample: false,
          rackLocation: "Q-1",
          unitMrp: "2.00",
          landedUnitCost: "1.20",
        },
        {
          id: "b-30",
          batchNumber: "NEAR-30",
          expiryDate: new Date("2027-01-10T00:00:00.000Z"), // +15d
          availableUnits: 20,
          isActive: true,
          isSample: false,
          rackLocation: "A-01",
          unitMrp: "2.25",
          landedUnitCost: "1.50",
        },
        {
          id: "b-60",
          batchNumber: "NEAR-60",
          expiryDate: new Date("2027-02-09T00:00:00.000Z"), // +45d
          availableUnits: 10,
          isActive: true,
          isSample: false,
          rackLocation: "A-01",
          unitMrp: "2.25",
          landedUnitCost: "1.50",
        },
        {
          id: "b-90",
          batchNumber: "NEAR-90",
          expiryDate: new Date("2027-03-11T00:00:00.000Z"), // +75d
          availableUnits: 10,
          isActive: true,
          isSample: false,
          rackLocation: "A-02",
          unitMrp: "2.25",
          landedUnitCost: "1.50",
        },
        {
          id: "b-quar",
          batchNumber: "QUAR-01",
          expiryDate: new Date("2028-01-01T00:00:00.000Z"),
          availableUnits: 5,
          isActive: true,
          isSample: false,
          isQuarantined: true,
          quarantineReason: "Broken seal",
          rackLocation: "QUAR",
          unitMrp: "2.00",
          landedUnitCost: "1.00",
        },
        {
          id: "b-smp",
          batchNumber: "SMP-01",
          expiryDate: new Date("2027-08-01T00:00:00.000Z"),
          availableUnits: 30,
          isActive: true,
          isSample: true,
          rackLocation: "SAMPLES",
          unitMrp: "0.00",
          landedUnitCost: "0.00",
        },
      ],
    },
  ];

  it("classifies days remaining accurately into EXPIRED / 0-30 / 31-60 / 61-90 / SAFE", () => {
    expect(classifyExpiryBucket(-1)).toBe("EXPIRED");
    expect(classifyExpiryBucket(0)).toBe("EXPIRED");
    expect(classifyExpiryBucket(1)).toBe("D0_30");
    expect(classifyExpiryBucket(30)).toBe("D0_30");
    expect(classifyExpiryBucket(31)).toBe("D31_60");
    expect(classifyExpiryBucket(60)).toBe("D31_60");
    expect(classifyExpiryBucket(61)).toBe("D61_90");
    expect(classifyExpiryBucket(90)).toBe("D61_90");
    expect(classifyExpiryBucket(91)).toBe("SAFE");
  });

  it("computes exact-paisa valuation & 4 radar buckets for OWNER", () => {
    const report = calculateStockValuationAndRadar(sampleMedicines, {
      today,
      includePurchaseCost: true,
    });

    // Sellable = 20 + 10 + 10 = 40 units; MRP = 40 * 2.25 = 90.00; Cost = 40 * 1.50 = 60.00
    expect(report.valuation.sellableUnits).toBe(40);
    expect(report.valuation.sellableMrpValue).toBe("90.00");
    expect(report.valuation.sellablePurchaseCostValue).toBe("60.00");
    expect(report.valuation.potentialGrossMarginValue).toBe("30.00");

    // Quarantined/expired = 10 + 5 = 15 units; MRP = 20+10 = 30.00; Cost = 12+5 = 17.00
    expect(report.valuation.quarantinedUnits).toBe(15);
    expect(report.valuation.quarantinedMrpValue).toBe("30.00");
    expect(report.valuation.quarantinedPurchaseCostValue).toBe("17.00");
    expect(report.valuation.sampleUnits).toBe(30);

    const bucketMap = new Map(report.expiryRadar.buckets.map((b) => [b.bucket, b]));
    expect(bucketMap.get("EXPIRED")?.batchCount).toBe(1);
    expect(bucketMap.get("D0_30")?.totalUnits).toBe(20);
    expect(bucketMap.get("D31_60")?.totalUnits).toBe(10);
    expect(bucketMap.get("D61_90")?.totalUnits).toBe(10);
  });

  it("strictly omits purchase cost and margin fields for non-OWNER roles", () => {
    const report = calculateStockValuationAndRadar(sampleMedicines, {
      today,
      includePurchaseCost: false,
    });

    expect(report.valuation.sellableMrpValue).toBe("90.00");
    expect("sellablePurchaseCostValue" in report.valuation).toBe(false);
    expect("potentialGrossMarginValue" in report.valuation).toBe(false);
    expect("quarantinedPurchaseCostValue" in report.valuation).toBe(false);
    for (const bucket of report.expiryRadar.buckets) {
      expect("purchaseCostValue" in bucket).toBe(false);
    }
    for (const batch of report.expiryRadar.batches) {
      expect("purchaseCostValue" in batch).toBe(false);
    }
  });
});
