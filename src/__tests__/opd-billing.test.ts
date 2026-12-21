import { describe, expect, it } from "vitest";
import { calculateOpdConsultationBilling } from "@/lib/domain/opd-billing";

describe("OPD consultation receipt billing (Entry 74 GST-exempt + Cash/UPI split)", () => {
  it("keeps OPD consultation fee GST-exempt (0 tax) under Entry 74", () => {
    const res = calculateOpdConsultationBilling({
      consultationFeeRupees: "500.00",
      paymentMode: "UPI",
    });

    expect(res.gstExemptEntry74).toBe(true);
    expect(res.totalGstPaise).toBe(0n);
    expect(res.consultationFeePaise).toBe(50000n);
    expect(res.cashPaise).toBe(0n);
    expect(res.upiPaise).toBe(50000n);
    expect(res.paymentStatus).toBe("PAID");
  });

  it("validates exact Cash + UPI split in integer paise", () => {
    const split = calculateOpdConsultationBilling({
      consultationFeeRupees: "550.50",
      paymentMode: "SPLIT",
      cashAmountRupees: "250.25",
      upiAmountRupees: "300.25",
    });

    expect(split.cashPaise).toBe(25025n);
    expect(split.upiPaise).toBe(30025n);
    expect(split.cashPaise + split.upiPaise).toBe(55050n);

    expect(() =>
      calculateOpdConsultationBilling({
        consultationFeeRupees: "500.00",
        paymentMode: "SPLIT",
        cashAmountRupees: "200.00",
        upiAmountRupees: "299.99", // 1 paisa short
      }),
    ).toThrow(/must equal consultation fee/);
  });
});
