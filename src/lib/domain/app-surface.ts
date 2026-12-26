import type { UserRole } from "@prisma/client";
import { resolveStoreBrand } from "./store-brand";

export type AppSurface = "CLINIC" | "PHARMACY" | "COMBINED";

const CLINIC_ROLES: readonly UserRole[] = ["OWNER", "DOCTOR", "RECEPTIONIST"];
const PHARMACY_ROLES: readonly UserRole[] = [
  "OWNER",
  "PHARMACIST",
  "INVENTORY_MANAGER",
  "ACCOUNTANT",
];

function parseHostList(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean),
  );
}

function normalizeHost(rawHost: string | null | undefined): string {
  if (!rawHost) return "";
  return rawHost.split(",")[0]?.trim().toLowerCase() ?? "";
}

/**
 * Resolves which logical app surface should be served for an incoming HTTP Host header.
 *
 * When `CLINIC_HOSTS` / `PHARMACY_HOSTS` are not configured (default local/single-URL mode),
 * returns `"COMBINED"` so both workspaces remain accessible under one host.
 *
 * Matches either exact `hostname:port` or port-stripped `hostname`.
 */
export function resolveAppSurfaceFromHost(
  hostHeader: string | null | undefined,
  env?: { clinicHosts?: string; pharmacyHosts?: string },
): AppSurface {
  const host = normalizeHost(hostHeader);
  if (!host) return "COMBINED";

  const hostnameOnly = host.includes(":") ? (host.split(":")[0] ?? host) : host;
  const clinicHosts = parseHostList(env?.clinicHosts ?? process.env.CLINIC_HOSTS);
  const pharmacyHosts = parseHostList(env?.pharmacyHosts ?? process.env.PHARMACY_HOSTS);

  if (clinicHosts.has(host) || clinicHosts.has(hostnameOnly)) {
    return "CLINIC";
  }
  if (pharmacyHosts.has(host) || pharmacyHosts.has(hostnameOnly)) {
    return "PHARMACY";
  }
  return "COMBINED";
}

export function isRoleAllowedOnSurface(role: UserRole, surface: AppSurface): boolean {
  if (surface === "CLINIC") return CLINIC_ROLES.includes(role);
  if (surface === "PHARMACY") return PHARMACY_ROLES.includes(role);
  return true;
}

export function defaultRouteForRole(role: UserRole, surface: AppSurface = "COMBINED"): string {
  if (surface === "CLINIC") {
    return "/clinic";
  }
  if (surface === "PHARMACY") {
    switch (role) {
      case "INVENTORY_MANAGER":
        return "/pharmacy/grn";
      case "ACCOUNTANT":
        return "/pharmacy/h1-register";
      default:
        return "/pharmacy";
    }
  }
  switch (role) {
    case "PHARMACIST":
      return "/pharmacy";
    case "INVENTORY_MANAGER":
      return "/pharmacy/grn";
    case "ACCOUNTANT":
      return "/pharmacy/h1-register";
    default:
      return "/clinic";
  }
}

export function isPathAllowedOnSurface(pathname: string, surface: AppSurface): boolean {
  const isClinicPath =
    pathname === "/clinic" ||
    pathname.startsWith("/clinic/") ||
    pathname === "/api/clinic" ||
    pathname.startsWith("/api/clinic/") ||
    pathname === "/api/patients" ||
    pathname.startsWith("/api/patients/");

  const isPharmacyPath =
    pathname === "/pharmacy" ||
    pathname.startsWith("/pharmacy/") ||
    pathname === "/api/pharmacy" ||
    pathname.startsWith("/api/pharmacy/");

  if (surface === "CLINIC") return !isPharmacyPath;
  if (surface === "PHARMACY") return !isClinicPath;
  return true;
}

/**
 * Ensures post-login `next` redirects stay inside this app (no open redirects)
 * and never send users across an isolated host surface.
 */
export function isSafeInternalRedirect(
  target: string | null | undefined,
  surface: AppSurface,
): target is string {
  if (!target || !target.startsWith("/") || target.startsWith("//")) {
    return false;
  }
  const pathname = target.split("?")[0]?.split("#")[0] ?? target;
  return isPathAllowedOnSurface(pathname, surface);
}

export function getSurfaceMeta(
  surface: AppSurface,
  tenantName?: string | null,
): {
  title: string;
  subtitle: string;
  badge: string;
} {
  const brand = resolveStoreBrand(tenantName);
  if (surface === "CLINIC") {
    return {
      title: "Clinic OPD & e-Rx Portal",
      subtitle: "Patient registration, consultation queue, Entry 74 receipts, and trilingual e-Rx.",
      badge: "Clinic Workspace",
    };
  }
  if (surface === "PHARMACY") {
    return {
      title: "Medical Store & Pharmacy Portal",
      subtitle: "Keyboard-first POS, FEFO batch guard, Purchase GRN, stock alerts, and Rule 65 billing.",
      badge: "Medical Store Workspace",
    };
  }
  return {
    title: brand.fullName,
    subtitle: "Independent Clinic OPD and Medical Store workspaces with role-based access control.",
    badge: "Staff Sign In",
  };
}
