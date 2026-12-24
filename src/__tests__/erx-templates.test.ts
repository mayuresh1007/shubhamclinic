import { describe, expect, it } from "vitest";
import {
  DIAGNOSIS_TEMPLATES,
  buildAllLanguageInstructions,
  estimateDefaultQtyUnits,
  formatDosageInstruction,
  getDosePresetConfig,
} from "@/lib/domain/erx-templates";
import { patientRegistrationSchema, savePrescriptionSchema } from "@/lib/validation/clinic";

describe("Smart e-Rx templates, multilingual dosage & DPDP registration validation", () => {
  it("formats dosage instructions in English, Marathi, and Hindi", () => {
    const all = buildAllLanguageInstructions("1-0-1", "AFTER_FOOD", 5);
    expect(all.EN).toContain("1-0-1");
    expect(all.EN).toContain("after food");
    expect(all.MR).toContain("सकाळी १ व रात्री १ गोळी");
    expect(all.MR).toContain("जेवणानंतर");
    expect(all.HI).toContain("सुबह 1 व रात को 1 गोली");
    expect(all.HI).toContain("खाने के बाद");
    expect(formatDosageInstruction("SOS", "AFTER_FOOD", 1, "EN")).toContain("1 day");
  });

  it("provides pre-built clinical diagnosis templates with integer base-unit quantities", () => {
    expect(DIAGNOSIS_TEMPLATES.length).toBeGreaterThanOrEqual(4);
    for (const tpl of DIAGNOSIS_TEMPLATES) {
      expect(tpl.diagnosis.length).toBeGreaterThan(5);
      expect(tpl.items.length).toBeGreaterThanOrEqual(2);
      for (const item of tpl.items) {
        expect(Number.isInteger(item.qtyUnits) && item.qtyUnits > 0).toBe(true);
      }
    }
  });

  it("requires DPDP consent and valid Indian mobile on patient registration", () => {
    const bad = patientRegistrationSchema.safeParse({
      fullName: "Test Patient",
      age: 30,
      gender: "MALE",
      phone: "12345",
      address: "Mumbai 400028",
      dpdpConsentAccepted: false,
    });
    expect(bad.success).toBe(false);

    const good = patientRegistrationSchema.safeParse({
      fullName: "Rohan Deshpande",
      age: 38,
      gender: "MALE",
      phone: "9820111999",
      address: "Shivaji Park, Mumbai 400028",
      relationLabel: "Self",
      allergies: ["Penicillin"],
      chronicConditions: ["Hypertension"],
      dpdpConsentAccepted: true,
    });
    expect(good.success).toBe(true);
  });

  it("formats syrup, eye drops, and topical dosage instructions across EN/MR/HI and pack counts", () => {
    const syrup = buildAllLanguageInstructions("1-1-1", "AFTER_FOOD", 5, {
      dosageForm: "SYRUP",
      doseAmount: "5 ml",
    });
    expect(syrup.EN).toBe("5 ml Morning, Afternoon & Night (1-1-1) after food for 5 days");
    expect(syrup.MR).toContain("5 ml");
    expect(syrup.MR).not.toContain("गोळी");
    expect(syrup.HI).toContain("5 ml");
    expect(syrup.HI).not.toContain("गोली");
    expect(estimateDefaultQtyUnits("1-1-1", 5, "SYRUP")).toBe(1);

    const drops = buildAllLanguageInstructions("1-1-1-1", "BOTH_EYES", 7, {
      dosageForm: "DROPS",
      doseAmount: "2 drops",
    });
    expect(drops.EN).toBe("2 drops 4 times daily (6-hourly) in both eyes for 7 days");
    expect(drops.MR).toContain("२ थेंब");
    expect(drops.MR).toContain("दोन्ही डोळ्यांत");
    expect(drops.HI).toContain("2 बूंदें");
    expect(drops.HI).toContain("दोनों आँखों में");
    expect(estimateDefaultQtyUnits("1-1-1-1", 7, "DROPS")).toBe(1);

    expect(getDosePresetConfig("TABLET").isPackCountForm).toBe(false);
    expect(estimateDefaultQtyUnits("1-0-1", 5, "TABLET")).toBe(10);

    const parsedDrop = savePrescriptionSchema.safeParse({
      consultationId: "con_drop",
      diagnosis: "Acute Conjunctivitis",
      instructionLanguage: "EN",
      items: [
        {
          medicineName: "Moxifloxacin Eye Drops",
          dosageForm: "DROPS",
          doseAmount: "2 drops",
          pattern: "1-1-1-1",
          mealTiming: "BOTH_EYES",
          durationDays: 7,
          qtyUnits: 1,
          instructionEn: drops.EN,
          instructionMr: drops.MR,
          instructionHi: drops.HI,
        },
      ],
    });
    expect(parsedDrop.success).toBe(true);
  });

  it("validates e-Rx payload with vitals and multilingual instructions", () => {
    const inst = buildAllLanguageInstructions("1-0-1", "AFTER_FOOD", 5);
    const parsed = savePrescriptionSchema.safeParse({
      consultationId: "con_123",
      vitals: { bpSystolic: 120, bpDiastolic: 80, pulseBpm: 76, tempF: 99.1, spo2: 99 },
      diagnosis: "Acute Bacterial Pharyngitis",
      instructionLanguage: "MR",
      items: [
        {
          medicineName: "Taxim-O 200",
          pattern: "1-0-1",
          mealTiming: "AFTER_FOOD",
          durationDays: 5,
          qtyUnits: 10,
          instructionEn: inst.EN,
          instructionMr: inst.MR,
          instructionHi: inst.HI,
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });
});
