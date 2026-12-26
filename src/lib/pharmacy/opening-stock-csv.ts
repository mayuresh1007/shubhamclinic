import { getIstDateString } from "@/lib/domain/ist-date";

export interface ParsedOpeningStockCsvRow {
  rowNumber: number;
  skuOrBarcode: string;
  batchNumber: string;
  expiryDate: string;
  qtyUnits?: number;
  qtyStrips?: number;
  mrpPerStrip: string;
  purchaseRatePerStrip: string;
  rackLocation: string;
  isSample: boolean;
}

export interface OpeningStockCsvParseResult {
  rows: ParsedOpeningStockCsvRow[];
  errors: Array<{ rowNumber: number; message: string }>;
}

const MONEY_REGEX = /^\d+(?:\.\d{1,2})?$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Splits one RFC-4180 style CSV line handling quoted fields and escaped quotes.
 */
function splitCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Parses and validates Opening Stock CSV rows without external dependencies.
 * Rejects floating-point quantities and past/today expiry dates in IST.
 */
export function parseOpeningStockCsv(
  rawCsv: string,
  options?: { today?: Date },
): OpeningStockCsvParseResult {
  const todayIst = getIstDateString(options?.today ?? new Date());
  const cleaned = rawCsv.replace(/^\uFEFF/, "");
  const rawLines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length < 2) {
    return {
      rows: [],
      errors: [{ rowNumber: 1, message: "CSV must include a header row and at least one data row." }],
    };
  }

  const headers = splitCsvLine(rawLines[0]!).map(normalizeHeader);
  const colIndex = (aliases: readonly string[]) =>
    headers.findIndex((h) => aliases.includes(h));

  const idxSku = colIndex(["sku", "skucode", "barcode", "skuorbarcode", "code"]);
  const idxBatch = colIndex(["batch", "batchno", "batchnumber"]);
  const idxExpiry = colIndex(["expiry", "expirydate", "exp"]);
  const idxUnits = colIndex(["qtyunits", "units", "baseunits", "availableunits"]);
  const idxStrips = colIndex(["qtystrips", "strips", "packs"]);
  const idxMrp = colIndex(["mrp", "mrpperstrip", "stripmrp"]);
  const idxPurchase = colIndex(["purchaserate", "purchaserateperstrip", "ptr", "cost", "costperstrip"]);
  const idxRack = colIndex(["rack", "racklocation", "shelf"]);
  const idxSample = colIndex(["issample", "sample"]);

  if (idxSku < 0 || idxBatch < 0 || idxExpiry < 0 || idxMrp < 0 || (idxUnits < 0 && idxStrips < 0)) {
    return {
      rows: [],
      errors: [
        {
          rowNumber: 1,
          message:
            "Missing required headers. Expected: skuCode,batchNumber,expiryDate,qtyUnits (or qtyStrips),mrpPerStrip,purchaseRatePerStrip,rackLocation,isSample",
        },
      ],
    };
  }

  const rows: ParsedOpeningStockCsvRow[] = [];
  const errors: Array<{ rowNumber: number; message: string }> = [];

  for (let i = 1; i < rawLines.length; i += 1) {
    const rowNumber = i + 1;
    const cols = splitCsvLine(rawLines[i]!);
    const skuOrBarcode = (cols[idxSku] ?? "").trim();
    const batchNumber = (cols[idxBatch] ?? "").trim().toUpperCase();
    const expiryDate = (cols[idxExpiry] ?? "").trim();
    const rawUnits = idxUnits >= 0 ? (cols[idxUnits] ?? "").trim() : "";
    const rawStrips = idxStrips >= 0 ? (cols[idxStrips] ?? "").trim() : "";
    const mrpPerStrip = (cols[idxMrp] ?? "").trim();
    const purchaseRaw = idxPurchase >= 0 ? (cols[idxPurchase] ?? "").trim() : "0";
    const rackLocation = idxRack >= 0 ? (cols[idxRack] ?? "").trim() : "";
    const sampleRaw = idxSample >= 0 ? (cols[idxSample] ?? "").trim().toLowerCase() : "";
    const isSample = sampleRaw === "true" || sampleRaw === "1" || sampleRaw === "yes";

    if (!skuOrBarcode) {
      errors.push({ rowNumber, message: "SKU or barcode is required." });
      continue;
    }
    if (batchNumber.length < 2) {
      errors.push({ rowNumber, message: `Invalid batch number "${batchNumber}".` });
      continue;
    }
    if (!DATE_REGEX.test(expiryDate)) {
      errors.push({ rowNumber, message: `Expiry "${expiryDate}" must be YYYY-MM-DD.` });
      continue;
    }
    if (expiryDate <= todayIst) {
      errors.push({ rowNumber, message: `Batch ${batchNumber} expiry (${expiryDate}) must be after today IST (${todayIst}).` });
      continue;
    }
    if (!MONEY_REGEX.test(mrpPerStrip)) {
      errors.push({ rowNumber, message: `Invalid mrpPerStrip "${mrpPerStrip}".` });
      continue;
    }
    const purchaseRatePerStrip = isSample ? "0.00" : purchaseRaw || "0.00";
    if (!MONEY_REGEX.test(purchaseRatePerStrip)) {
      errors.push({ rowNumber, message: `Invalid purchaseRatePerStrip "${purchaseRaw}".` });
      continue;
    }

    let qtyUnits: number | undefined;
    let qtyStrips: number | undefined;
    if (rawUnits) {
      if (!/^\d+$/.test(rawUnits) || Number(rawUnits) <= 0) {
        errors.push({ rowNumber, message: `qtyUnits "${rawUnits}" must be a positive whole integer.` });
        continue;
      }
      qtyUnits = Number(rawUnits);
    } else if (rawStrips) {
      if (!/^\d+$/.test(rawStrips) || Number(rawStrips) <= 0) {
        errors.push({ rowNumber, message: `qtyStrips "${rawStrips}" must be a positive whole integer.` });
        continue;
      }
      qtyStrips = Number(rawStrips);
    } else {
      errors.push({ rowNumber, message: "Provide a positive integer qtyUnits or qtyStrips." });
      continue;
    }

    rows.push({
      rowNumber,
      skuOrBarcode,
      batchNumber,
      expiryDate,
      qtyUnits,
      qtyStrips,
      mrpPerStrip,
      purchaseRatePerStrip,
      rackLocation,
      isSample,
    });
  }

  return { rows, errors };
}

export function generateOpeningStockCsvTemplate(): string {
  return [
    "skuCode,batchNumber,expiryDate,qtyUnits,mrpPerStrip,purchaseRatePerStrip,rackLocation,isSample",
    "MED-001,OPEN-DOLO-01,2028-06-30,150,33.75,24.00,A-01,false",
    "MED-019,OPEN-PAN40-01,2028-04-30,75,165.00,118.00,F-01,false",
  ].join("\n");
}
