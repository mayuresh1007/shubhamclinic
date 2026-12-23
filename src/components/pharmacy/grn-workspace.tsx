"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertTriangle, PackagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { paiseToRupees, rupeesToPaise, type GstRatePercent } from "@/lib/domain/billing-math";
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
  mrpPerStrip: string;
  gstRate: GstRatePercent;
  rackLocation: string;
}

interface GrnHistoryItem {
  id: string;
  grnNumber: string;
  supplierInvoiceNo: string;
  invoiceDate: string;
  isInterState: boolean;
  paymentStatus: string;
  grandTotal?: string;
  distributor: { name: string; gstin: string; stateCode: string };
  items: Array<{
    id: string;
    medicineName: string;
    batchNumber: string;
    paidUnits: number;
    freeUnits: number;
    isSample: boolean;
    landedUnitCost?: string;
  }>;
}

export function GrnWorkspace({ tenantStateCode }: { tenantStateCode: string }) {
  const [distributors, setDistributors] = useState<DistributorRecord[]>([]);
  const [distributorId, setDistributorId] = useState("");
  const [includeInactiveDistributors, setIncludeInactiveDistributors] = useState(false);
  const [distributorModalMode, setDistributorModalMode] = useState<"create" | "edit" | null>(null);
  const selectedDistributor = distributors.find((d) => d.id === distributorId) ?? null;
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [isInterState, setIsInterState] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<"PENDING" | "PAID">("PENDING");
  const [notes, setNotes] = useState("");

  const [medQuery, setMedQuery] = useState("");
  const [catalog, setCatalog] = useState<PosMedicineItem[]>([]);
  const [lines, setLines] = useState<GrnLineDraft[]>([]);

  const [canViewPurchaseRates, setCanViewPurchaseRates] = useState(false);
  const [recentGrns, setRecentGrns] = useState<GrnHistoryItem[]>([]);
  const [lowStockAlerts, setLowStockAlerts] = useState<LowStockAlertItem[]>([]);
  const restockHandledRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const distributorIdRef = useRef(distributorId);
  distributorIdRef.current = distributorId;

  const loadStaticData = useCallback(async () => {
    const [distRes, grnRes, alertRes] = await Promise.all([
      fetch(`/api/pharmacy/distributors?includeInactive=${includeInactiveDistributors ? "true" : "false"}`),
      fetch("/api/pharmacy/grn"),
      fetch("/api/pharmacy/alerts"),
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
    }
    if (alertRes.ok) {
      const alertData = (await alertRes.json()) as { lowStockItems?: LowStockAlertItem[] };
      setLowStockAlerts(alertData.lowStockItems ?? []);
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

  const addMedicineLine = useCallback((med: PosMedicineItem, overrideStrips?: number) => {
    setErrorMessage(null);
    const defaultExpiry = new Date();
    defaultExpiry.setUTCMonth(defaultExpiry.getUTCMonth() + 18);
    const firstBatch = med.batches[0];
    const defaultMrp = firstBatch?.mrpPerStrip ?? "100.00";
    const strips = overrideStrips && overrideStrips > 0 ? Math.floor(overrideStrips) : 10;
    const defaultPaidUnits = med.unitsPerStrip * strips;
    const defaultFreeUnits = overrideStrips ? 0 : med.unitsPerStrip; // default 10+1 scheme on manual add

    setLines((prev) => [
      ...prev,
      {
        key: `${med.id}-${Date.now()}`,
        medicine: med,
        batchNumber: `B27-${med.skuCode.replace("MED-", "")}`,
        expiryDate: defaultExpiry.toISOString().slice(0, 10),
        paidUnits: defaultPaidUnits,
        freeUnits: defaultFreeUnits,
        isSample: false,
        totalInvoiceCost: "240.00",
        mrpPerStrip: defaultMrp,
        gstRate: (med.gstRate as GstRatePercent) ?? 12,
        rackLocation: firstBatch?.rackLocation ?? "A1",
      },
    ]);
  }, []);

  // Auto-stage medicine when navigated via /pharmacy/grn?restock=<id>&strips=<n>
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
      return buildGrnInvoiceCalculation({
        isInterState,
        lines: lines.map((l) => ({
          medicineId: l.medicine.id,
          medicineName: l.medicine.brandName,
          batchNumber: l.batchNumber || "PENDING",
          expiryDate: new Date(`${l.expiryDate}T00:00:00.000Z`),
          paidUnits: Math.max(0, l.paidUnits),
          freeUnits: Math.max(0, l.freeUnits),
          totalInvoiceCostPaise: rupeesToPaise(l.isSample ? "0" : l.totalInvoiceCost || "0"),
          mrpPerStripPaise: rupeesToPaise(l.mrpPerStrip || "0"),
          unitsPerStrip: l.medicine.unitsPerStrip,
          gstRatePercent: l.gstRate,
          isSample: l.isSample,
          rackLocation: l.rackLocation,
        })),
      });
    } catch {
      return null;
    }
  }, [isInterState, lines]);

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
          isInterState,
          paymentStatus,
          notes: notes.trim() || undefined,
          items: lines.map((l) => ({
            medicineId: l.medicine.id,
            batchNumber: l.batchNumber,
            expiryDate: l.expiryDate,
            paidUnits: l.paidUnits,
            freeUnits: l.freeUnits,
            isSample: l.isSample,
            totalInvoiceCost: l.isSample ? "0.00" : l.totalInvoiceCost,
            mrpPerStrip: l.mrpPerStrip,
            gstRate: l.gstRate,
            rackLocation: l.rackLocation || undefined,
          })),
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        grn?: { id: string; grnNumber: string; itemCount: number };
      };
      if (!res.ok || !data.grn) {
        setErrorMessage(data.error ?? "Failed to post GRN.");
        return;
      }

      setStatusMessage(
        `Posted ${data.grn.grnNumber} (${data.grn.itemCount} batches added to FEFO stock).`,
      );
      setSupplierInvoiceNo("");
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
      <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">
          Purchase GRN Entry (Distributor Stock Intake)
        </h1>
        <p className="text-xs text-slate-600">
          Supports free-scheme (e.g. 10+1) effective landed cost, doctor sample GSTR-2B ITC exclusion,
          and base-unit batch stock updates.
        </p>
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

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Add Medicines */}
        <div className="space-y-4 lg:col-span-4">
          <Card data-tour="grn-catalog">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Add Medicines to GRN</CardTitle>
              <CardDescription>Search by brand, generic salt, or SKU.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Input
                value={medQuery}
                onChange={(e) => setMedQuery(e.target.value)}
                placeholder="Search medicine (e.g. Dolo, Pan, Azithral)..."
              />
              <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {catalog.map((med) => (
                  <div
                    key={med.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1">
                        <p className="truncate font-semibold text-slate-900">{med.brandName}</p>
                        {med.stockStatus === "OUT_OF_STOCK" && (
                          <Badge variant="destructive" className="text-[10px]">
                            0u
                          </Badge>
                        )}
                        {med.stockStatus === "LOW_STOCK" && (
                          <Badge variant="warning" className="text-[10px]">
                            Low ({med.totalAvailableUnits}u)
                          </Badge>
                        )}
                      </div>
                      <p className="truncate text-slate-500">
                        {med.unitsPerStrip}/strip · GST {med.gstRate}% · {med.skuCode}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => addMedicineLine(med)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add</span>
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {lowStockAlerts.length > 0 && (
            <Card className="border-amber-200 bg-amber-50/40">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-1.5 text-sm text-amber-900">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    <span>Low-Stock Alerts ({lowStockAlerts.length})</span>
                  </CardTitle>
                  <Link
                    href="/pharmacy/alerts"
                    className="text-xs font-medium text-teal-800 hover:underline"
                  >
                    View all
                  </Link>
                </div>
                <CardDescription className="text-xs">
                  Sellable stock is at or below reorder threshold.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {lowStockAlerts.slice(0, 6).map((item) => {
                  const matchedMed = catalog.find((c) => c.id === item.medicineId);
                  return (
                    <div
                      key={item.medicineId}
                      className="flex items-center justify-between gap-2 rounded-md border border-amber-200 bg-white px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{item.brandName}</p>
                        <p className="text-[11px] text-slate-600">
                          {item.sellableUnits} / {item.reorderLevelUnits} u · Need{" "}
                          {item.suggestedRestockStrips} strips
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          if (matchedMed) {
                            addMedicineLine(matchedMed, item.suggestedRestockStrips);
                            return;
                          }
                          const res = await fetch("/api/pharmacy/catalog?limit=60");
                          if (res.ok) {
                            const data = (await res.json()) as { medicines: PosMedicineItem[] };
                            const found = data.medicines.find((m) => m.id === item.medicineId);
                            if (found) addMedicineLine(found, item.suggestedRestockStrips);
                          }
                        }}
                      >
                        <Plus className="h-3 w-3" />
                        <span>Restock</span>
                      </Button>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right: GRN Header + Line Items */}
        <div className="space-y-6 lg:col-span-8">
          <form onSubmit={handleSubmitGrn} className="space-y-6">
            <Card data-tour="grn-header">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <PackagePlus className="h-4 w-4 text-teal-700" />
                  <span>Supplier Invoice Details</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1 sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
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
                      className="h-9 min-w-[220px] flex-1 rounded-md border border-slate-300 bg-white px-2 text-sm"
                    >
                      {distributors.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} (State {d.stateCode} · {d.gstin})
                          {!d.isActive ? " [INACTIVE]" : ""}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setDistributorModalMode("create")}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Distributor</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!selectedDistributor}
                      onClick={() => setDistributorModalMode("edit")}
                      title="Edit or deactivate selected distributor"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit</span>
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
                    placeholder="e.g. ML/26-27/2048"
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
                  <Label htmlFor="grn-payment-status">Payment Status</Label>
                  <select
                    id="grn-payment-status"
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as "PENDING" | "PAID")}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                  >
                    <option value="PENDING">Pending (Credit)</option>
                    <option value="PAID">Paid</option>
                  </select>
                </div>

                <div className="flex items-center gap-2 sm:col-span-2">
                  <input
                    id="grn-interstate"
                    type="checkbox"
                    checked={isInterState}
                    onChange={(e) => setIsInterState(e.target.checked)}
                  />
                  <Label htmlFor="grn-interstate">
                    Inter-State Purchase (IGST instead of CGST + SGST)
                  </Label>
                </div>
              </CardContent>
            </Card>

            <Card data-tour="grn-lines">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Received Batches ({lines.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {lines.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500">
                    Add medicines from the catalog on the left to enter batch stock.
                  </p>
                ) : (
                  lines.map((line, index) => {
                    const calcLine = liveCalculation?.lines[index];
                    return (
                      <div
                        key={line.key}
                        className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900">
                              {line.medicine.brandName}{" "}
                              <span className="font-mono text-xs text-slate-500">
                                ({line.medicine.unitsPerStrip}/strip)
                              </span>
                            </p>
                            {calcLine && (
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-teal-800">
                                <span>
                                  Total Intake: <strong>{calcLine.totalReceivedUnits}</strong> units ·
                                  Landed Cost:{" "}
                                  <strong>₹{paiseToRupees(calcLine.landedUnitCostPaise)}/unit</strong>
                                </span>
                                <Badge variant={calcLine.eligibleForItc ? "secondary" : "warning"}>
                                  {calcLine.eligibleForItc ? "GSTR-2B ITC" : "Sample (No ITC)"}
                                </Badge>
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setLines((prev) => prev.filter((item) => item.key !== line.key))
                            }
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            aria-label={`Remove ${line.medicine.brandName}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-4">
                          <div className="space-y-1">
                            <Label>Batch No.</Label>
                            <Input
                              value={line.batchNumber}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((item) =>
                                    item.key === line.key
                                      ? { ...item, batchNumber: e.target.value }
                                      : item,
                                  ),
                                )
                              }
                              required
                            />
                          </div>
                          <div className="space-y-1">
                            <Label>Expiry Date</Label>
                            <Input
                              type="date"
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
                              required
                            />
                          </div>
                          <div className="space-y-1">
                            <Label>Paid Units (Base)</Label>
                            <Input
                              type="number"
                              min={0}
                              step={1}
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
                          </div>
                          <div className="space-y-1">
                            <Label>Free Units (Scheme)</Label>
                            <Input
                              type="number"
                              min={0}
                              step={1}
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
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-4">
                          <div className="space-y-1">
                            <Label>Invoice Cost (₹)</Label>
                            <Input
                              value={line.isSample ? "0.00" : line.totalInvoiceCost}
                              disabled={line.isSample}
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
                          </div>
                          <div className="space-y-1">
                            <Label>MRP / Strip (₹)</Label>
                            <Input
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
                          </div>
                          <div className="space-y-1">
                            <Label>GST %</Label>
                            <select
                              value={line.gstRate}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((item) =>
                                    item.key === line.key
                                      ? {
                                          ...item,
                                          gstRate: Number(e.target.value) as GstRatePercent,
                                        }
                                      : item,
                                  ),
                                )
                              }
                              className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                            >
                              <option value={0}>0%</option>
                              <option value={5}>5%</option>
                              <option value={12}>12%</option>
                              <option value={18}>18%</option>
                            </select>
                          </div>
                          <div className="space-y-1">
                            <Label>Rack Location</Label>
                            <Input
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
                          </div>
                        </div>

                        <label className="flex items-center gap-2 text-xs text-slate-700">
                          <input
                            type="checkbox"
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
                          <span>Doctor Sample Batch (`isSample = true`, excluded from ITC)</span>
                        </label>
                      </div>
                    );
                  })
                )}

                {liveCalculation && (
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm">
                    <div className="flex flex-wrap gap-4 text-slate-600">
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
                      <span>Round-off: ₹{paiseToRupees(liveCalculation.totals.roundOffPaise)}</span>
                    </div>
                    <div className="font-mono text-base font-bold text-slate-900">
                      Grand Total: ₹{paiseToRupees(liveCalculation.totals.grandTotalPaise)}
                    </div>
                  </div>
                )}

                <Button type="submit" disabled={submitting || lines.length === 0}>
                  <PackagePlus className="h-4 w-4" />
                  <span>{submitting ? "Posting GRN..." : "Post GRN & Update Batch Stock"}</span>
                </Button>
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
                      <div className="flex items-center justify-between gap-2">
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
                              })`,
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
      </div>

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
