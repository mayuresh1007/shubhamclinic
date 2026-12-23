/**
 * Derives separate display headers for Clinic OPD printouts vs. Medical Store
 * (Pharmacy) GST invoices when a single tenant stores a combined name such as
 * "Bramhanath Care Clinic & Medicals".
 */
export function getClinicDisplayName(tenantName: string): string {
  const trimmed = tenantName.trim();
  if (!trimmed) return "Clinic";

  const clinicOnly = trimmed
    .replace(/\s*(?:&|and)\s*Medicals?\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  return clinicOnly || trimmed;
}

export function getMedicalStoreDisplayName(tenantName: string): string {
  const trimmed = tenantName.trim();
  if (!trimmed) return "Medical Store";

  const medicalOnly = trimmed
    .replace(/\s+Care\s+Clinic\s*(?:&|and)\s*Medicals?\b/gi, " Medical")
    .replace(/\s+Clinic\s*(?:&|and)\s*Medicals?\b/gi, " Medical")
    .replace(/\s{2,}/g, " ")
    .trim();

  return medicalOnly || trimmed;
}
