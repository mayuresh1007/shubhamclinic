import {
  calculateInvoiceTotals,
  divRoundHalfUp,
  type InvoiceTotalsResult,
} from "@/lib/domain/billing-math";

export interface OriginalSaleItemForReturn {
  originalItemId: string;
  medicineId: string;
  batchId: string;
  medicineName: string;
  hsnCode: string;
  batchNumber: string;
  expiryDate: Date;
  unitsPerStrip: number;
  mrpPerStripPaise: bigint;
  unitMrpPaise: bigint;
  unitBilledPricePaise: bigint;
  landedUnitCostPaise: bigint;
  soldQtyUnits: number;
  alreadyReturnedQtyUnits: number;
  gstRatePercent: 0 | 5 | 12 | 18;
  originalLineGrossPaise: bigint;
}

export interface ComputedReturnLine {
  originalItemId: string;
  medicineId: string;
  batchId: string;
  medicineName: string;
  hsnCode: string;
  batchNumber: string;
  expiryDate: Date;
  unitsPerStrip: number;
  mrpPerStripPaise: bigint;
  unitMrpPaise: bigint;
  unitBilledPricePaise: bigint;
  landedUnitCostPaise: bigint;
  qtyUnits: number;
  isLoose: boolean;
  gstRatePercent: 0 | 5 | 12 | 18;
  billedLineGrossPaise: bigint;
  taxablePaise: bigint;
  discountPaise: bigint;
  cgstPaise: bigint;
  sgstPaise: bigint;
  igstPaise: bigint;
}

export interface SalesReturnCalculation {
  lines: ComputedReturnLine[];
  totals: InvoiceTotalsResult;
}

/**
 * Computes bill-linked customer return & GST Credit Note reversal in exact
 * BigInt paise. Guarantees returned qty never exceeds `soldQty - alreadyReturnedQty`
 * and reverses tax pro-rata to the original billed line amount.
 */
export function buildSalesReturnCalculation(input: {
  items: ReadonlyArray<{
    original: OriginalSaleItemForReturn;
    returnQtyUnits: number;
  }>;
  isInterState: boolean;
}): SalesReturnCalculation {
  if (input.items.length === 0) {
    throw new Error("Select at least one item to return.");
  }

  const lines: ComputedReturnLine[] = input.items.map(({ original, returnQtyUnits }) => {
    if (!Number.isInteger(returnQtyUnits) || returnQtyUnits <= 0) {
      throw new Error(`Return quantity for ${original.medicineName} must be a positive integer.`);
    }
    const returnable = Math.max(0, original.soldQtyUnits - original.alreadyReturnedQtyUnits);
    if (returnQtyUnits > returnable) {
      throw new Error(
        `Cannot return ${returnQtyUnits}u of ${original.medicineName} — only ${returnable}u remain returnable.`,
      );
    }

    const billedLineGrossPaise = divRoundHalfUp(
      original.originalLineGrossPaise * BigInt(returnQtyUnits),
      BigInt(original.soldQtyUnits),
    );
    const taxablePaise =
      original.gstRatePercent === 0
        ? billedLineGrossPaise
        : divRoundHalfUp(
            billedLineGrossPaise * 100n,
            BigInt(100 + original.gstRatePercent),
          );
    const totalTaxPaise = billedLineGrossPaise - taxablePaise;
    const igstPaise = input.isInterState ? totalTaxPaise : 0n;
    const cgstPaise = input.isInterState ? 0n : totalTaxPaise / 2n;
    const sgstPaise = input.isInterState ? 0n : totalTaxPaise - cgstPaise;

    return {
      originalItemId: original.originalItemId,
      medicineId: original.medicineId,
      batchId: original.batchId,
      medicineName: original.medicineName,
      hsnCode: original.hsnCode,
      batchNumber: original.batchNumber,
      expiryDate: original.expiryDate,
      unitsPerStrip: original.unitsPerStrip,
      mrpPerStripPaise: original.mrpPerStripPaise,
      unitMrpPaise: original.unitMrpPaise,
      unitBilledPricePaise: divRoundHalfUp(billedLineGrossPaise, BigInt(returnQtyUnits)),
      landedUnitCostPaise: original.landedUnitCostPaise,
      qtyUnits: returnQtyUnits,
      isLoose: returnQtyUnits % original.unitsPerStrip !== 0,
      gstRatePercent: original.gstRatePercent,
      billedLineGrossPaise,
      taxablePaise,
      discountPaise: 0n,
      cgstPaise,
      sgstPaise,
      igstPaise,
    };
  });

  const totals = calculateInvoiceTotals(lines);
  return { lines, totals };
}
