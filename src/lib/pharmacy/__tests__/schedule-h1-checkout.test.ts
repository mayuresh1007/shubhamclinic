import { describe, expect, it } from "vitest";
import { ScheduleH1ValidationError, validateScheduleH1ForCheckout } from "../pos-domain";

describe("Mandatory Schedule H1 checkout validation", () => {
  const h1Item = {
    medicineId: "med-alprax",
    batchId: "batch-alprax",
    medicineName: "Alprax 0.25",
    batchNumber: "B26-ALP01",
    scheduleType: "H1" as const,
    qtyUnits: 10,
  };

  const otcItem = {
    medicineId: "med-dolo",
    batchId: "batch-dolo",
    medicineName: "Dolo 650",
    batchNumber: "B26-001A",
    scheduleType: "OTC" as const,
    qtyUnits: 15,
  };

  it("allows checkout for OTC / Schedule H carts without Schedule H1 register entries", () => {
    const entries = validateScheduleH1ForCheckout([otcItem], []);
    expect(entries).toHaveLength(0);
  });

  it("blocks checkout if a Schedule H1 medicine has no register entry", () => {
    expect(() => validateScheduleH1ForCheckout([h1Item], undefined)).toThrow(
      ScheduleH1ValidationError,
    );
  });

  it("blocks checkout if doctor qualification or registration number is missing", () => {
    expect(() =>
      validateScheduleH1ForCheckout(
        [h1Item],
        [
          {
            patientName: "Aarav Mehta",
            patientAge: 34,
            patientAddress: "Flat 402, Shivaji Park, Mumbai",
            doctorName: "Dr. Priya Kulkarni",
            doctorQualification: "",
            doctorRegNo: "M",
            medicineName: "Alprax 0.25",
            batchNumber: "B26-ALP01",
            dispensedQtyUnits: 10,
          },
        ],
      ),
    ).toThrow(ScheduleH1ValidationError);
  });

  it("passes when full patient, doctor, medicine, batch, and quantity details match the Schedule H1 item", () => {
    const validated = validateScheduleH1ForCheckout(
      [otcItem, h1Item],
      [
        {
          patientName: "Aarav Mehta",
          patientAge: 34,
          patientAddress: "Flat 402, Sea Breeze CHS, Mumbai 400028",
          doctorName: "Dr. Priya Kulkarni",
          doctorQualification: "MBBS, MD (General Medicine)",
          doctorRegNo: "MMC-2016-041298",
          medicineName: "Alprax 0.25",
          batchNumber: "B26-ALP01",
          dispensedQtyUnits: 10,
          prescriptionImageUrl: "",
        },
      ],
    );

    expect(validated).toHaveLength(1);
    expect(validated[0]?.doctorRegNo).toBe("MMC-2016-041298");
  });
});
