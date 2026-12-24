import { describe, expect, it } from "vitest";
import { maskPhone } from "@/lib/auth/api-guard";
import { patientRegistrationSchema } from "@/lib/validation/clinic";

describe("Optional patient mobile number & family linking validation", () => {
  it("allows patients without a mobile number when noPhone is checked", () => {
    for (const phone of ["", null, undefined] as const) {
      const parsed = patientRegistrationSchema.safeParse({
        fullName: "Savita Pawar",
        age: 62,
        gender: "FEMALE",
        noPhone: true,
        phone,
        address: "Near Temple, Pune 411001",
        relationLabel: "Self",
        dpdpConsentAccepted: true,
      });
      expect(parsed.success).toBe(true);
    }
  });

  it("blocks invalid mobile input when noPhone is false or when garbage is entered with noPhone true", () => {
    const missingPhone = patientRegistrationSchema.safeParse({
      fullName: "Ramesh Patil",
      age: 45,
      gender: "MALE",
      noPhone: false,
      phone: "",
      address: "Station Road, Pune 411001",
      dpdpConsentAccepted: true,
    });
    expect(missingPhone.success).toBe(false);

    const garbageWithNoPhone = patientRegistrationSchema.safeParse({
      fullName: "Ramesh Patil",
      age: 45,
      gender: "MALE",
      noPhone: true,
      phone: "abc12",
      address: "Station Road, Pune 411001",
      dpdpConsentAccepted: true,
    });
    expect(garbageWithNoPhone.success).toBe(false);
  });

  it("accepts familyOfPatientId for phone-less or shared-mobile family linking", () => {
    const linked = patientRegistrationSchema.safeParse({
      fullName: "Asha Pawar",
      age: 34,
      gender: "FEMALE",
      noPhone: true,
      phone: null,
      address: "Near Temple, Pune 411001",
      relationLabel: "Daughter",
      familyOfPatientId: "pat_anchor_123",
      dpdpConsentAccepted: true,
    });
    expect(linked.success).toBe(true);
  });

  it("masks patient phone numbers safely when phone is null, undefined, or empty", () => {
    expect(maskPhone("9820111222")).toBe("******1222");
    expect(maskPhone(null)).toBe("NONE");
    expect(maskPhone(undefined)).toBe("NONE");
    expect(maskPhone("")).toBe("NONE");
    expect(maskPhone("1234")).toBe("****");
  });
});
