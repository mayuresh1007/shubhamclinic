"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Printer, RotateCcw, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { paiseToRupees, rupeesToPaise } from "@/lib/domain/billing-math";
import { formatIstDateTime } from "@/lib/domain/ist-date";
import { buildSalesReturnCalculation } from "@/lib/pharmacy/sales-return";

interface LookupSaleLine {
  id: string;
  medicineId: string;
  batchId: string;
  snapshotMedicineName: string;
  snapshotBatchNumber: string;
  snapshotExpiryDate: string;
  snapshotHsnCode: string;
  snapshotUnitsPerStrip: number;
  qtyUnits: number;
  alreadyReturnedQtyUnits: number;
  returnableQtyUnits: number;
  unitMrp: string;
  unitBilledPrice: string;
  gstRate: number;
  lineTotal: string;
}

interface LookupSaleInvoice {
  id: string;
  invoiceNumber: string;
  finalizedAt: string;
  isInterState: boolean;
  paymentMode: string;
  grandTotal: string;
  snapshotPatientName: string | null;
  customerPhone: string | null;
  creditNotes: Array<{ id: string; invoiceNumber: string; grandTotal: string }>;
  items: LookupSaleLine[];
}

interface CreditNoteRow {
  id: string;
  invoiceNumber: string;
  returnReason: string | null;
  paymentMode: string;
  grandTotal: string;
  snapshotPatientName: string | null;
  finalizedAt: string;
  originalInvoice: { id: string; invoiceNumber: string } | null;
  items: Array<{
    id: string;
    snapshotMedicineName: string;
    snapshotBatchNumber: string;
    qtyUnits: number;
    lineTotal: string;
  }>;
}

export function ReturnsWorkspace() {
  const [query, setQuery] = useState("");
  const [sales, setSales] = useState<LookupSaleInvoice[]>([]);
  const [selectedSale, setSelectedSale] = useState<LookupSaleInvoice | null>(null);
  const [returnQtyMap, setReturnQtyMap] = useState<Record<string, number>>({});
  const [refundMode, setRefundMode] = useState<"CASH" | "UPI" | "CARD" | "CREDIT">("CASH");
  const [returnReason, setReturnReason] = useState("");

  const [recentCreditNotes, setRecentCreditNotes] = useState<CreditNoteRow[]>([]);
  const [loadingLookup, setLoadingLookup] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    id: string;
    invoiceNumber: string;
    grandTotal: string;
  } | null>(null);

  const loadSales = useCallback(async (q: string) => {
    setLoadingLookup(true);
    try {
      const res = await fetch(`/api/pharmacy/returns/lookup?q=${encodeURIComponent(q)}`);
      if (res.ok) {
        const data = (await res.json()) as { invoices: LookupSaleInvoice[] };
        setSales(data.invoices);
      }
    } finally {
      setLoadingLookup(false);
    }
  }, []);

  const loadCreditNotes = useCallback(async () => {
    const res = await fetch("/api/pharmacy/returns?limit=25");
    if (res.ok) {
      const data = (await res.json()) as { returns: CreditNoteRow[] };
      setRecentCreditNotes(data.returns);
    }
  }, []);

  useEffect(() => {
    void loadSales("");
    void loadCreditNotes();
  }, [loadSales, loadCreditNotes]);

  const previewCalc = useMemo(() => {
    if (!selectedSale) return null;
    const chosen = selectedSale.items
      .map((item) => ({
        original: {
          originalItemId: item.id,
          medicineId: item.medicineId,
          batchId: item.batchId,
          medicineName: item.snapshotMedicineName,
          hsnCode: item.snapshotHsnCode,
          batchNumber: item.snapshotBatchNumber,
          expiryDate: new Date(item.snapshotExpiryDate),
          unitsPerStrip: item.snapshotUnitsPerStrip,
          mrpPerStripPaise: rupeesToPaise(item.unitMrp) * BigInt(item.snapshotUnitsPerStrip),
          unitMrpPaise: rupeesToPaise(item.unitMrp),
          unitBilledPricePaise: rupeesToPaise(item.unitBilledPrice),
          landedUnitCostPaise: 0n,
          soldQtyUnits: item.qtyUnits,
          alreadyReturnedQtyUnits: item.alreadyReturnedQtyUnits,
          gstRatePercent: item.gstRate as 0 | 5 | 12 | 18,
          originalLineGrossPaise: rupeesToPaise(item.lineTotal),
        },
        returnQtyUnits: returnQtyMap[item.id] ?? 0,
      }))
      .filter((entry) => entry.returnQtyUnits > 0);

    if (chosen.length === 0) return null;
    try {
      return {
        calc: buildSalesReturnCalculation({
          items: chosen,
          isInterState: selectedSale.isInterState,
        }),
        error: null as string | null,
      };
    } catch (err) {
      return {
        calc: null,
        error: err instanceof Error ? err.message : "Invalid return quantity.",
      };
    }
  }, [returnQtyMap, selectedSale]);

  async function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    void loadSales(query.trim());
  }

  async function handleIssueCreditNote(e: FormEvent) {
    e.preventDefault();
    if (!selectedSale) return;
    setError(null);
    setSuccessInfo(null);

    const itemsPayload = selectedSale.items
      .map((it) => ({
        originalItemId: it.id,
        returnQtyUnits: returnQtyMap[it.id] ?? 0,
      }))
      .filter((entry) => entry.returnQtyUnits > 0);

    if (itemsPayload.length === 0) {
      setError("Enter a return quantity for at least one line item.");
      return;
    }
    if (returnReason.trim().length < 3) {
      setError("Enter a brief return reason (at least 3 characters).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/pharmacy/returns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          originalInvoiceId: selectedSale.id,
          returnReason: returnReason.trim(),
          refundMode,
          items: itemsPayload,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        creditNote?: { id: string; invoiceNumber: string; grandTotal: string };
      };
      if (!res.ok || !data.creditNote) {
        setError(data.error ?? "Failed to create Credit Note.");
        return;
      }

      setSuccessInfo({
        id: data.creditNote.id,
        invoiceNumber: data.creditNote.invoiceNumber,
        grandTotal: Number(data.creditNote.grandTotal).toFixed(2),
      });
      setSelectedSale(null);
      setReturnQtyMap({});
      setReturnReason("");
      await Promise.all([loadSales(query.trim()), loadCreditNotes()]);
      window.dispatchEvent(new CustomEvent("pharmacy-inventory-updated"));
    } catch {
      setError("Network error while creating Credit Note.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">
          Customer Returns &amp; GST Credit Notes
        </h1>
        <p className="text-xs text-slate-600">
          Bill-linked returns restore stock atomically to the exact original batch and issue
          sequential Credit Notes (CN/YY-YY/xxxxx) with pro-rata GST reversal.
        </p>
      </div>

      {error && (
        <div
          className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
          role="alert"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successInfo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            <span>
              Credit Note <span className="font-mono font-bold">{successInfo.invoiceNumber}</span>{" "}
              issued (Refund ₹{successInfo.grandTotal}). Original batch stock restored.
            </span>
          </div>
          <Link
            href={`/pharmacy/invoices/${successInfo.id}/print`}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-300 bg-white px-3 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Credit Note</span>
          </Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Lookup */}
        <Card className="lg:col-span-5">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Find Original Invoice</CardTitle>
            <CardDescription>Search by invoice number, patient name, or phone.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <form onSubmit={handleSearchSubmit} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="pl-9"
                  placeholder="INV/26-27/00001 or phone..."
                />
              </div>
              <Button type="submit" variant="outline">
                Search
              </Button>
            </form>

            {loadingLookup ? (
              <p className="py-6 text-center text-xs text-slate-500">Searching invoices...</p>
            ) : sales.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No finalized bills found.</p>
            ) : (
              <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {sales.map((inv) => {
                  const hasReturnable = inv.items.some((i) => i.returnableQtyUnits > 0);
                  const active = selectedSale?.id === inv.id;
                  return (
                    <button
                      key={inv.id}
                      type="button"
                      onClick={() => {
                        setSelectedSale(inv);
                        setReturnQtyMap({});
                        setError(null);
                      }}
                      className={`w-full px-3 py-2.5 text-left text-xs transition-colors ${
                        active ? "bg-teal-50" : "bg-white hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-slate-900">
                          {inv.invoiceNumber}
                        </span>
                        <span className="font-mono font-semibold">₹{inv.grandTotal}</span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center justify-between gap-1 text-slate-600">
                        <span>
                          {inv.snapshotPatientName ?? "Walk-In"} · {formatIstDateTime(inv.finalizedAt)}
                        </span>
                        {!hasReturnable && (
                          <Badge variant="outline" className="text-[9px]">
                            Fully Returned
                          </Badge>
                        )}
                      </div>
                      {inv.creditNotes.length > 0 && (
                        <div className="mt-1 text-[10px] text-amber-800">
                          Prior CN: {inv.creditNotes.map((c) => c.invoiceNumber).join(", ")}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right: Return Form */}
        <Card className="lg:col-span-7">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <RotateCcw className="h-4 w-4 text-teal-700" />
              <span>
                {selectedSale
                  ? `Return Items from ${selectedSale.invoiceNumber}`
                  : "Select an Invoice to Process Return"}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!selectedSale ? (
              <div className="rounded-lg border border-dashed border-slate-300 py-12 text-center text-sm text-slate-500">
                Choose an original invoice on the left to return full strips or loose tablets.
              </div>
            ) : (
              <form onSubmit={handleIssueCreditNote} className="space-y-4">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-left uppercase text-slate-500">
                        <th className="py-2 pr-2">Medicine / Batch</th>
                        <th className="py-2 px-2 text-right">Sold</th>
                        <th className="py-2 px-2 text-right">Returned</th>
                        <th className="py-2 px-2 text-right">Max</th>
                        <th className="py-2 pl-2 text-right">Return Qty (u)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedSale.items.map((item) => (
                        <tr key={item.id}>
                          <td className="py-2 pr-2">
                            <div className="font-semibold text-slate-900">
                              {item.snapshotMedicineName}
                            </div>
                            <div className="font-mono text-[10px] text-slate-500">
                              Batch {item.snapshotBatchNumber} · GST {item.gstRate}% · ₹
                              {item.lineTotal}
                            </div>
                          </td>
                          <td className="py-2 px-2 text-right font-mono">{item.qtyUnits}</td>
                          <td className="py-2 px-2 text-right font-mono text-slate-500">
                            {item.alreadyReturnedQtyUnits}
                          </td>
                          <td className="py-2 px-2 text-right font-mono font-semibold text-teal-800">
                            {item.returnableQtyUnits}
                          </td>
                          <td className="py-2 pl-2 text-right">
                            <Input
                              type="number"
                              min={0}
                              max={item.returnableQtyUnits}
                              step={1}
                              disabled={item.returnableQtyUnits === 0}
                              value={returnQtyMap[item.id] ?? 0}
                              onChange={(e) => {
                                const v = Math.max(
                                  0,
                                  Math.min(
                                    item.returnableQtyUnits,
                                    Math.floor(Number(e.target.value) || 0),
                                  ),
                                );
                                setReturnQtyMap((prev) => ({ ...prev, [item.id]: v }));
                              }}
                              className="ml-auto h-8 w-20 text-right font-mono text-xs"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="return-refund-mode">Refund Mode</Label>
                    <select
                      id="return-refund-mode"
                      value={refundMode}
                      onChange={(e) =>
                        setRefundMode(e.target.value as "CASH" | "UPI" | "CARD" | "CREDIT")
                      }
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                    >
                      <option value="CASH">Cash Refund</option>
                      <option value="UPI">UPI Refund</option>
                      <option value="CARD">Card Refund</option>
                      <option value="CREDIT">Store Credit Adjustment</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="return-reason">Return Reason *</Label>
                    <Input
                      id="return-reason"
                      value={returnReason}
                      onChange={(e) => setReturnReason(e.target.value)}
                      required
                      placeholder="e.g. Changed prescription / extra strip"
                    />
                  </div>
                </div>

                {previewCalc?.error && (
                  <p className="text-xs font-medium text-red-700">{previewCalc.error}</p>
                )}

                {previewCalc?.calc && (
                  <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                    <div className="flex justify-between">
                      <span>Taxable Reversal</span>
                      <span className="font-mono">
                        ₹{paiseToRupees(previewCalc.calc.totals.taxablePaise)}
                      </span>
                    </div>
                    {selectedSale.isInterState ? (
                      <div className="flex justify-between">
                        <span>IGST Reversal</span>
                        <span className="font-mono">
                          ₹{paiseToRupees(previewCalc.calc.totals.igstPaise)}
                        </span>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between">
                          <span>CGST Reversal</span>
                          <span className="font-mono">
                            ₹{paiseToRupees(previewCalc.calc.totals.cgstPaise)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>SGST Reversal</span>
                          <span className="font-mono">
                            ₹{paiseToRupees(previewCalc.calc.totals.sgstPaise)}
                          </span>
                        </div>
                      </>
                    )}
                    <div className="flex justify-between border-t border-slate-300 pt-1 text-sm font-bold text-slate-900">
                      <span>Credit Note / Refund Total</span>
                      <span className="font-mono">
                        ₹{paiseToRupees(previewCalc.calc.totals.grandTotalPaise)}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setSelectedSale(null);
                      setReturnQtyMap({});
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={submitting || !previewCalc?.calc}
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>{submitting ? "Issuing Credit Note..." : "Issue Credit Note & Restore Stock"}</span>
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Credit Notes */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Recent GST Credit Notes</CardTitle>
        </CardHeader>
        <CardContent>
          {recentCreditNotes.length === 0 ? (
            <p className="py-4 text-xs text-slate-500">No returns processed yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left uppercase text-slate-500">
                    <th className="py-2 pr-2">Credit Note</th>
                    <th className="py-2 px-2">Original Bill</th>
                    <th className="py-2 px-2">Customer / Reason</th>
                    <th className="py-2 px-2">Refund Mode</th>
                    <th className="py-2 px-2 text-right">Amount</th>
                    <th className="py-2 pl-2 text-right">Print</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentCreditNotes.map((cn) => (
                    <tr key={cn.id}>
                      <td className="py-2 pr-2 font-mono font-semibold text-red-800">
                        {cn.invoiceNumber}
                      </td>
                      <td className="py-2 px-2 font-mono">
                        {cn.originalInvoice?.invoiceNumber ?? "—"}
                      </td>
                      <td className="py-2 px-2">
                        <div className="font-medium text-slate-900">
                          {cn.snapshotPatientName ?? "Walk-In"}
                        </div>
                        <div className="text-slate-500">{cn.returnReason ?? "—"}</div>
                      </td>
                      <td className="py-2 px-2">{cn.paymentMode}</td>
                      <td className="py-2 px-2 text-right font-mono font-semibold">
                        ₹{Number(cn.grandTotal).toFixed(2)}
                      </td>
                      <td className="py-2 pl-2 text-right">
                        <Link
                          href={`/pharmacy/invoices/${cn.id}/print`}
                          className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Printer className="h-3 w-3" />
                          <span>Print</span>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
