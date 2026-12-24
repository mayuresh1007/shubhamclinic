import { describe, expect, it } from "vitest";
import { calculateOpdConsultationBilling } from "@/lib/domain/opd-billing";
import {
  createQueueTokenSchema,
  updateQueueStatusSchema,
} from "@/lib/validation/clinic";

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

  it("supports single-doctor direct consult (IN_CONSULTATION + pending CREDIT -> collected fee)", () => {
    const directStart = createQueueTokenSchema.parse({
      patientId: "pat_1",
      doctorId: "doc_1",
      queueType: "WALK_IN",
      queueStatus: "IN_CONSULTATION",
      chiefComplaint: "OPD Consultation",
      consultationFee: "100.00",
      paymentMode: "CREDIT",
    });
    expect(directStart.queueStatus).toBe("IN_CONSULTATION");

    const pending = calculateOpdConsultationBilling({
      consultationFeeRupees: directStart.consultationFee,
      paymentMode: directStart.paymentMode,
    });
    expect(pending.paymentStatus).toBe("PENDING");
    expect(pending.cashPaise).toBe(0n);
    expect(pending.upiPaise).toBe(0n);

    const update = updateQueueStatusSchema.parse({
      chiefComplaint: "Viral fever 2 days",
      consultationFee: "150.00",
      paymentMode: "UPI",
    });
    expect(update.chiefComplaint).toBe("Viral fever 2 days");
    expect(update.consultationFee).toBe("150.00");
    expect(update.paymentMode).toBe("UPI");
  });
});
