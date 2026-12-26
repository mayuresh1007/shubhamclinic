import { describe, expect, it } from "vitest";
import { calculatePosPaymentSplit } from "../pos-payment";
import { addParkedBill, removeParkedBill } from "../parked-bills";
import { evaluateRxHandoffOutcome } from "../rx-dispense";
import { rankSubstitutes } from "../substitutes";

describe("Sprint 4 POS domain helpers", () => {
  it("reconciles exact-paisa CASH, UPI, CARD, CREDIT, and SPLIT payments", () => {
    expect(calculatePosPaymentSplit({ grandTotalPaise: 15000n, paymentMode: "UPI" })).toEqual({
      cashPaise: 0n,
      upiPaise: 15000n,
      cardPaise: 0n,
      creditPaise: 0n,
      paidPaise: 15000n,
      paymentStatus: "PAID",
    });

    expect(
      calculatePosPaymentSplit({
        grandTotalPaise: 20000n,
        paymentMode: "SPLIT",
        cashPaise: 5000n,
        upiPaise: 10000n,
        cardPaise: 0n,
        creditPaise: 5000n,
      }),
    ).toEqual({
      cashPaise: 5000n,
      upiPaise: 10000n,
      cardPaise: 0n,
      creditPaise: 5000n,
      paidPaise: 15000n,
      paymentStatus: "PARTIAL",
    });

    expect(() =>
      calculatePosPaymentSplit({
        grandTotalPaise: 20000n,
        paymentMode: "SPLIT",
        cashPaise: 5000n,
        upiPaise: 5000n,
      }),
    ).toThrow(/must equal/);
  });

  it("ranks same-salt in-stock substitutes by lowest MRP and masks margin for non-OWNER", () => {
    const today = new Date("2026-12-26T05:00:00.000Z");
    const candidates = [
      {
        id: "src",
        skuCode: "MED-001",
        barcode: null,
        brandName: "Dolo 650",
        genericName: "Paracetamol",
        manufacturer: "Micro Labs",
        composition: "Paracetamol IP 650 mg",
        hsnCode: "30049069",
        gstRate: 5,
        scheduleType: "OTC" as const,
        dosageForm: "TABLET",
        packLabel: "Strip of 15",
        unitsPerStrip: 15,
        normalizedSaltKey: "paracetamol-650mg",
        batches: [
          {
            id: "b1",
            batchNumber: "B1",
            expiryDate: new Date("2028-01-01T00:00:00.000Z"),
            availableUnits: 50,
            isActive: true,
            isSample: false,
            mrpPerStrip: "33.75",
            unitMrp: "2.25",
            landedUnitCost: "1.45",
            rackLocation: "A-01",
          },
        ],
      },
      {
        id: "sub-cheap",
        skuCode: "MED-051",
        barcode: null,
        brandName: "Calpol 650",
        genericName: "Paracetamol",
        manufacturer: "GSK",
        composition: "Paracetamol IP 650 mg",
        hsnCode: "30049069",
        gstRate: 5,
        scheduleType: "OTC" as const,
        dosageForm: "TABLET",
        packLabel: "Strip of 15",
        unitsPerStrip: 15,
        normalizedSaltKey: "paracetamol-650mg",
        batches: [
          {
            id: "b2",
            batchNumber: "B2",
            expiryDate: new Date("2028-05-01T00:00:00.000Z"),
            availableUnits: 30,
            isActive: true,
            isSample: false,
            mrpPerStrip: "30.00",
            unitMrp: "2.00",
            landedUnitCost: "1.40",
            rackLocation: "A-02",
          },
        ],
      },
      {
        id: "sub-quar",
        skuCode: "MED-052",
        barcode: null,
        brandName: "Pacimol 650",
        genericName: "Paracetamol",
        manufacturer: "Ipca",
        composition: "Paracetamol IP 650 mg",
        hsnCode: "30049069",
        gstRate: 5,
        scheduleType: "OTC" as const,
        dosageForm: "TABLET",
        packLabel: "Strip of 15",
        unitsPerStrip: 15,
        normalizedSaltKey: "paracetamol-650mg",
        batches: [
          {
            id: "b3",
            batchNumber: "B3",
            expiryDate: new Date("2028-05-01T00:00:00.000Z"),
            availableUnits: 30,
            isActive: true,
            isSample: false,
            isQuarantined: true,
            mrpPerStrip: "15.00",
            unitMrp: "1.00",
            landedUnitCost: "0.70",
            rackLocation: "Q-01",
          },
        ],
      },
    ];

    const ownerSubs = rankSubstitutes("src", candidates, { includeMargin: true, today });
    expect(ownerSubs).toHaveLength(1);
    expect(ownerSubs[0]?.brandName).toBe("Calpol 650");
    expect(ownerSubs[0]?.marginPct).toBe(30); // (2.00 - 1.40) / 2.00

    const staffSubs = rankSubstitutes("src", candidates, { includeMargin: false, today });
    expect("marginPct" in staffSubs[0]!).toBe(false);
  });

  it("tracks PARTIAL vs DISPENSED prescription handoff across visits", () => {
    const rxItems = [
      { medicineId: "m1", skuCode: "MED-001", medicineName: "Dolo 650", qtyUnits: 10 },
      { medicineId: "m2", skuCode: "MED-021", medicineName: "Augmentin 625", qtyUnits: 6 },
    ];

    const first = evaluateRxHandoffOutcome(rxItems, null, [
      { medicineId: "m1", medicineName: "Dolo 650", qtyUnits: 10 },
    ]);
    expect(first.nextStatus).toBe("PARTIAL");
    expect(first.remainingLines).toEqual([
      { key: "m2", medicineName: "Augmentin 625", remainingQty: 6 },
    ]);

    const second = evaluateRxHandoffOutcome(rxItems, first.nextDispensedMap, [
      { medicineId: "m2", medicineName: "Augmentin 625", qtyUnits: 6 },
    ]);
    expect(second.nextStatus).toBe("DISPENSED");
    expect(second.remainingLines).toEqual([]);
  });

  it("parks and restores bills cleanly via F6 queue helpers", () => {
    const base = {
      id: "park-1",
      label: "Aarav (2 items)",
      parkedAt: "2026-12-26T05:00:00.000Z",
      cart: [{ id: "line1" }],
      linkedRxId: null,
      linkedConsultationId: null,
      linkedPatientId: null,
      customerName: "Aarav",
      customerPhone: "",
      customerAge: "",
      customerAddress: "",
      doctorName: "",
      doctorQualification: "",
      doctorRegNo: "",
    };
    const queued = addParkedBill([], base);
    expect(queued).toHaveLength(1);
    const { removed, remaining } = removeParkedBill(queued, "park-1");
    expect(removed?.customerName).toBe("Aarav");
    expect(remaining).toHaveLength(0);
  });
});
