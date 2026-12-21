import {
  calculateInvoiceTotals,
  paiseToRupees,
  rupeesToPaise,
} from "./billing-math";

export interface OpdFeeSplitInput {
  consultationFeeRupees: string;
  paymentMode: "CASH" | "UPI" | "CARD" | "BANK_TRANSFER" | "CREDIT" | "SPLIT";
  cashAmountRupees?: string;
  upiAmountRupees?: string;
}

export interface OpdFeeSplitResult {
  consultationFeePaise: bigint;
  cashPaise: bigint;
  upiPaise: bigint;
  taxablePaise: bigint;
  gstExemptEntry74: true;
  totalGstPaise: 0n;
  paymentStatus: "PAID" | "PENDING";
}

/**
 * Computes GST-exempt (Notification 12/2017-CT(R) Entry 74) OPD consultation billing
 * in exact integer paise, enforcing Cash + UPI split reconciliation.
 */
export function calculateOpdConsultationBilling(input: OpdFeeSplitInput): OpdFeeSplitResult {
  const consultationFeePaise = rupeesToPaise(input.consultationFeeRupees);
  if (consultationFeePaise < 0n) {
    throw new Error("Consultation fee cannot be negative.");
  }

  let cashPaise = 0n;
  let upiPaise = 0n;

  if (input.paymentMode === "CASH") {
    cashPaise = consultationFeePaise;
  } else if (input.paymentMode === "UPI") {
    upiPaise = consultationFeePaise;
  } else if (input.paymentMode === "SPLIT") {
    cashPaise = rupeesToPaise(input.cashAmountRupees ?? "0.00");
    upiPaise = rupeesToPaise(input.upiAmountRupees ?? "0.00");
    if (cashPaise < 0n || upiPaise < 0n) {
      throw new Error("Cash and UPI split amounts cannot be negative.");
    }
    if (cashPaise + upiPaise !== consultationFeePaise) {
      throw new Error(
        `Cash (₹${paiseToRupees(cashPaise)}) + UPI (₹${paiseToRupees(upiPaise)}) must equal consultation fee ₹${paiseToRupees(consultationFeePaise)}.`,
      );
    }
  } else if (input.paymentMode === "CREDIT") {
    cashPaise = 0n;
    upiPaise = 0n;
  }

  // Entry 74 healthcare services are GST-exempt (0% tax)
  const totals = calculateInvoiceTotals([
    {
      taxablePaise: consultationFeePaise,
      discountPaise: 0n,
      cgstPaise: 0n,
      sgstPaise: 0n,
      igstPaise: 0n,
      billedLineGrossPaise: consultationFeePaise,
    },
  ]);

  return {
    consultationFeePaise: totals.rawTotalPaise,
    cashPaise,
    upiPaise,
    taxablePaise: totals.taxablePaise,
    gstExemptEntry74: true,
    totalGstPaise: 0n,
    paymentStatus: input.paymentMode === "CREDIT" ? "PENDING" : "PAID",
  };
}
