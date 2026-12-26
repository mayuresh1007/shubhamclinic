"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  FlaskConical,
  PackagePlus,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { paiseToRupees, rupeesToPaise, type GstRatePercent } from "@/lib/domain/billing-math";
import { formatIstDate } from "@/lib/domain/ist-date";
import { buildGrnInvoiceCalculation } from "@/lib/pharmacy/grn-domain";
import type { LowStockAlertItem } from "@/lib/pharmacy/inventory-alerts";
import { DistributorModal, type DistributorRecord } from "./distributor-modal";
import type { PosMedicineItem } from "./pos-workspace";

interface GrnLineDraft {
  key: string;
  medicine: PosMedicineItem;
  batchNumber: string;
  expiryDate: string;
  paidUnits: number;
  freeUnits: number;
  isSample: boolean;
  totalInvoiceCost: string;
  tradeDiscountPct: string;
  mrpPerStrip: string;
  gstRate: GstRatePercent;
  rackLocation: string;
}

interface GrnHistoryItem {
  id: string;
  grnNumber: string;
  supplierInvoiceNo: string;
  invoiceDate: string;
  dueDate: string | null;
  isInterState: boolean;
  paymentStatus: string;
  grandTotal?: string;
  tradeDiscountAmount?: string;
  cashDiscountAmount?: string;
  distributor: { name: string; gstin: string; stateCode: string };
  items: Array<{
    id: string;
    medicineName: string;
    batchNumber: string;
    paidUnits: number;
    freeUnits: number;
    isSample: boolean;
    landedUnitCost?: string;
    tradeDiscountPct?: number;
    rateVariancePct?: number | null;
    marginPct?: number | null;
  }>;
}

interface SampleBatchRow {
  id: string;
  medicineName: string;
  genericName: string;
  skuCode: string;
  scheduleType: string;
  batchNumber: string;
  expiryDate: string;
  initialUnits: number;
  availableUnits: number;
  rackLocation: string | null;
  isQuarantined: boolean;
  distributorName: string | null;
}

interface SampleHistoryRow {
  id: string;
  grnNumber: string;
  supplierInvoiceNo: string;
  distributorName: string;
  medicineName: string;
  batchNumber: string;
  expiryDate: string;
  totalUnits: number;
  createdAt: string;
}

function advanceFocusOnEnter(e: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) {
  if (e.key !== "Enter") return;
  const grid = e.currentTarget.closest("[data-grn-grid]");
  if (!grid) return;
  e.preventDefault();
  const focusables = Array.from(
    grid.querySelectorAll<HTMLElement>("input:not([disabled]):not([type='checkbox']), select:not([disabled])"),
  );
  const idx = focusables.indexOf(e.currentTarget);
  const next = focusables[idx + 1];
  if (next) {
    next.focus();
    if (next instanceof HTMLInputElement) next.select();
  }
}

export function GrnWorkspace({ tenantStateCode }: { tenantStateCode: string }) {
  const [activeTab, setActiveTab] = useState<"entry" | "samples">("entry");
  const searchRef = useRef<HTMLInputElement | null>(null);

  const [distributors, setDistributors] = useState<DistributorRecord[]>([]);
  const [distributorId, setDistributorId] = useState("");
  const [includeInactiveDistributors, setIncludeInactiveDistributors] = useState(false);
  const [distributorModalMode, setDistributorModalMode] = useState<"create" | "edit" | null>(null);
  const selectedDistributor = distributors.find((d) => d.id === distributorId) ?? null;

  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState("");
  const [isInterState, setIsInterState] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<"PENDING" | "PAID">("PENDING");
  const [cashDiscountAmount, setCashDiscountAmount] = useState("0");
  const [notes, setNotes] = useState("");

  const [medQuery, setMedQuery] = useState("");
  const [catalog, setCatalog] = useState<PosMedicineItem[]>([]);
  const [lines, setLines] = useState<GrnLineDraft[]>([]);

  const [canViewPurchaseRates, setCanViewPurchaseRates] = useState(false);
  const [lastRatesMap, setLastRatesMap] = useState<Record<string, string>>({});
  const [lowMarginThresholdPct, setLowMarginThresholdPct] = useState(10);
  const [rateHikeAlertPct, setRateHikeAlertPct] = useState(5);

  const [recentGrns, setRecentGrns] = useState<GrnHistoryItem[]>([]);
  const [lowStockAlerts, setLowStockAlerts] = useState<LowStockAlertItem[]>([]);
  const [sampleBatches, setSampleBatches] = useState<SampleBatchRow[]>([]);
  const [sampleHistory, setSampleHistory] = useState<SampleHistoryRow[]>([]);
  const restockHandledRef = useRef(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const distributorIdRef = useRef(distributorId);
  distributorIdRef.current = distributorId;

  const loadStaticData = useCallback(async () => {
    const [distRes, grnRes, alertRes, sampleRes] = await Promise.all([
      fetch(
        `/api/pharmacy/distributors?includeInactive=${includeInactiveDistributors ? "true" : "false"}`,
      ),
      fetch("/api/pharmacy/grn"),
      fetch("/api/pharmacy/alerts"),
      fetch("/api/pharmacy/samples"),
    ]);

    if (distRes.ok) {
      const distData = (await distRes.json()) as { distributors: DistributorRecord[] };
      setDistributors(distData.distributors);
      const currentDistId = distributorIdRef.current;
      const firstActive = distData.distributors.find((d) => d.isActive) ?? distData.distributors[0];
      if (firstActive && !distData.distributors.some((d) => d.id === currentDistId)) {
        setDistributorId(firstActive.id);
        setIsInterState(firstActive.stateCode !== tenantStateCode);
      }
    }
    if (grnRes.ok) {
      const grnData = (await grnRes.json()) as {
        canViewPurchaseRates: boolean;
        grns: GrnHistoryItem[];
      };
      setCanViewPurchaseRates(grnData.canViewPurchaseRates);
      setRecentGrns(grnData.grns);
      if (grnData.canViewPurchaseRates) {
        const ratesRes = await fetch("/api/pharmacy/grn/last-rates");
        if (ratesRes.ok) {
          const ratesData = (await ratesRes.json()) as {
            lowMarginThresholdPct: number;
            rateHikeAlertPct: number;
            lastRates: Record<string, string>;
          };
          setLastRatesMap(ratesData.lastRates);
          setLowMarginThresholdPct(ratesData.lowMarginThresholdPct);
          setRateHikeAlertPct(ratesData.rateHikeAlertPct);
        }
      }
    }
    if (alertRes.ok) {
      const alertData = (await alertRes.json()) as { lowStockItems?: LowStockAlertItem[] };
      setLowStockAlerts(alertData.lowStockItems ?? []);
    }
    if (sampleRes.ok) {
      const sData = (await sampleRes.json()) as {
        batches: SampleBatchRow[];
        history: SampleHistoryRow[];
      };
      setSampleBatches(sData.batches);
      setSampleHistory(sData.history);
    }
  }, [includeInactiveDistributors, tenantStateCode]);

  const loadCatalog = useCallback(async (q: string) => {
    const catRes = await fetch(`/api/pharmacy/catalog?q=${encodeURIComponent(q)}&limit=15`);
    if (catRes.ok) {
      const catData = (await catRes.json()) as { medicines: PosMedicineItem[] };
      setCatalog(catData.medicines);
    }
  }, []);

  const loadData = useCallback(async () => {
    await Promise.all([loadStaticData(), loadCatalog(medQuery)]);
  }, [loadCatalog, loadStaticData, medQuery]);

  useEffect(() => {
    void loadStaticData();
  }, [loadStaticData]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCatalog(medQuery);
    }, medQuery ? 150 : 0);
    return () => clearTimeout(timer);
  }, [loadCatalog, medQuery]);

  // Alt+A focuses medicine search box for fast keyboard GRN entry
  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.altKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const addMedicineLine = useCallback((med: PosMedicineItem, overrideStrips?: number) => {
    setErrorMessage(null);
    const defaultExpiry = new Date();
    defaultExpiry.setUTCMonth(defaultExpiry.getUTCMonth() + 18);
    const firstBatch = med.batches[0];
    const defaultMrp = firstBatch?.mrpPerStrip ?? "100.00";
    const strips = overrideStrips && overrideStrips > 0 ? Math.floor(overrideStrips) : 10;
    const defaultPaidUnits = med.unitsPerStrip * strips;
    const defaultFreeUnits = overrideStrips ? 0 : med.unitsPerStrip;

    setLines((prev) => [
      ...prev,
      {
        key: `${med.id}-${Date.now()}-${prev.length}`,
        medicine: med,
        batchNumber: `B27-${med.skuCode.replace("MED-", "")}`,
        expiryDate: defaultExpiry.toISOString().slice(0, 10),
        paidUnits: defaultPaidUnits,
        freeUnits: defaultFreeUnits,
        isSample: false,
        totalInvoiceCost: "240.00",
        tradeDiscountPct: "0",
        mrpPerStrip: defaultMrp,
        gstRate: (med.gstRate as GstRatePercent) ?? 12,
        rackLocation: firstBatch?.rackLocation ?? "A-01",
      },
    ]);
  }, []);

  useEffect(() => {
    if (restockHandledRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const restockId = params.get("restock");
    if (!restockId) return;
    restockHandledRef.current = true;
    const stripsParam = Number(params.get("strips") ?? "0");
    const overrideStrips = Number.isFinite(stripsParam) && stripsParam > 0 ? stripsParam : undefined;

    void (async () => {
      const res = await fetch("/api/pharmacy/catalog?limit=60");
      if (!res.ok) return;
      const data = (await res.json()) as { medicines: PosMedicineItem[] };
      const target = data.medicines.find((m) => m.id === restockId);
      if (target) {
        addMedicineLine(target, overrideStrips);
        setStatusMessage(`Staged ${target.brandName} for low-stock replenishment.`);
      }
    })();
  }, [addMedicineLine]);

  const liveCalculation = useMemo(() => {
    if (lines.length === 0) return null;
    try {
      const cashDiscPaise = cashDiscountAmount.trim()
        ? rupeesToPaise(cashDiscountAmount)
        : 0n;
      return buildGrnInvoiceCalculation({
        isInterState,
        cashDiscountPaise: cashDiscPaise,
        lines: lines.map((l) => {
          const prevStr = lastRatesMap[l.medicine.id];
          return {
            medicineId: l.medicine.id,
            medicineName: l.medicine.brandName,
            batchNumber: l.batchNumber || "PENDING",
            expiryDate: new Date(`${l.expiryDate}T00:00:00.000Z`),
            paidUnits: Math.max(0, l.paidUnits),
            freeUnits: Math.max(0, l.freeUnits),
            totalInvoiceCostPaise: rupeesToPaise(l.isSample ? "0" : l.totalInvoiceCost || "0"),
            tradeDiscountPct: Math.max(0, Math.min(99.99, Number(l.tradeDiscountPct) || 0)),
            mrpPerStripPaise: rupeesToPaise(l.mrpPerStrip || "0"),
            unitsPerStrip: l.medicine.unitsPerStrip,
            gstRatePercent: l.gstRate,
            isSample: l.isSample,
            rackLocation: l.rackLocation,
            previousLandedUnitCostPaise:
              canViewPurchaseRates && prevStr ? rupeesToPaise(prevStr) : null,
            lowMarginThresholdPct,
            rateHikeAlertPct,
          };
        }),
      });
    } catch {
      return null;
    }
  }, [
    canViewPurchaseRates,
    cashDiscountAmount,
    isInterState,
    lastRatesMap,
    lines,
    lowMarginThresholdPct,
    rateHikeAlertPct,
  ]);

  async function handleSubmitGrn(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    if (!distributorId) {
      setErrorMessage("Select a distributor first.");
      return;
    }
    if (lines.length === 0) {
      setErrorMessage("Add at least one medicine batch line.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/pharmacy/grn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          distributorId,
          supplierInvoiceNo,
          invoiceDate,
          dueDate: dueDate || "",
          isInterState,
          paymentStatus,
          cashDiscountAmount: cashDiscountAmount.trim() || "0",
          notes: notes.trim() || undefined,
          items: lines.map((l) => ({
            medicineId: l.medicine.id,
            batchNumber: l.batchNumber,
            expiryDate: l.expiryDate,
            paidUnits: l.paidUnits,
            freeUnits: l.freeUnits,
            isSample: l.isSample,
            totalInvoiceCost: l.isSample ? "0.00" : l.totalInvoiceCost,
            tradeDiscountPct: l.isSample ? 0 : Math.max(0, Number(l.tradeDiscountPct) || 0),
            discountAmount: "0",
            mrpPerStrip: l.mrpPerStrip,
            gstRate: l.gstRate,
            rackLocation: l.rackLocation || undefined,
          })),
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        grn?: {
          id: string;
          grnNumber: string;
          itemCount: number;
          rateHikeCount?: number;
          lowMarginCount?: number;
        };
      };
      if (!res.ok || !data.grn) {
        setErrorMessage(data.error ?? "Failed to post GRN.");
        return;
      }

      const alertSummary =
        (data.grn.rateHikeCount ?? 0) > 0 || (data.grn.lowMarginCount ?? 0) > 0
          ? ` (${data.grn.rateHikeCount ?? 0} rate-hike, ${data.grn.lowMarginCount ?? 0} low-margin alert(s) logged).`
          : "";
      setStatusMessage(
        `Posted ${data.grn.grnNumber} (${data.grn.itemCount} batch(es) added with weighted-avg landed cost).${alertSummary}`,
      );
      setSupplierInvoiceNo("");
      setDueDate("");
      setCashDiscountAmount("0");
      setNotes("");
      setLines([]);
      await loadData();
      window.dispatchEvent(new CustomEvent("pharmacy-inventory-updated"));
    } catch {
      setErrorMessage("Network error while saving GRN.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            Purchase GRN Entry (Keyboard Grid &amp; Rate Alerts)
          </h1>
          <p className="text-xs text-slate-600">
            Press <kbd className="rounded border px-1 font-mono text-[10px]">Alt+A</kbd> to search ·{" "}
            <kbd className="rounded border px-1 font-mono text-[10px]">Enter</kbd> advances cells ·
            Free schemes (10+1), Trade/Cash discounts, weighted-avg cost &amp; Sample ITC exclusion.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={activeTab === "entry" ? "default" : "outline"}
            onClick={() => setActiveTab("entry")}
          >
            <PackagePlus className="h-3.5 w-3.5" />
            <span>GRN Entry</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant={activeTab === "samples" ? "default" : "outline"}
            onClick={() => setActiveTab("samples")}
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span>Doctor Samples ({sampleBatches.length})</span>
          </Button>
        </div>
      </div>

      {errorMessage && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          {errorMessage}
        </div>
      )}
      {statusMessage && (
        <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900" role="status">
          {statusMessage}
        </div>
      )}

      {activeTab === "samples" ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <FlaskConical className="h-4 w-4 text-amber-700" />
                    <span>Live Doctor Sample Batches (Excluded from GSTR-2B ITC &amp; POS)</span>
                  </CardTitle>
                  <CardDescription>
                    Samples carry ₹0.00 cost/tax and are blocked from retail billing and ITC claims.
                  </CardDescription>
                </div>
                <Badge variant="warning">No ITC · Separate Register</Badge>
              </div>
            </CardHeader>
            <CardContent>
              {sampleBatches.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  No active doctor sample batches in stock.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-left uppercase text-slate-500">
                        <th className="py-2 pr-3">Medicine / Schedule</th>
                        <th className="py-2 px-2">Batch</th>
                        <th className="py-2 px-2">Expiry (IST)</th>
                        <th className="py-2 px-2">Rack</th>
                        <th className="py-2 px-2">Distributor</th>
                        <th className="py-2 pl-2 text-right">Units Left</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sampleBatches.map((b) => (
                        <tr key={b.id}>
                          <td className="py-2.5 pr-3">
                            <div className="font-semibold text-slate-900">
                              {b.medicineName}{" "}
                              <Badge variant="outline" className="ml-1 text-[10px]">
                                {b.scheduleType}
                              </Badge>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {b.genericName} · {b.skuCode}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 font-mono">{b.batchNumber}</td>
                          <td className="py-2.5 px-2 font-mono">{formatIstDate(b.expiryDate)}</td>
                          <td className="py-2.5 px-2">{b.rackLocation ?? "—"}</td>
                          <td className="py-2.5 px-2 text-slate-600">{b.distributorName ?? "—"}</td>
                          <td className="py-2.5 pl-2 text-right font-mono font-semibold">
                            {b.availableUnits} / {b.initialUnits} u
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Sample GRN Receipt History ({sampleHistory.length})</CardTitle>
            </CardHeader>
            <CardContent>
              {sampleHistory.length === 0 ? (
                <p className="py-4 text-xs text-slate-500">No GRN lines flagged as Doctor Sample yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {sampleHistory.map((h) => (
                    <div key={h.id} className="flex flex-wrap justify-between gap-2 py-2">
                      <div>
                        <span className="font-mono font-semibold">{h.grnNumber}</span>{" "}
                        <span className="text-slate-600">· {h.distributorName} · Inv {h.supplierInvoiceNo}</span>
                        <div className="text-slate-800">
                          {h.medicineName} ({h.batchNumber}) — Exp {formatIstDate(h.expiryDate)}
                        </div>
                      </div>
                      <Badge variant="warning">{h.totalUnits} u · ITC Excluded</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="space-y-6">
          <form onSubmit={handleSubmitGrn} className="space-y-5">
            {/* Header Details */}
            <Card data-tour="grn-header">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <PackagePlus className="h-4 w-4 text-teal-700" />
                  <span>Supplier Invoice Header</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1 sm:col-span-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="grn-distributor">Distributor</Label>
                    <label className="flex items-center gap-1.5 text-xs text-slate-500">
                      <input
                        type="checkbox"
                        checked={includeInactiveDistributors}
                        onChange={(e) => setIncludeInactiveDistributors(e.target.checked)}
                      />
                      <span>Show inactive</span>
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      id="grn-distributor"
                      value={distributorId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setDistributorId(nextId);
                        const dist = distributors.find((d) => d.id === nextId);
                        if (dist) {
                          setIsInterState(dist.stateCode !== tenantStateCode);
                        }
                      }}
                      className="h-9 min-w-[200px] flex-1 rounded-md border border-slate-300 bg-white px-2 text-xs"
                    >
                      {distributors.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} (State {d.stateCode}){!d.isActive ? " [INACTIVE]" : ""}
                        </option>
                      ))}
                    </select>
                    <Button type="button" size="sm" variant="outline" onClick={() => setDistributorModalMode("create")}>
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!selectedDistributor}
                      onClick={() => setDistributorModalMode("edit")}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="grn-supplier-inv">Supplier Invoice No. *</Label>
                  <Input
                    id="grn-supplier-inv"
                    required
                    value={supplierInvoiceNo}
                    onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                    placeholder="ML/26-27/2048"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="grn-inv-date">Invoice Date *</Label>
                  <Input
                    id="grn-inv-date"
                    type="date"
                    required
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="grn-due-date">Credit Due Date</Label>
                  <Input
                    id="grn-due-date"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="grn-payment-status">Payment Status</Label>
                  <select
                    id="grn-payment-status"
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as "PENDING" | "PAID")}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
                  >
                    <option value="PENDING">Pending (Credit)</option>
                    <option value="PAID">Paid</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="grn-cash-disc">Cash Discount (₹)</Label>
                  <Input
                    id="grn-cash-disc"
                    value={cashDiscountAmount}
                    onChange={(e) => setCashDiscountAmount(e.target.value)}
                    className="font-mono"
                    placeholder="0.00"
                  />
                </div>
                <label className="flex items-end gap-2 pb-2 text-xs text-slate-700">
                  <input
                    id="grn-interstate"
                    type="checkbox"
                    checked={isInterState}
                    onChange={(e) => setIsInterState(e.target.checked)}
                  />
                  <span>Inter-State (IGST)</span>
                </label>
              </CardContent>
            </Card>

            {/* Quick Medicine Picker */}
            <Card data-tour="grn-catalog">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-sm">Quick Add Medicines (Alt+A)</CardTitle>
                  {lowStockAlerts.length > 0 && (
                    <Link href="/pharmacy/alerts" className="text-xs font-medium text-amber-800 hover:underline">
                      {lowStockAlerts.length} low-stock alert(s) →
                    </Link>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <Input
                  ref={searchRef}
                  value={medQuery}
                  onChange={(e) => setMedQuery(e.target.value)}
                  placeholder="Search brand, salt, or SKU to add row..."
                />
                <div className="flex flex-wrap gap-1.5">
                  {catalog.slice(0, 10).map((med) => (
                    <button
                      key={med.id}
                      type="button"
                      onClick={() => addMedicineLine(med)}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 hover:border-teal-700 hover:bg-teal-50"
                    >
                      <Plus className="h-3 w-3 text-teal-700" />
                      <span>{med.brandName}</span>
                      {med.stockStatus === "OUT_OF_STOCK" && (
                        <span className="rounded bg-red-600 px-1 text-[9px] text-white">0u</span>
                      )}
                      {med.stockStatus === "LOW_STOCK" && (
                        <span className="rounded bg-amber-500 px-1 text-[9px] text-white">Low</span>
                      )}
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Keyboard-Navigable GRN Spreadsheet Grid */}
            <Card data-tour="grn-lines">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">
                  Batch Spreadsheet Grid ({lines.length} line(s))
                </CardTitle>
                <CardDescription>
                  {canViewPurchaseRates
                    ? `Rate-Hike alert ≥ +${rateHikeAlertPct}% · Low-Margin alert < ${lowMarginThresholdPct}%`
                    : "Purchase costs and margins are masked for non-OWNER roles."}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {lines.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500">
                    Click a medicine pill above (or press Alt+A) to add rows to the GRN grid.
                  </p>
                ) : (
                  <div className="overflow-x-auto" data-grn-grid>
                    <table className="w-full min-w-[980px] border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-left uppercase text-slate-500">
                          <th className="py-2 pr-2">Medicine</th>
                          <th className="py-2 px-1">Batch *</th>
                          <th className="py-2 px-1">Expiry *</th>
                          <th className="py-2 px-1">Paid (u)</th>
                          <th className="py-2 px-1">Free (u)</th>
                          <th className="py-2 px-1">Gross ₹</th>
                          <th className="py-2 px-1">Disc %</th>
                          <th className="py-2 px-1">MRP/Str</th>
                          <th className="py-2 px-1">GST %</th>
                          <th className="py-2 px-1">Rack</th>
                          <th className="py-2 px-1 text-center">Smp</th>
                          <th className="py-2 px-1">Landed / Alerts</th>
                          <th className="py-2 pl-1"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {lines.map((line, index) => {
                          const calcLine = liveCalculation?.lines[index];
                          return (
                            <tr key={line.key} className="align-top">
                              <td className="py-2 pr-2">
                                <div className="font-semibold text-slate-900">
                                  {line.medicine.brandName}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  {line.medicine.unitsPerStrip}/strip
                                </div>
                              </td>
                              <td className="py-2 px-1">
                                <Input
                                  required
                                  onKeyDown={advanceFocusOnEnter}
                                  className="h-8 w-24 font-mono text-xs uppercase"
                                  value={line.batchNumber}
                                  onChange={(e) =>
                                    setLines((prev) =>
                                      prev.map((item) =>
                                        item.key === line.key
                                          ? { ...item, batchNumber: e.target.value.toUpperCase() }
                                          : item,
                                      ),
                                    )
                                  }
                                />
                              </td>
                              <td className="py-2 px-1">
                                <Input
                                  type="date"
                                  required
                                  onKeyDown={advanceFocusOnEnter}
                                  className="h-8 w-32 text-xs"
                                  value={line.expiryDate}
                                  onChange={(e) =>
                                    setLines((prev) =>
                                      prev.map((item) =>
                                        item.key === line.key
                                          ? { ...item, expiryDate: e.target.value }
                                          : item,
                                      ),
                                    )
                                  }
                                />
                              </td>
                              <td className="py-2 px-1">
                                <Input
                                  type="number"
                                  min={0}
                                  step={1}
                                  onKeyDown={advanceFocusOnEnter}
                                  className="h-8 w-16 font-mono text-xs"
                                  value={line.paidUnits}
                                  onChange={(e) =>
                                    setLines((prev) =>
                                      prev.map((item) =>
                                        item.key === line.key
                                          ? { ...item, paidUnits: Math.max(0, Number(e.target.value) || 0) }
                                          : item,
                                      ),
                                    )
                                  }
                                />
                              </td>
                              <td className="py-2 px-1">
                                <Input
                                  type="number"
                                  min={0}
                                  step={1}
                                  onKeyDown={advanceFocusOnEnter}
                                  className="h-8 w-14 font-mono text-xs"
                                  value={line.freeUnits}
                                  onChange={(e) =>
                                    setLines((prev) =>
                                      prev.map((item) =>
                                        item.key === line.key
                                          ? { ...item, freeUnits: Math.max(0, Number(e.target.value) || 0) }
                                          : item,
                                      ),
                                    )
                                  }
                                />
                              </td>
                              <td className="py-2 px-1">
                                <Input
                                  disabled={line.isSample}
                                  onKeyDown={advanceFocusOnEnter}
                                  className="h-8 w-20 font-mono text-xs"
                                  value={line.isSample ? "0.00" : line.totalInvoiceCost}
                                  onChange={(e) =>
                                    setLines((prev) =>
                                      prev.map((item) =>
                                        item.key === line.key
                                          ? { ...item, totalInvoiceCost: e.target.value }
                                          : item,
                                      ),
                                    )
                                  }
                                />
                              </td>
                              <td className="py-2 px-1">
                                <Input
                                  disabled={line.isSample}
                                  onKeyDown={advanceFocusOnEnter}
                                  className="h-8 w-14 font-mono text-xs"
                                  value={line.isSample ? "0" : line.tradeDiscountPct}
                                  onChange={(e) =>
                                    setLines((prev) =>
                                      prev.map((item) =>
                                        item.key === line.key
                                          ? { ...item, tradeDiscountPct: e.target.value }
                                          : item,
                                      ),
                                    )
                                  }
                                />
                              </td>
                              <td className="py-2 px-1">
                                <Input
                                  onKeyDown={advanceFocusOnEnter}
                                  className="h-8 w-20 font-mono text-xs"
                                  value={line.mrpPerStrip}
                                  onChange={(e) =>
                                    setLines((prev) =>
                                      prev.map((item) =>
                                        item.key === line.key
                                          ? { ...item, mrpPerStrip: e.target.value }
                                          : item,
                                      ),
                                    )
                                  }
                                />
                              </td>
                              <td className="py-2 px-1">
                                <select
                                  onKeyDown={advanceFocusOnEnter}
                                  value={line.gstRate}
                                  onChange={(e) =>
                                    setLines((prev) =>
                                      prev.map((item) =>
                                        item.key === line.key
                                          ? { ...item, gstRate: Number(e.target.value) as GstRatePercent }
                                          : item,
                                      ),
                                    )
                                  }
                                  className="h-8 rounded border border-slate-300 bg-white px-1 text-xs"
                                >
                                  <option value={0}>0%</option>
                                  <option value={5}>5%</option>
                                  <option value={12}>12%</option>
                                  <option value={18}>18%</option>
                                </select>
                              </td>
                              <td className="py-2 px-1">
                                <Input
                                  onKeyDown={advanceFocusOnEnter}
                                  className="h-8 w-16 text-xs"
                                  value={line.rackLocation}
                                  onChange={(e) =>
                                    setLines((prev) =>
                                      prev.map((item) =>
                                        item.key === line.key
                                          ? { ...item, rackLocation: e.target.value }
                                          : item,
                                      ),
                                    )
                                  }
                                />
                              </td>
                              <td className="py-3 px-1 text-center">
                                <input
                                  type="checkbox"
                                  title="Doctor Sample (exclude from ITC)"
                                  checked={line.isSample}
                                  onChange={(e) =>
                                    setLines((prev) =>
                                      prev.map((item) =>
                                        item.key === line.key
                                          ? { ...item, isSample: e.target.checked }
                                          : item,
                                      ),
                                    )
                                  }
                                />
                              </td>
                              <td className="py-2 px-1">
                                {calcLine && (
                                  <div className="space-y-0.5 text-[10px]">
                                    <div className="font-mono font-semibold text-teal-900">
                                      ₹{paiseToRupees(calcLine.landedUnitCostPaise)}/u ({calcLine.totalReceivedUnits}u)
                                    </div>
                                    <div className="flex flex-wrap gap-1">
                                      <Badge variant={calcLine.eligibleForItc ? "secondary" : "warning"} className="text-[9px]">
                                        {calcLine.eligibleForItc ? "ITC" : "Sample"}
                                      </Badge>
                                      {canViewPurchaseRates && calcLine.marginPct !== null && (
                                        <Badge
                                          variant={calcLine.isLowMarginAlert ? "destructive" : "outline"}
                                          className="text-[9px]"
                                        >
                                          {calcLine.marginPct.toFixed(1)}% Mgn
                                        </Badge>
                                      )}
                                      {canViewPurchaseRates && calcLine.isRateHikeAlert && calcLine.rateVariancePct !== null && (
                                        <Badge variant="destructive" className="gap-0.5 text-[9px]">
                                          <AlertTriangle className="h-2.5 w-2.5" />
                                          +{calcLine.rateVariancePct.toFixed(1)}%
                                        </Badge>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </td>
                              <td className="py-2 pl-1 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLines((prev) => prev.filter((item) => item.key !== line.key))
                                  }
                                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                  aria-label={`Remove ${line.medicine.brandName}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {liveCalculation && (
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
                    <div className="flex flex-wrap gap-4 text-slate-600">
                      <span>Trade Disc: ₹{paiseToRupees(liveCalculation.tradeDiscountTotalPaise)}</span>
                      <span>Taxable: ₹{paiseToRupees(liveCalculation.totals.taxablePaise)}</span>
                      {isInterState ? (
                        <span>IGST: ₹{paiseToRupees(liveCalculation.totals.igstPaise)}</span>
                      ) : (
                        <span>
                          CGST+SGST: ₹
                          {paiseToRupees(
                            liveCalculation.totals.cgstPaise + liveCalculation.totals.sgstPaise,
                          )}
                        </span>
                      )}
                      <span>Cash Disc: ₹{paiseToRupees(liveCalculation.cashDiscountPaise)}</span>
                      <span>Round-off: ₹{paiseToRupees(liveCalculation.totals.roundOffPaise)}</span>
                    </div>
                    <div className="font-mono text-base font-bold text-slate-900">
                      Net Payable: ₹{paiseToRupees(liveCalculation.netPayablePaise)}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="min-w-[240px] flex-1 space-y-1">
                    <Label htmlFor="grn-notes">GRN Notes (Optional)</Label>
                    <Input
                      id="grn-notes"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="e.g. Scheme verified against distributor slip"
                    />
                  </div>
                  <Button type="submit" disabled={submitting || lines.length === 0}>
                    <PackagePlus className="h-4 w-4" />
                    <span>{submitting ? "Posting GRN..." : "Post GRN & Update Batch Stock"}</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </form>

          {/* Recent GRNs */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Recent Purchase GRNs</CardTitle>
              {!canViewPurchaseRates && (
                <CardDescription>
                  Purchase rates and landed costs are masked for non-Owner roles per compliance policy.
                </CardDescription>
              )}
            </CardHeader>
            <CardContent>
              {recentGrns.length === 0 ? (
                <p className="text-xs text-slate-500">No GRNs recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {recentGrns.map((grn) => (
                    <div key={grn.id} className="py-2.5 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-semibold text-slate-900">
                            {grn.grnNumber}
                          </span>
                          <span className="ml-2 text-xs text-slate-600">
                            {grn.distributor.name} · Inv {grn.supplierInvoiceNo}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant={grn.isInterState ? "outline" : "secondary"}>
                            {grn.isInterState ? "IGST" : "CGST+SGST"}
                          </Badge>
                          {canViewPurchaseRates && grn.grandTotal && (
                            <span className="font-mono font-semibold">₹{grn.grandTotal}</span>
                          )}
                        </div>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {grn.items
                          .map(
                            (i) =>
                              `${i.medicineName} (${i.batchNumber}: ${i.paidUnits}+${i.freeUnits}u${
                                i.isSample ? " Sample" : ""
                              }${canViewPurchaseRates && i.marginPct !== null && i.marginPct !== undefined ? ` · ${i.marginPct}% mgn` : ""})`,
                          )
                          .join(" · ")}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <DistributorModal
        key={`${distributorModalMode ?? "closed"}-${selectedDistributor?.id ?? "new"}`}
        open={distributorModalMode !== null}
        mode={distributorModalMode ?? "create"}
        initialDistributor={distributorModalMode === "edit" ? selectedDistributor : null}
        tenantStateCode={tenantStateCode}
        onClose={() => setDistributorModalMode(null)}
        onSaved={(saved, action) => {
          setDistributorModalMode(null);
          setStatusMessage(
            action === "created"
              ? `Added distributor "${saved.name}" (State ${saved.stateCode}).`
              : `Updated distributor "${saved.name}"${saved.isActive ? "" : " (marked inactive)"}.`,
          );
          setDistributorId(saved.id);
          setIsInterState(saved.stateCode !== tenantStateCode);
          void loadData();
        }}
      />
    </main>
  );
}
