export interface ParkedBill<TCartLine = unknown> {
  id: string;
  label: string;
  parkedAt: string;
  cart: TCartLine[];
  linkedRxId: string | null;
  linkedConsultationId: string | null;
  linkedPatientId: string | null;
  customerName: string;
  customerPhone: string;
  customerAge: string;
  customerAddress: string;
  doctorName: string;
  doctorQualification: string;
  doctorRegNo: string;
}

export const MAX_PARKED_BILLS = 10;

export function addParkedBill<T>(
  existing: readonly ParkedBill<T>[],
  next: ParkedBill<T>,
): ParkedBill<T>[] {
  const withoutDuplicate = existing.filter((b) => b.id !== next.id);
  return [next, ...withoutDuplicate].slice(0, MAX_PARKED_BILLS);
}

export function removeParkedBill<T>(
  existing: readonly ParkedBill<T>[],
  id: string,
): { removed: ParkedBill<T> | null; remaining: ParkedBill<T>[] } {
  const target = existing.find((b) => b.id === id) ?? null;
  return {
    removed: target,
    remaining: existing.filter((b) => b.id !== id),
  };
}
