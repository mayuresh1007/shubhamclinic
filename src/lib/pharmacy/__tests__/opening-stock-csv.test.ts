import { describe, expect, it } from "vitest";
import {
  generateOpeningStockCsvTemplate,
  parseOpeningStockCsv,
} from "../opening-stock-csv";

describe("opening stock CSV parser", () => {
  const today = new Date("2026-12-26T05:00:00.000Z"); // 2026-12-26 IST

  it("parses template CSV cleanly with BOM stripping and exact decimals", () => {
    const csv = `\uFEFF${generateOpeningStockCsvTemplate()}`;
    const result = parseOpeningStockCsv(csv, { today });
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({
      skuOrBarcode: "MED-001",
      batchNumber: "OPEN-DOLO-01",
      qtyUnits: 150,
      mrpPerStrip: "33.75",
      purchaseRatePerStrip: "24.00",
      rackLocation: "A-01",
      isSample: false,
    });
  });

  it("rejects float quantities, invalid prices, and expired batches in IST", () => {
    const csv = [
      "skuCode,batchNumber,expiryDate,qtyUnits,mrpPerStrip,purchaseRatePerStrip,rackLocation,isSample",
      "MED-001,BAD-QTY,2028-01-01,10.5,33.75,24.00,A-01,false",
      "MED-002,EXP-TODAY,2026-12-26,20,26.00,18.50,A-01,false",
      "MED-003,BAD-MRP,2028-01-01,20,abc,16.00,A-02,false",
      "MED-004,OK-SMP,2028-01-01,5,168.00,99.00,SAMPLES,yes",
    ].join("\n");

    const result = parseOpeningStockCsv(csv, { today });
    expect(result.errors).toHaveLength(3);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      batchNumber: "OK-SMP",
      isSample: true,
      purchaseRatePerStrip: "0.00",
    });
  });
});
