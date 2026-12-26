"use client";

import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Download, FileSpreadsheet, Plus, Trash2, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  generateOpeningStockCsvTemplate,
  parseOpeningStockCsv,
} from "@/lib/pharmacy/opening-stock-csv";

interface MedicineOption {
  id: string;
  skuCode: string;
  barcode: string | null;
  brandName: string;
  unitsPerStrip: number;
  defaultRackLocation: string | null;
}

interface DistributorOption {
  id: string;
  name: string;
}

interface OpeningRowDraft {
  key: string;
  medicineId: string;
  batchNumber: string;
  expiryDate: string;
  qtyUnits: number;
  mrpPerStrip: string;
  purchaseRatePerStrip: string;
  rackLocation: string;
  sourceDistributorId: string;
  isSample: boolean;
}

function defaultFutureExpiry(): string {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() + 18);
  return d.toISOString().slice(0, 10);
}

export function OpeningStockWorkspace() {
  const [medicines, setMedicines] = useState<MedicineOption[]>([]);
  const [distributors, setDistributors] = useState<DistributorOption[]>([]);
  const [rows, setRows] = useState<OpeningRowDraft[]>([]);
  const [notes, setNotes] = useState("");
  const [csvErrors, setCsvErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const loadMaster = useCallback(async () => {
    const [medRes, distRes] = await Promise.all([
      fetch("/api/pharmacy/medicines?limit=200"),
      fetch("/api/pharmacy/distributors"),
    ]);
    if (medRes.ok) {
      const mData = (await medRes.json()) as { medicines: MedicineOption[] };
      setMedicines(mData.medicines);
    }
    if (distRes.ok) {
      const dData = (await distRes.json()) as { distributors: DistributorOption[] };
      setDistributors(dData.distributors);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadMaster();
  }, [loadMaster]);

  function addBlankRow() {
    const first = medicines[0];
    if (!first) return;
    setRows((prev) => [
      ...prev,
      {
        key: `${Date.now()}-${prev.length}`,
        medicineId: first.id,
        batchNumber: "",
        expiryDate: defaultFutureExpiry(),
        qtyUnits: first.unitsPerStrip,
        mrpPerStrip: "100.00",
        purchaseRatePerStrip: "70.00",
        rackLocation: first.defaultRackLocation ?? "",
        sourceDistributorId: "",
        isSample: false,
      },
    ]);
  }

  function handleDownloadTemplate() {
    const csv = generateOpeningStockCsvTemplate();
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "opening-stock-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleCsvUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setStatus(null);
    setCsvErrors([]);

    const text = await file.text();
    const parsed = parseOpeningStockCsv(text);
    const warnings: string[] = parsed.errors.map((err) => `Row ${err.rowNumber}: ${err.message}`);

    const medBySku = new Map(medicines.map((m) => [m.skuCode.toUpperCase(), m]));
    const medByBarcode = new Map(
      medicines
        .filter((m) => Boolean(m.barcode))
        .map((m) => [m.barcode!.trim(), m]),
    );

    const staged: OpeningRowDraft[] = [];
    for (const row of parsed.rows) {
      const med =
        medBySku.get(row.skuOrBarcode.toUpperCase()) ?? medByBarcode.get(row.skuOrBarcode);
      if (!med) {
        warnings.push(
          `Row ${row.rowNumber}: SKU/barcode "${row.skuOrBarcode}" not found in store Medicine Master.`,
        );
        continue;
      }
      const computedUnits = row.qtyUnits ?? (row.qtyStrips ?? 0) * med.unitsPerStrip;
      if (!Number.isInteger(computedUnits) || computedUnits <= 0) {
        warnings.push(`Row ${row.rowNumber}: Could not compute positive integer base units.`);
        continue;
      }
      staged.push({
        key: `csv-${row.rowNumber}-${Date.now()}`,
        medicineId: med.id,
        batchNumber: row.batchNumber,
        expiryDate: row.expiryDate,
        qtyUnits: computedUnits,
        mrpPerStrip: row.mrpPerStrip,
        purchaseRatePerStrip: row.purchaseRatePerStrip,
        rackLocation: row.rackLocation || med.defaultRackLocation || "",
        sourceDistributorId: "",
        isSample: row.isSample,
      });
    }

    setCsvErrors(warnings);
    if (staged.length > 0) {
      setRows((prev) => [...prev, ...staged]);
      setStatus(`Staged ${staged.length} valid row(s) from CSV. Review below and click Commit.`);
    } else if (warnings.length > 0) {
      setError("No valid CSV rows could be staged. Fix the listed row errors and re-upload.");
    }
    e.target.value = "";
  }

  async function handleCommit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setStatus(null);
    if (rows.length === 0) {
      setError("Add at least one row or upload a CSV file first.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/pharmacy/opening-stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notes: notes.trim() || undefined,
          rows: rows.map((r) => ({
            medicineId: r.medicineId,
            batchNumber: r.batchNumber,
            expiryDate: r.expiryDate,
            qtyUnits: r.qtyUnits,
            mrpPerStrip: r.mrpPerStrip,
            purchaseRatePerStrip: r.isSample ? "0.00" : r.purchaseRatePerStrip,
            rackLocation: r.rackLocation,
            sourceDistributorId: r.sourceDistributorId || null,
            isSample: r.isSample,
          })),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        issues?: Array<{ message: string }>;
        importedCount?: number;
        totalUnitsAdded?: number;
      };
      if (!res.ok) {
        setError(data.issues?.[0]?.message ?? data.error ?? "Failed to import opening stock.");
        return;
      }

      setRows([]);
      setNotes("");
      setCsvErrors([]);
      setStatus(
        `Committed ${data.importedCount ?? 0} batch row(s) (${data.totalUnitsAdded ?? 0} integer base units added to live FEFO stock).`,
      );
      window.dispatchEvent(new CustomEvent("pharmacy-inventory-updated"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <FileSpreadsheet className="h-5 w-5 text-teal-700" />
            <span>Opening Stock Quick-Entry &amp; CSV Import</span>
          </h1>
          <p className="text-xs text-slate-600">
            Load initial shelf inventory without a supplier invoice. All quantities are stored as
            integer base units and logged in <code>stock_adjustments</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={handleDownloadTemplate}>
            <Download className="h-3.5 w-3.5" />
            <span>CSV Template</span>
          </Button>
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-teal-700 bg-teal-50 px-3 text-xs font-medium text-teal-800 hover:bg-teal-100">
            <Upload className="h-3.5 w-3.5" />
            <span>Upload CSV</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => void handleCsvUpload(e)}
            />
          </label>
          <Button type="button" size="sm" disabled={loading || medicines.length === 0} onClick={addBlankRow}>
            <Plus className="h-3.5 w-3.5" />
            <span>Add Row</span>
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          {error}
        </div>
      )}
      {status && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900" role="status">
          {status}
        </div>
      )}
      {csvErrors.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <p className="mb-1 font-semibold">CSV Row Warnings ({csvErrors.length})</p>
          <ul className="max-h-32 list-disc space-y-0.5 overflow-y-auto pl-4">
            {csvErrors.map((msg, idx) => (
              <li key={idx}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      <form onSubmit={handleCommit} className="space-y-4">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Staged Opening Batches ({rows.length})</CardTitle>
                <CardDescription>
                  CSV columns: <code>skuCode,batchNumber,expiryDate,qtyUnits,mrpPerStrip,purchaseRatePerStrip,rackLocation,isSample</code>
                </CardDescription>
              </div>
              <Badge variant="outline">IST Expiry Validated</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {rows.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500">
                Click <strong>Add Row</strong> or <strong>Upload CSV</strong> to stage initial
                shelf stock.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-left uppercase text-slate-500">
                      <th className="py-2 pr-2">Medicine</th>
                      <th className="py-2 px-1">Batch *</th>
                      <th className="py-2 px-1">Expiry *</th>
                      <th className="py-2 px-1">Qty (Units) *</th>
                      <th className="py-2 px-1">MRP/Strip</th>
                      <th className="py-2 px-1">Ptr/Strip</th>
                      <th className="py-2 px-1">Rack</th>
                      <th className="py-2 px-1">Source Dist.</th>
                      <th className="py-2 pl-1"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((row) => (
                      <tr key={row.key}>
                        <td className="py-2 pr-2">
                          <select
                            aria-label="Medicine"
                            value={row.medicineId}
                            onChange={(e) => {
                              const nextMed = medicines.find((m) => m.id === e.target.value);
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key
                                    ? {
                                        ...r,
                                        medicineId: e.target.value,
                                        rackLocation: r.rackLocation || nextMed?.defaultRackLocation || "",
                                      }
                                    : r,
                                ),
                              );
                            }}
                            className="h-8 max-w-[200px] rounded border border-slate-300 bg-white px-1.5 text-xs"
                          >
                            {medicines.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.brandName} ({m.skuCode})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-1">
                          <Input
                            required
                            className="h-8 w-28 font-mono text-xs uppercase"
                            value={row.batchNumber}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key
                                    ? { ...r, batchNumber: e.target.value.toUpperCase() }
                                    : r,
                                ),
                              )
                            }
                            placeholder="OPEN-01"
                          />
                        </td>
                        <td className="py-2 px-1">
                          <Input
                            type="date"
                            required
                            className="h-8 w-32 text-xs"
                            value={row.expiryDate}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key ? { ...r, expiryDate: e.target.value } : r,
                                ),
                              )
                            }
                          />
                        </td>
                        <td className="py-2 px-1">
                          <Input
                            type="number"
                            min={1}
                            step={1}
                            required
                            className="h-8 w-20 font-mono text-xs"
                            value={row.qtyUnits}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key
                                    ? { ...r, qtyUnits: Math.max(1, Math.floor(Number(e.target.value) || 1)) }
                                    : r,
                                ),
                              )
                            }
                          />
                        </td>
                        <td className="py-2 px-1">
                          <Input
                            required
                            className="h-8 w-20 font-mono text-xs"
                            value={row.mrpPerStrip}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key ? { ...r, mrpPerStrip: e.target.value } : r,
                                ),
                              )
                            }
                          />
                        </td>
                        <td className="py-2 px-1">
                          <Input
                            disabled={row.isSample}
                            className="h-8 w-20 font-mono text-xs"
                            value={row.isSample ? "0.00" : row.purchaseRatePerStrip}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key
                                    ? { ...r, purchaseRatePerStrip: e.target.value }
                                    : r,
                                ),
                              )
                            }
                          />
                        </td>
                        <td className="py-2 px-1">
                          <Input
                            className="h-8 w-20 text-xs"
                            value={row.rackLocation}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key ? { ...r, rackLocation: e.target.value } : r,
                                ),
                              )
                            }
                            placeholder="A-01"
                          />
                        </td>
                        <td className="py-2 px-1">
                          <select
                            aria-label="Source distributor"
                            value={row.sourceDistributorId}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key
                                    ? { ...r, sourceDistributorId: e.target.value }
                                    : r,
                                ),
                              )
                            }
                            className="h-8 max-w-[140px] rounded border border-slate-300 bg-white px-1 text-xs"
                          >
                            <option value="">None / Old</option>
                            {distributors.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 pl-1 text-right">
                          <button
                            type="button"
                            onClick={() => setRows((prev) => prev.filter((r) => r.key !== row.key))}
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            aria-label="Remove row"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-end justify-between gap-3 border-t border-slate-200 pt-3">
              <div className="min-w-[240px] flex-1 space-y-1">
                <Label htmlFor="opening-notes">Import Notes (Optional)</Label>
                <Input
                  id="opening-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Day-1 physical opening count"
                />
              </div>
              <Button type="submit" disabled={submitting || rows.length === 0}>
                {submitting ? "Committing Stock..." : `Commit ${rows.length} Opening Stock Row(s)`}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </main>
  );
}
