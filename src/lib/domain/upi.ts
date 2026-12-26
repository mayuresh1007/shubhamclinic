import { paiseToRupees } from "./billing-math";

const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

export function isValidUpiVpa(vpa: string): boolean {
  return UPI_VPA_REGEX.test(vpa.trim());
}

/**
 * Generates a standard NPCI `upi://pay` URI using exact BigInt paise
 * so QR amounts never suffer floating-point drift.
 */
export function buildUpiPayUri(input: {
  vpa: string;
  payeeName: string;
  amountPaise?: bigint;
  transactionNote?: string;
  transactionRef?: string;
}): string {
  const cleanVpa = input.vpa.trim();
  if (!isValidUpiVpa(cleanVpa)) {
    throw new Error(`Invalid UPI VPA: "${input.vpa}". Expected format like store@upi.`);
  }
  const cleanPayee = input.payeeName.trim();
  if (!cleanPayee) {
    throw new Error("UPI payee name is required.");
  }

  const params = new URLSearchParams();
  params.set("pa", cleanVpa);
  params.set("pn", cleanPayee);
  params.set("cu", "INR");

  if (input.amountPaise !== undefined) {
    if (input.amountPaise < 0n) {
      throw new Error("UPI payment amount cannot be negative.");
    }
    if (input.amountPaise > 0n) {
      params.set("am", paiseToRupees(input.amountPaise));
    }
  }
  if (input.transactionRef?.trim()) {
    params.set("tr", input.transactionRef.trim().slice(0, 35));
  }
  if (input.transactionNote?.trim()) {
    params.set("tn", input.transactionNote.trim().slice(0, 50));
  }

  return `upi://pay?${params.toString()}`;
}
