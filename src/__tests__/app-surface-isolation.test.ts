import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { signSessionToken } from "@/lib/auth/session";
import {
  defaultRouteForRole,
  isPathAllowedOnSurface,
  isRoleAllowedOnSurface,
  isSafeInternalRedirect,
  resolveAppSurfaceFromHost,
} from "@/lib/domain/app-surface";
import { parseRxItemsJson } from "@/lib/validation/rx-handoff";
import { middleware } from "@/middleware";

const TEST_SECRET = "unit-test-hmac-secret-with-more-than-32-chars!!";

describe("Option A host-based app surface isolation", () => {
  const originalClinicHosts = process.env.CLINIC_HOSTS;
  const originalPharmacyHosts = process.env.PHARMACY_HOSTS;

  beforeEach(() => {
    process.env.SESSION_SECRET = TEST_SECRET;
    delete process.env.CLINIC_HOSTS;
    delete process.env.PHARMACY_HOSTS;
  });

  afterEach(() => {
    if (originalClinicHosts === undefined) delete process.env.CLINIC_HOSTS;
    else process.env.CLINIC_HOSTS = originalClinicHosts;

    if (originalPharmacyHosts === undefined) delete process.env.PHARMACY_HOSTS;
    else process.env.PHARMACY_HOSTS = originalPharmacyHosts;
  });

  it("resolves COMBINED by default and matches exact or port-stripped host lists", () => {
    expect(resolveAppSurfaceFromHost("localhost:3000")).toBe("COMBINED");

    const env = {
      clinicHosts: "clinic.shivalay.in, clinic.localhost:3000",
      pharmacyHosts: "medical.shivalay.in, medical.localhost:3000",
    };
    expect(resolveAppSurfaceFromHost("clinic.shivalay.in", env)).toBe("CLINIC");
    expect(resolveAppSurfaceFromHost("CLINIC.SHIVALAY.IN:443", env)).toBe("CLINIC");
    expect(resolveAppSurfaceFromHost("clinic.localhost:3000", env)).toBe("CLINIC");
    expect(resolveAppSurfaceFromHost("medical.shivalay.in", env)).toBe("PHARMACY");
    expect(resolveAppSurfaceFromHost("medical.localhost:3000", env)).toBe("PHARMACY");
    expect(resolveAppSurfaceFromHost("other.shivalay.in", env)).toBe("COMBINED");
  });

  it("enforces role allowlists, default routes, and safe surface-bound redirects", () => {
    expect(isRoleAllowedOnSurface("DOCTOR", "CLINIC")).toBe(true);
    expect(isRoleAllowedOnSurface("RECEPTIONIST", "CLINIC")).toBe(true);
    expect(isRoleAllowedOnSurface("OWNER", "CLINIC")).toBe(true);
    expect(isRoleAllowedOnSurface("PHARMACIST", "CLINIC")).toBe(false);
    expect(isRoleAllowedOnSurface("INVENTORY_MANAGER", "CLINIC")).toBe(false);
    expect(isRoleAllowedOnSurface("ACCOUNTANT", "CLINIC")).toBe(false);

    expect(isRoleAllowedOnSurface("PHARMACIST", "PHARMACY")).toBe(true);
    expect(isRoleAllowedOnSurface("INVENTORY_MANAGER", "PHARMACY")).toBe(true);
    expect(isRoleAllowedOnSurface("ACCOUNTANT", "PHARMACY")).toBe(true);
    expect(isRoleAllowedOnSurface("OWNER", "PHARMACY")).toBe(true);
    expect(isRoleAllowedOnSurface("DOCTOR", "PHARMACY")).toBe(false);
    expect(isRoleAllowedOnSurface("RECEPTIONIST", "PHARMACY")).toBe(false);

    expect(defaultRouteForRole("OWNER", "PHARMACY")).toBe("/pharmacy");
    expect(defaultRouteForRole("OWNER", "CLINIC")).toBe("/clinic");
    expect(defaultRouteForRole("INVENTORY_MANAGER", "PHARMACY")).toBe("/pharmacy/grn");
    expect(defaultRouteForRole("ACCOUNTANT", "PHARMACY")).toBe("/pharmacy/h1-register");

    expect(isPathAllowedOnSurface("/clinic/h1-audit", "CLINIC")).toBe(true);
    expect(isPathAllowedOnSurface("/pharmacy", "CLINIC")).toBe(false);
    expect(isPathAllowedOnSurface("/api/pharmacy/invoices", "CLINIC")).toBe(false);
    expect(isPathAllowedOnSurface("/clinic", "PHARMACY")).toBe(false);
    expect(isPathAllowedOnSurface("/api/patients/search", "PHARMACY")).toBe(false);

    expect(isSafeInternalRedirect("/clinic", "CLINIC")).toBe(true);
    expect(isSafeInternalRedirect("/pharmacy", "CLINIC")).toBe(false);
    expect(isSafeInternalRedirect("//evil.example/clinic", "CLINIC")).toBe(false);
    expect(isSafeInternalRedirect("/clinic", "PHARMACY")).toBe(false);
    expect(isSafeInternalRedirect("/pharmacy/grn", "PHARMACY")).toBe(true);
  });

  it("blocks cross-surface paths and mismatched roles inside Edge middleware", async () => {
    process.env.CLINIC_HOSTS = "clinic.local";
    process.env.PHARMACY_HOSTS = "medical.local";

    const docToken = signSessionToken(
      { userId: "u_doc", tenantId: "t1", role: "DOCTOR", tokenVersion: 0 },
      { secret: TEST_SECRET },
    );
    const pharmToken = signSessionToken(
      { userId: "u_phm", tenantId: "t1", role: "PHARMACIST", tokenVersion: 0 },
      { secret: TEST_SECRET },
    );

    // Clinic host blocks pharmacy API and redirects pharmacy page
    const clinicHitsPharmApi = await middleware(
      new NextRequest("https://clinic.local/api/pharmacy/invoices", {
        headers: { host: "clinic.local", cookie: `cm_session=${docToken}` },
      }),
    );
    expect(clinicHitsPharmApi.status).toBe(403);

    const clinicHitsPharmPage = await middleware(
      new NextRequest("https://clinic.local/pharmacy", {
        headers: { host: "clinic.local", cookie: `cm_session=${docToken}` },
      }),
    );
    expect(clinicHitsPharmPage.status).toBe(307);
    expect(clinicHitsPharmPage.headers.get("location")).toBe("https://clinic.local/clinic");

    // Clinic host blocks Pharmacist cookie even on /clinic
    const pharmOnClinic = await middleware(
      new NextRequest("https://clinic.local/clinic", {
        headers: { host: "clinic.local", cookie: `cm_session=${pharmToken}` },
      }),
    );
    expect(pharmOnClinic.status).toBe(307);
    expect(pharmOnClinic.headers.get("location")).toContain("/login?error=wrong_app");

    // Pharmacy host blocks Doctor cookie on /api/pharmacy/catalog
    const docOnPharmacyApi = await middleware(
      new NextRequest("https://medical.local/api/pharmacy/catalog", {
        headers: { host: "medical.local", cookie: `cm_session=${docToken}` },
      }),
    );
    expect(docOnPharmacyApi.status).toBe(403);

    // Pharmacy host blocks Clinic APIs
    const pharmHitsPatients = await middleware(
      new NextRequest("https://medical.local/api/patients/search?q=98", {
        headers: { host: "medical.local", cookie: `cm_session=${pharmToken}` },
      }),
    );
    expect(pharmHitsPatients.status).toBe(403);

    // Root redirect on dedicated hosts sends unauth visitors straight to /login
    const clinicRoot = await middleware(
      new NextRequest("https://clinic.local/", {
        headers: { host: "clinic.local" },
      }),
    );
    expect(clinicRoot.status).toBe(307);
    expect(clinicRoot.headers.get("location")).toBe("https://clinic.local/login");
  });

  it("validates persisted prescription itemsJson safely via shared Zod contract", () => {
    const result = parseRxItemsJson([
      {
        skuCode: "MED-001",
        medicineName: "Dolo 650",
        qtyUnits: 6,
      },
      {
        medicineName: "", // invalid
        qtyUnits: -2,
      },
      "corrupt-entry",
    ]);

    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.medicineName).toBe("Dolo 650");
    expect(result.invalidCount).toBe(2);
    expect(parseRxItemsJson(null)).toEqual({ items: [], invalidCount: 0 });
  });
});
