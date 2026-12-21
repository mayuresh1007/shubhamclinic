import { describe, expect, it } from "vitest";
import { SEED_MEDICINES } from "../../prisma/seed-data/medicines";
import { rupeesToPaise } from "@/lib/domain/billing-math";

describe("50 realistic Indian medicines seed dataset", () => {
  it("contains exactly 50 unique medicines with valid SKU and barcode", () => {
    expect(SEED_MEDICINES).toHaveLength(50);
    const skus = new Set(SEED_MEDICINES.map((m) => m.skuCode));
    const barcodes = new Set(SEED_MEDICINES.map((m) => m.barcode));
    expect(skus.size).toBe(50);
    expect(barcodes.size).toBe(50);
  });

  it("covers OTC, Schedule H, and Schedule H1", () => {
    const counts = { OTC: 0, H: 0, H1: 0, X: 0 };
    for (const m of SEED_MEDICINES) {
      counts[m.scheduleType] += 1;
    }
    expect(counts.OTC).toBeGreaterThanOrEqual(10);
    expect(counts.H).toBeGreaterThanOrEqual(15);
    expect(counts.H1).toBeGreaterThanOrEqual(8);
  });

  it("covers 0%, 5%, and 18% GST rates (and valid HSN codes)", () => {
    const gstRates = new Set(SEED_MEDICINES.map((m) => m.gstRate));
    expect(gstRates.has(0)).toBe(true);
    expect(gstRates.has(5)).toBe(true);
    expect(gstRates.has(18)).toBe(true);

    for (const m of SEED_MEDICINES) {
      expect([0, 5, 12, 18]).toContain(m.gstRate);
      expect(/^\d{6,8}$/.test(m.hsnCode)).toBe(true);
    }
  });

  it("uses positive integer strip-to-tablet conversions and exact decimal prices", () => {
    const packSizes = new Set(SEED_MEDICINES.map((m) => m.unitsPerStrip));
    expect(packSizes.has(1)).toBe(true);
    expect(packSizes.has(10)).toBe(true);
    expect(packSizes.has(15)).toBe(true);

    for (const m of SEED_MEDICINES) {
      expect(Number.isInteger(m.unitsPerStrip) && m.unitsPerStrip > 0).toBe(true);
      expect(Number.isInteger(m.initialStrips) && m.initialStrips > 0).toBe(true);
      const mrp = rupeesToPaise(m.mrpPerStrip);
      const purchase = rupeesToPaise(m.purchaseRatePerStrip);
      expect(mrp).toBeGreaterThan(purchase);
      expect(purchase).toBeGreaterThan(0n);
    }
  });
});
