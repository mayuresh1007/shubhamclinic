import { paiseToRupees, rupeesToPaise } from "@/lib/domain/billing-math";

export interface DailyClosingInvoiceInput {
  invoiceType: "SALE" | "RETURN";
  paymentMode?: "CASH" | "UPI" | "CARD" | "BANK_TRANSFER" | "CREDIT" | "SPLIT";
  grandTotal: string;
  cashAmount: string;
  upiAmount: string;
  cardAmount: string;
  creditAmount: string;
  items: ReadonlyArray<{
    qtyUnits: number;
    snapshotLandedUnitCost: string | null;
    fallbackLandedUnitCost?: string | null;
  }>;
}

export interface DailyClosingSummary {
  invoiceCount: number;
  returnCount: number;
  salesTotal: string;
  returnsTotal: string;
  expectedCash: string;
  expectedUpi: string;
  expectedCard: string;
  expectedCredit: string;
  cogsTotal?: string;
  grossProfit?: string;
  netProfit?: string;
  expensesAmount: string;
  actualCash?: string;
  cashVariance?: string;
}

/**
 * Exact BigInt-paise daily "Close Shop" computation.
 * Strips COGS / Gross Profit / Net Profit strictly when `includeProfit` is false.
 */
export function computeDailyClosingSummary(input: {
  invoices: readonly DailyClosingInvoiceInput[];
  expensesPaise?: bigint;
  actualCashPaise?: bigint;
  includeProfit: boolean;
}): DailyClosingSummary {
  let invoiceCount = 0;
  let returnCount = 0;
  let salesPaise = 0n;
  let returnsPaise = 0n;

  let cashPaise = 0n;
  let upiPaise = 0n;
  let cardPaise = 0n;
  let creditPaise = 0n;
  let cogsPaise = 0n;

  for (const inv of input.invoices) {
    const sign = inv.invoiceType === "RETURN" ? -1n : 1n;
    const grand = rupeesToPaise(inv.grandTotal);
    if (inv.invoiceType === "RETURN") {
      returnCount += 1;
      returnsPaise += grand;
    } else {
      invoiceCount += 1;
      salesPaise += grand;
    }

    let invCash = rupeesToPaise(inv.cashAmount);
    let invUpi = rupeesToPaise(inv.upiAmount);
    let invCard = rupeesToPaise(inv.cardAmount);
    let invCredit = rupeesToPaise(inv.creditAmount);

    // Backfill legacy pre-Sprint-4 invoices where split columns defaulted to 0.00
    if (invCash + invUpi + invCard + invCredit === 0n && grand > 0n && inv.paymentMode) {
      if (inv.paymentMode === "UPI" || inv.paymentMode === "BANK_TRANSFER") {
        invUpi = grand;
      } else if (inv.paymentMode === "CARD") {
        invCard = grand;
      } else if (inv.paymentMode === "CREDIT") {
        invCredit = grand;
      } else {
        invCash = grand;
      }
    }

    cashPaise += sign * invCash;
    upiPaise += sign * invUpi;
    cardPaise += sign * invCard;
    creditPaise += sign * invCredit;

    for (const item of inv.items) {
      const unitCostStr = item.snapshotLandedUnitCost ?? item.fallbackLandedUnitCost ?? "0";
      cogsPaise += sign * rupeesToPaise(unitCostStr) * BigInt(item.qtyUnits);
    }
  }

  const expensesPaise = input.expensesPaise ?? 0n;
  const netSalesPaise = salesPaise - returnsPaise;
  const grossProfitPaise = netSalesPaise - cogsPaise;
  const netProfitPaise = grossProfitPaise - expensesPaise;

  return {
    invoiceCount,
    returnCount,
    salesTotal: paiseToRupees(salesPaise),
    returnsTotal: paiseToRupees(returnsPaise),
    expectedCash: paiseToRupees(cashPaise),
    expectedUpi: paiseToRupees(upiPaise),
    expectedCard: paiseToRupees(cardPaise),
    expectedCredit: paiseToRupees(creditPaise),
    expensesAmount: paiseToRupees(expensesPaise),
    ...(input.includeProfit
      ? {
          cogsTotal: paiseToRupees(cogsPaise),
          grossProfit: paiseToRupees(grossProfitPaise),
          netProfit: paiseToRupees(netProfitPaise),
        }
      : {}),
    ...(input.actualCashPaise !== undefined
      ? {
          actualCash: paiseToRupees(input.actualCashPaise),
          cashVariance: paiseToRupees(input.actualCashPaise - cashPaise),
        }
      : {}),
  };
}
