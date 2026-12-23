import { describe, expect, it } from "vitest";
import {
  getClinicDisplayName,
  getMedicalStoreDisplayName,
} from "@/lib/domain/tenant-display";

describe("tenant printout display names", () => {
  it("strips Medical/Medicals suffix on clinic receipts & e-Rx headers", () => {
    expect(getClinicDisplayName("Bramhanath Care Clinic & Medicals")).toBe(
      "Bramhanath Care Clinic",
    );
    expect(getClinicDisplayName("Bramhanath Care Clinic and Medical")).toBe(
      "Bramhanath Care Clinic",
    );
    expect(getClinicDisplayName("Shivalay Clinic")).toBe("Shivalay Clinic");
  });

  it("formats medical store name cleanly without Clinic & Medicals together", () => {
    expect(
      getMedicalStoreDisplayName("Bramhanath Care Clinic & Medicals"),
    ).toBe("Bramhanath Medical");
    expect(getMedicalStoreDisplayName("City Clinic & Medicals")).toBe(
      "City Medical",
    );
    expect(getMedicalStoreDisplayName("Bramhanath Medical")).toBe(
      "Bramhanath Medical",
    );
  });
});
