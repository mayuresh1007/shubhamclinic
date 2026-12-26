import { paiseToRupees, rupeesToPaise } from "@/lib/domain/billing-math";

export interface HsnLineInput {
  hsnCode: string;
  gstRate: string | number;
  taxableValue: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  lineTotal: string;
}

export interface HsnSummaryRow {
  hsnCode: string;
  gstRate: number;
  taxableValue: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  totalTax: string;
  lineTotal: string;
}

/**
 * Groups invoice items by `(hsnCode, gstRate)` using exact BigInt paise math
 * for Rule 65 / GST A5 & A4 tax invoice HSN Summary tables.
 */
export function buildHsnSummary(lines: readonly HsnLineInput[]): HsnSummaryRow[] {
  const map = new Map<
    string,
    {
      hsnCode: string;
      gstRate: number;
      taxable: bigint;
      cgst: bigint;
      sgst: bigint;
      igst: bigint;
      total: bigint;
    }
  >();

  for (const line of lines) {
    const rate = Number(line.gstRate);
    const key = `${line.hsnCode}::${rate}`;
    const existing = map.get(key) ?? {
      hsnCode: line.hsnCode,
      gstRate: rate,
      taxable: 0n,
      cgst: 0n,
      sgst: 0n,
      igst: 0n,
      total: 0n,
    };

    existing.taxable += rupeesToPaise(line.taxableValue);
    existing.cgst += rupeesToPaise(line.cgstAmount);
    existing.sgst += rupeesToPaise(line.sgstAmount);
    existing.igst += rupeesToPaise(line.igstAmount);
    existing.total += rupeesToPaise(line.lineTotal);
    map.set(key, existing);
  }

  return Array.from(map.values())
    .sort((a, b) => a.hsnCode.localeCompare(b.hsnCode) || a.gstRate - b.gstRate)
    .map((row) => ({
      hsnCode: row.hsnCode,
      gstRate: row.gstRate,
      taxableValue: paiseToRupees(row.taxable),
      cgstAmount: paiseToRupees(row.cgst),
      sgstAmount: paiseToRupees(row.sgst),
      igstAmount: paiseToRupees(row.igst),
      totalTax: paiseToRupees(row.cgst + row.sgst + row.igst),
      lineTotal: paiseToRupees(row.total),
    }));
}
