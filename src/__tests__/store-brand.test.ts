import { describe, expect, it } from "vitest";
import { GLOBAL_MEDICINE_CATALOG_SEED } from "../../prisma/seed-data/global-catalog";
import {
  DEFAULT_STORE_FULL_NAME,
  resolveStoreBrand,
} from "@/lib/domain/store-brand";
import { tenantSettingsUpdateSchema } from "@/lib/validation/admin";

describe("single-store dynamic branding & global catalog", () => {
  it("resolves all brand surfaces from one tenant name or default constant", () => {
    const defaultBrand = resolveStoreBrand();
    expect(defaultBrand.fullName).toBe(DEFAULT_STORE_FULL_NAME);
    expect(defaultBrand.clinicName).toBe("Bramhanath Care Clinic");
    expect(defaultBrand.medicalStoreName).toBe("Bramhanath Medical");

    const alreadyMedicals = resolveStoreBrand("Bramhanath Care Medicals");
    expect(alreadyMedicals.medicalStoreName).toBe("Bramhanath Care Medicals");

    const customBrand = resolveStoreBrand("Shivalay Health Clinic & Medicals");
    expect(customBrand.clinicName).toBe("Shivalay Health Clinic");
    expect(customBrand.medicalStoreName).toBe("Shivalay Health Medical");
    expect(customBrand.appTitle).toContain("Shivalay Health");
  });

  it("pre-loads 100 Indian catalog medicines including Schedule X and chronic items", () => {
    expect(GLOBAL_MEDICINE_CATALOG_SEED.length).toBeGreaterThanOrEqual(100);
    const codes = new Set(GLOBAL_MEDICINE_CATALOG_SEED.map((m) => m.catalogCode));
    expect(codes.size).toBe(GLOBAL_MEDICINE_CATALOG_SEED.length);
    expect(GLOBAL_MEDICINE_CATALOG_SEED.some((m) => m.scheduleType === "X")).toBe(true);
    expect(GLOBAL_MEDICINE_CATALOG_SEED.some((m) => m.isChronic)).toBe(true);
    for (const med of GLOBAL_MEDICINE_CATALOG_SEED) {
      expect(med.normalizedSaltKey.length).toBeGreaterThan(0);
    }
  });

  it("validates GSTIN state-code match and UPI VPA on store settings", () => {
    const ok = tenantSettingsUpdateSchema.safeParse({
      name: "Bramhanath Care Clinic & Medicals",
      legalName: "Bramhanath Healthcare Pvt Ltd",
      gstin: "27aabca1234f1z5",
      drugLicense20: "MH-20-1234",
      drugLicense20B: "MH-20B-1234",
      drugLicense21: "MH-21-1234",
      drugLicense21B: "MH-21B-1234",
      address: "Shop 4, Dadar West",
      city: "Mumbai",
      pincode: "400028",
      phone: "9820012345",
      invoicePrefix: "inv",
      opdPrefix: "opd",
      upiVpa: "bramhanath@upi",
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.stateCode).toBe("27");
      expect(ok.data.invoicePrefix).toBe("INV");
    }

    const mismatch = tenantSettingsUpdateSchema.safeParse({
      name: "Store",
      legalName: "Store Pvt Ltd",
      gstin: "27AABCA1234F1Z5",
      stateCode: "24",
      drugLicense20: "MH-20-1234",
      drugLicense20B: "MH-20B-1234",
      drugLicense21: "MH-21-1234",
      drugLicense21B: "MH-21B-1234",
      address: "Shop 4, Dadar West",
      city: "Mumbai",
      pincode: "400028",
      phone: "9820012345",
      invoicePrefix: "INV",
      opdPrefix: "OPD",
    });
    expect(mismatch.success).toBe(false);
  });
});
