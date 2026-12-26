import { getClinicDisplayName, getMedicalStoreDisplayName } from "./tenant-display";

/**
 * Single source of truth for store branding.
 * Change `DEFAULT_STORE_FULL_NAME` here (or update Store Name in `/setup`) and
 * every header, page title, portal card, and print header updates automatically.
 */
export const DEFAULT_STORE_FULL_NAME = "Bramhanath Care Clinic & Medicals";
export const DEFAULT_STORE_SHORT_NAME = "Bramhanath Care";
export const DEFAULT_TOUR_STORAGE_KEY_PREFIX = "store_tour_seen_v1";

/**
 * Preserves existing dismissed-tour keys in browsers for continuity while
 * keeping branding centralized in one module.
 */
export const LEGACY_TOUR_STORAGE_PREFIX = "bramhanath_tour_seen_v1";

export interface ResolvedStoreBrand {
  fullName: string;
  shortName: string;
  clinicName: string;
  medicalStoreName: string;
  appTitle: string;
}

export function resolveStoreBrand(tenantName?: string | null): ResolvedStoreBrand {
  const fullName = tenantName?.trim() || DEFAULT_STORE_FULL_NAME;
  const clinicName = getClinicDisplayName(fullName);
  const medicalStoreName = getMedicalStoreDisplayName(fullName);
  const shortName =
    clinicName.replace(/\s+Clinic$/i, "").trim() || DEFAULT_STORE_SHORT_NAME;

  const hasStoreSuffix = /\b(store|medicals?|pharmacy|chemist)\s*$/i.test(medicalStoreName);
  return {
    fullName,
    shortName,
    clinicName,
    medicalStoreName: hasStoreSuffix ? medicalStoreName : `${medicalStoreName} Store`,
    appTitle: `${shortName} — Clinic & Medical Store Management`,
  };
}
