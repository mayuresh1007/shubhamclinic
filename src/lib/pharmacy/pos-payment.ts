import { paiseToRupees } from "@/lib/domain/billing-math";

export type PosPaymentMode = "CASH" | "UPI" | "CARD" | "BANK_TRANSFER" | "CREDIT" | "SPLIT";
export type PosPaymentStatus = "PAID" | "PARTIAL" | "PENDING";

export interface PosPaymentSplitInput {
  grandTotalPaise: bigint;
  paymentMode: PosPaymentMode;
  cashPaise?: bigint;
  upiPaise?: bigint;
  cardPaise?: bigint;
  creditPaise?: bigint;
}

export interface PosPaymentSplitResult {
  cashPaise: bigint;
  upiPaise: bigint;
  cardPaise: bigint;
  creditPaise: bigint;
  paidPaise: bigint;
  paymentStatus: PosPaymentStatus;
}

/**
 * Reconciles Cash / UPI / Card / Credit payments against the exact integer-paise
 * invoice grand total. Throws cleanly on negative values or mismatches.
 */
export function calculatePosPaymentSplit(
  input: PosPaymentSplitInput,
): PosPaymentSplitResult {
  const { grandTotalPaise, paymentMode } = input;
  if (grandTotalPaise < 0n) {
    throw new Error("Invoice grand total cannot be negative.");
  }

  if (paymentMode === "CASH") {
    return {
      cashPaise: grandTotalPaise,
      upiPaise: 0n,
      cardPaise: 0n,
      creditPaise: 0n,
      paidPaise: grandTotalPaise,
      paymentStatus: "PAID",
    };
  }
  if (paymentMode === "UPI") {
    return {
      cashPaise: 0n,
      upiPaise: grandTotalPaise,
      cardPaise: 0n,
      creditPaise: 0n,
      paidPaise: grandTotalPaise,
      paymentStatus: "PAID",
    };
  }
  if (paymentMode === "CARD") {
    return {
      cashPaise: 0n,
      upiPaise: 0n,
      cardPaise: grandTotalPaise,
      creditPaise: 0n,
      paidPaise: grandTotalPaise,
      paymentStatus: "PAID",
    };
  }
  if (paymentMode === "BANK_TRANSFER") {
    return {
      cashPaise: 0n,
      upiPaise: 0n,
      cardPaise: 0n,
      creditPaise: 0n,
      paidPaise: grandTotalPaise,
      paymentStatus: "PAID",
    };
  }
  if (paymentMode === "CREDIT") {
    return {
      cashPaise: 0n,
      upiPaise: 0n,
      cardPaise: 0n,
      creditPaise: grandTotalPaise,
      paidPaise: 0n,
      paymentStatus: "PENDING",
    };
  }

  // SPLIT mode
  const cashPaise = input.cashPaise ?? 0n;
  const upiPaise = input.upiPaise ?? 0n;
  const cardPaise = input.cardPaise ?? 0n;
  const creditPaise = input.creditPaise ?? 0n;

  if (cashPaise < 0n || upiPaise < 0n || cardPaise < 0n || creditPaise < 0n) {
    throw new Error("Split payment amounts cannot be negative.");
  }

  const totalSplit = cashPaise + upiPaise + cardPaise + creditPaise;
  if (totalSplit !== grandTotalPaise) {
    throw new Error(
      `Split total ₹${paiseToRupees(totalSplit)} must equal invoice grand total ₹${paiseToRupees(grandTotalPaise)}.`,
    );
  }

  const paidPaise = cashPaise + upiPaise + cardPaise;
  const paymentStatus: PosPaymentStatus =
    creditPaise === 0n ? "PAID" : paidPaise === 0n ? "PENDING" : "PARTIAL";

  return {
    cashPaise,
    upiPaise,
    cardPaise,
    creditPaise,
    paidPaise,
    paymentStatus,
  };
}
