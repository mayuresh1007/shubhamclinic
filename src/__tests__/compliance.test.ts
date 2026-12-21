import { describe, expect, it } from "vitest";
import { dpdpConsentSchema, pharmacyCheckoutSchema } from "@/lib/validation/compliance";

describe("compliance Zod validation", () => {
  it("blocks Schedule H1 checkout when register details are missing", () => {
    const result = pharmacyCheckoutSchema.safeParse({
      items: [
        {
          medicineId: "m1",
          batchId: "b1",
          medicineName: "Taxim-O 200",
          batchNumber: "B26-041A",
          scheduleType: "H1",
          qtyUnits: 10,
        },
      ],
      paymentMode: "UPI",
    });

    expect(result.success).toBe(false);
  });

  it("allows Schedule H1 checkout when complete legal register snapshot is captured", () => {
    const result = pharmacyCheckoutSchema.safeParse({
      items: [
        {
          medicineId: "m1",
          batchId: "b1",
          medicineName: "Taxim-O 200",
          batchNumber: "B26-041A",
          scheduleType: "H1",
          qtyUnits: 10,
        },
      ],
      paymentMode: "UPI",
      scheduleH1Entries: [
        {
          patientName: "Aarav Mehta",
          patientAge: 34,
          patientAddress: "Shivaji Park, Mumbai 400028",
          doctorName: "Dr. Ananya Deshmukh",
          doctorQualification: "MBBS, MD",
          doctorRegNo: "MMC-2016-045812",
          medicineName: "Taxim-O 200",
          batchNumber: "B26-041A",
          dispensedQtyUnits: 10,
        },
      ],
    });

    expect(result.success).toBe(true);
  });

  it("requires DPDP consent timestamp on patient registration", () => {
    const valid = dpdpConsentSchema.safeParse({
      fullName: "Meera Iyer",
      age: 29,
      gender: "FEMALE",
      phone: "9820111333",
      address: "Dadar West, Mumbai 400028",
      consentGivenAt: "2026-12-21T07:00:00.000Z",
    });
    expect(valid.success).toBe(true);

    const missingConsent = dpdpConsentSchema.safeParse({
      fullName: "Meera Iyer",
      age: 29,
      gender: "FEMALE",
      phone: "9820111333",
      address: "Dadar West, Mumbai 400028",
    });
    expect(missingConsent.success).toBe(false);
  });
});
