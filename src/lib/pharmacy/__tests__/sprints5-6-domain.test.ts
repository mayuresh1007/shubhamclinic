import { describe, expect, it } from "vitest";
import { buildCsvDocument, escapeCsvCell } from "../csv-export";
import { computeDailyClosingSummary } from "../daily-closing";
import { buildHsnSummary } from "../hsn-summary";
import { buildSalesReturnCalculation } from "../sales-return";
import {
  ScheduleXValidationError,
  validateScheduleXForCheckout,
} from "../schedule-x";
import {
  buildStorageKey,
  sanitizeOriginalFilename,
} from "@/lib/storage/document-storage";

describe("Sprint 5 & 6 compliance, print, returns & closing helpers", () => {
  it("enforces mandatory Schedule X capture including ID proof last-4 & duplicate Rx flag", () => {
    const cart = [
      {
        medicineName: "Inspiral 10",
        batchNumber: "BX-01",
        scheduleType: "X" as const,
        qtyUnits: 10,
      },
    ];

    expect(() => validateScheduleXForCheckout(cart, [])).toThrow(ScheduleXValidationError);

    expect(() =>
      validateScheduleXForCheckout(cart, [
        {
          patientName: "Rohan Joshi",
          patientAge: 28,
          patientAddress: "Flat 5, Dadar West, Mumbai",
          patientIdProofType: "AADHAAR",
          patientIdProofLast4: "12345678", // full Aadhaar rejected!
          doctorName: "Dr. Rao",
          doctorQualification: "MD Psychiatry",
          doctorRegNo: "MMC-9911",
          medicineName: "Inspiral 10",
          batchNumber: "BX-01",
          dispensedQtyUnits: 10,
          duplicateRxRetained: true,
        },
      ]),
    ).toThrow(ScheduleXValidationError);

    const valid = validateScheduleXForCheckout(cart, [
      {
        patientName: "Rohan Joshi",
        patientAge: 28,
        patientAddress: "Flat 5, Dadar West, Mumbai",
        patientIdProofType: "AADHAAR",
        patientIdProofLast4: "4321",
        doctorName: "Dr. Rao",
        doctorQualification: "MD Psychiatry",
        doctorRegNo: "MMC-9911",
        medicineName: "Inspiral 10",
        batchNumber: "BX-01",
        dispensedQtyUnits: 10,
        duplicateRxRetained: true,
      },
    ]);
    expect(valid).toHaveLength(1);
    expect(valid[0]?.patientIdProofLast4).toBe("4321");
  });

  it("groups HSN summary rows in exact BigInt paise", () => {
    const summary = buildHsnSummary([
      {
        hsnCode: "30049069",
        gstRate: 5,
        taxableValue: "100.00",
        cgstAmount: "2.50",
        sgstAmount: "2.50",
        igstAmount: "0.00",
        lineTotal: "105.00",
      },
      {
        hsnCode: "30049069",
        gstRate: 5,
        taxableValue: "50.00",
        cgstAmount: "1.25",
        sgstAmount: "1.25",
        igstAmount: "0.00",
        lineTotal: "52.50",
      },
    ]);

    expect(summary).toHaveLength(1);
    expect(summary[0]).toMatchObject({
      hsnCode: "30049069",
      taxableValue: "150.00",
      cgstAmount: "3.75",
      sgstAmount: "3.75",
      totalTax: "7.50",
      lineTotal: "157.50",
    });
  });

  it("computes pro-rata bill-linked sales returns and blocks over-returning", () => {
    const original = {
      originalItemId: "item-1",
      medicineId: "m1",
      batchId: "b1",
      medicineName: "Dolo 650",
      hsnCode: "30049069",
      batchNumber: "B1",
      expiryDate: new Date("2028-01-01T00:00:00.000Z"),
      unitsPerStrip: 15,
      mrpPerStripPaise: 3000n,
      unitMrpPaise: 200n,
      unitBilledPricePaise: 200n,
      landedUnitCostPaise: 120n,
      soldQtyUnits: 10,
      alreadyReturnedQtyUnits: 4,
      gstRatePercent: 5 as const,
      originalLineGrossPaise: 2000n,
    };

    expect(() =>
      buildSalesReturnCalculation({
        isInterState: false,
        items: [{ original, returnQtyUnits: 7 }],
      }),
    ).toThrow(/only 6u remain returnable/);

    const calc = buildSalesReturnCalculation({
      isInterState: false,
      items: [{ original, returnQtyUnits: 3 }],
    });
    expect(calc.lines[0]?.billedLineGrossPaise).toBe(600n);
    expect(calc.lines[0]?.isLoose).toBe(true);
    expect(calc.totals.taxablePaise + calc.totals.cgstPaise + calc.totals.sgstPaise).toBe(600n);
  });

  it("computes daily closing net of returns and masks profit/COGS for non-OWNER", () => {
    const invoices = [
      {
        invoiceType: "SALE" as const,
        grandTotal: "200.00",
        cashAmount: "120.00",
        upiAmount: "80.00",
        cardAmount: "0.00",
        creditAmount: "0.00",
        items: [{ qtyUnits: 10, snapshotLandedUnitCost: "10.00" }],
      },
      {
        invoiceType: "RETURN" as const,
        grandTotal: "40.00",
        cashAmount: "40.00",
        upiAmount: "0.00",
        cardAmount: "0.00",
        creditAmount: "0.00",
        items: [{ qtyUnits: 2, snapshotLandedUnitCost: "10.00" }],
      },
    ];

    const ownerClose = computeDailyClosingSummary({
      invoices,
      expensesPaise: 2000n, // ₹20 tea/petty cash
      actualCashPaise: 7500n, // ₹75 counted vs ₹80 expected -> -5.00
      includeProfit: true,
    });
    expect(ownerClose.expectedCash).toBe("80.00");
    expect(ownerClose.expectedUpi).toBe("80.00");
    expect(ownerClose.cashVariance).toBe("-5.00");
    expect(ownerClose.cogsTotal).toBe("80.00");
    expect(ownerClose.grossProfit).toBe("80.00");
    expect(ownerClose.netProfit).toBe("60.00");

    const staffClose = computeDailyClosingSummary({
      invoices,
      includeProfit: false,
    });
    expect("cogsTotal" in staffClose).toBe(false);
    expect("netProfit" in staffClose).toBe(false);
  });

  it("prevents CSV formula injection and sanitizes upload filenames/keys", () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(buildCsvDocument(["Name"], [["Aarav, Jr"]])).toContain('"Aarav, Jr"');
    expect(sanitizeOriginalFilename("../../evil/rx.png")).toBe("rx.png");
    const key = buildStorageKey("tenant_1", "RX_H1", "image/jpeg");
    expect(key.startsWith("tenant_1/rx_h1/")).toBe(true);
    expect(key.endsWith(".jpg")).toBe(true);
  });

  it("falls back to paymentMode for legacy pre-split invoices with zeroed split columns", () => {
    const legacy = computeDailyClosingSummary({
      invoices: [
        {
          invoiceType: "SALE",
          paymentMode: "CASH",
          grandTotal: "612.00",
          cashAmount: "0.00",
          upiAmount: "0.00",
          cardAmount: "0.00",
          creditAmount: "0.00",
          items: [{ qtyUnits: 1, snapshotLandedUnitCost: "500.00" }],
        },
        {
          invoiceType: "SALE",
          paymentMode: "UPI",
          grandTotal: "308.00",
          cashAmount: "0.00",
          upiAmount: "0.00",
          cardAmount: "0.00",
          creditAmount: "0.00",
          items: [{ qtyUnits: 1, snapshotLandedUnitCost: "200.00" }],
        },
      ],
      includeProfit: true,
    });
    expect(legacy.expectedCash).toBe("612.00");
    expect(legacy.expectedUpi).toBe("308.00");
    expect(legacy.salesTotal).toBe("920.00");
    expect(legacy.grossProfit).toBe("220.00");
  });
});
