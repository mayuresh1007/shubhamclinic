"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  IndianRupee,
  PackagePlus,
  RefreshCw,
  ShieldAlert,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatIstDate } from "@/lib/domain/ist-date";
import type { InventoryAlertsReport } from "@/lib/pharmacy/inventory-alerts";
import type {
  ExpiryRadarBatchRow,
  ExpiryRadarBucketKey,
  StockValuationAndRadarReport,
} from "@/lib/pharmacy/stock-valuation";
import { STOCK_ADJUSTMENT_REASONS } from "@/lib/validation/inventory";

interface AlertsApiResponse extends InventoryAlertsReport, StockValuationAndRadarReport {
  canRestock: boolean;
  canAdjust: boolean;
  canViewPurchaseRates: boolean;
}

const BUCKET_STYLES: Record<ExpiryRadarBucketKey, string> = {
  EXPIRED: "border-red-300 bg-red-50 text-red-900",
  D0_30: "border-orange-300 bg-orange-50 text-orange-900",
  D31_60: "border-amber-300 bg-amber-50 text-amber-900",
  D61_90: "border-yellow-300 bg-yellow-50 text-yellow-900",
};

export function AlertsWorkspace() {
  const [bucketFilter, setBucketFilter] = useState<ExpiryRadarBucketKey | "ALL">("ALL");
  const [data, setData] = useState<AlertsApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [adjustTarget, setAdjustTarget] = useState<ExpiryRadarBatchRow | null>(null);
  const [adjDelta, setAdjDelta] = useState("0");
  const [adjReason, setAdjReason] =
    useState<(typeof STOCK_ADJUSTMENT_REASONS)[number]>("EXPIRED_WRITEOFF");
  const [adjQuarantine, setAdjQuarantine] = useState<"NONE" | "QUARANTINE" | "RELEASE">("QUARANTINE");
  const [adjNotes, setAdjNotes] = useState("");
  const [adjSaving, setAdjSaving] = useState(false);

  const loadAlerts = useCallback(async (showSpin = false) => {
    if (showSpin) setRefreshing(true);
    setError(null);
    try {
      const [res] = await Promise.all([
        fetch("/api/pharmacy/alerts?nearExpiryDays=90"),
        showSpin ? new Promise((resolve) => setTimeout(resolve, 400)) : Promise.resolve(),
      ]);
      if (!res.ok) {
        const body = (await res.json()) as { error?: string };
        setError(body.error ?? "Failed to load inventory alerts.");
        return;
      }
      const payload = (await res.json()) as AlertsApiResponse;
      setData(payload);
    } catch {
      setError("Network error while loading inventory alerts.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  function openAdjustModal(batch: ExpiryRadarBatchRow) {
    setAdjustTarget(batch);
    setAdjDelta(batch.bucket === "EXPIRED" ? String(-batch.availableUnits) : "0");
    setAdjReason(batch.bucket === "EXPIRED" ? "EXPIRED_WRITEOFF" : "DAMAGE");
    setAdjQuarantine(batch.isQuarantined ? "RELEASE" : "QUARANTINE");
    setAdjNotes("");
  }

  async function handleAdjustmentSubmit(e: FormEvent) {
    e.preventDefault();
    if (!adjustTarget) return;
    setAdjSaving(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/pharmacy/adjustments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId: adjustTarget.batchId,
          deltaUnits: Number(adjDelta),
          reasonCode: adjReason,
          quarantineAction: adjQuarantine,
          notes: adjNotes,
        }),
      });
      const body = (await res.json()) as { error?: string; issues?: Array<{ message: string }> };
      if (!res.ok) {
        setError(body.issues?.[0]?.message ?? body.error ?? "Adjustment failed.");
        return;
      }
      setStatusMessage(
        `Updated batch ${adjustTarget.batchNumber} (${adjReason}, delta ${adjDelta}u).`,
      );
      setAdjustTarget(null);
      await loadAlerts(true);
      window.dispatchEvent(new CustomEvent("pharmacy-inventory-updated"));
    } finally {
      setAdjSaving(false);
    }
  }

  const visibleRadarBatches = (data?.expiryRadar.batches ?? []).filter(
    (b) => bucketFilter === "ALL" || b.bucket === bucketFilter,
  );

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <BellRing className="h-5 w-5 text-amber-600" />
            <span>Expiry Radar, Live Valuation &amp; Stock Alerts</span>
          </h1>
          <p className="text-xs text-slate-600">
            IST-accurate sellable counts (excludes expired, quarantined, and doctor-sample batches).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data?.canRestock && (
            <Link
              href="/pharmacy/opening-stock"
              className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Opening Stock
            </Link>
          )}
          {data?.canAdjust && (
            <Link
              href="/pharmacy/stock-audit"
              className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Rack Audit
            </Link>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={refreshing}
            onClick={() => void loadAlerts(true)}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-teal-700" : ""}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          {error}
        </div>
      )}
      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900" role="status">
          {statusMessage}
        </div>
      )}

      {/* Live Stock Valuation */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <IndianRupee className="h-4 w-4 text-teal-700" />
            <span>Live Stock Valuation</span>
          </CardTitle>
          <CardDescription>
            {data?.canViewPurchaseRates
              ? "Owner view: retail MRP vs. landed purchase cost & potential gross margin."
              : "Retail MRP value only. Wholesale purchase cost is restricted to OWNER."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs text-slate-500">Sellable Value (MRP)</p>
            <p className="font-mono text-xl font-bold text-slate-900">
              ₹{loading ? "--" : data?.valuation.sellableMrpValue ?? "0.00"}
            </p>
            <p className="text-[11px] text-slate-500">
              {data?.valuation.sellableUnits ?? 0} sellable units ({data?.valuation.sellableBatchCount ?? 0} batches)
            </p>
          </div>
          {data?.canViewPurchaseRates && (
            <>
              <div className="rounded-lg border border-teal-200 bg-teal-50/50 p-3">
                <p className="text-xs text-teal-800">Sellable Cost (Landed)</p>
                <p className="font-mono text-xl font-bold text-teal-900">
                  ₹{data.valuation.sellablePurchaseCostValue ?? "0.00"}
                </p>
                <p className="text-[11px] text-teal-700">Exact BigInt-paise basis</p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
                <p className="text-xs text-emerald-800">Potential Gross Margin</p>
                <p className="font-mono text-xl font-bold text-emerald-900">
                  ₹{data.valuation.potentialGrossMarginValue ?? "0.00"}
                </p>
                <p className="text-[11px] text-emerald-700">MRP minus landed cost</p>
              </div>
            </>
          )}
          <div className="rounded-lg border border-red-200 bg-red-50/50 p-3">
            <p className="text-xs text-red-800">Expired / Quarantined (MRP)</p>
            <p className="font-mono text-xl font-bold text-red-900">
              ₹{loading ? "--" : data?.valuation.quarantinedMrpValue ?? "0.00"}
            </p>
            <p className="text-[11px] text-red-700">
              {data?.valuation.quarantinedUnits ?? 0} units blocked
              {data?.canViewPurchaseRates && data.valuation.quarantinedPurchaseCostValue
                ? ` · Cost ₹${data.valuation.quarantinedPurchaseCostValue}`
                : ""}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Color-Coded 4-Bucket Expiry Radar */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-tour="alerts-expiry">
        {(data?.expiryRadar.buckets ?? []).map((b) => {
          const active = bucketFilter === b.bucket;
          return (
            <button
              key={b.bucket}
              type="button"
              onClick={() => setBucketFilter(active ? "ALL" : b.bucket)}
              className={`rounded-xl border p-4 text-left transition-all ${BUCKET_STYLES[b.bucket]} ${
                active ? "ring-2 ring-slate-900" : "hover:opacity-90"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide">{b.label}</span>
                <Badge variant="outline" className="bg-white/70 font-mono text-[10px]">
                  {b.batchCount} batch(es)
                </Badge>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold">{b.totalUnits} u</p>
              <p className="mt-0.5 font-mono text-xs">
                MRP ₹{b.mrpValue}
                {data?.canViewPurchaseRates && b.purchaseCostValue
                  ? ` · Cost ₹${b.purchaseCostValue}`
                  : ""}
              </p>
            </button>
          );
        })}
      </div>

      {/* Expiry Radar Batches Table */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarClock className="h-4 w-4 text-red-600" />
                <span>
                  Expiry Radar Batches ({visibleRadarBatches.length})
                  {bucketFilter !== "ALL" ? ` — Filtered: ${bucketFilter}` : ""}
                </span>
              </CardTitle>
              <CardDescription>
                Expired and quarantined batches are hard-blocked at POS checkout.
              </CardDescription>
            </div>
            {bucketFilter !== "ALL" && (
              <Button type="button" size="sm" variant="outline" onClick={() => setBucketFilter("ALL")}>
                Show All Buckets
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {visibleRadarBatches.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No expired or near-expiry batches within 90 days for this filter.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left uppercase text-slate-500">
                    <th className="py-2 pr-3">Bucket</th>
                    <th className="py-2 px-2">Medicine &amp; Batch</th>
                    <th className="py-2 px-2">Expiry (IST)</th>
                    <th className="py-2 px-2">Rack</th>
                    <th className="py-2 px-2 text-right">Units</th>
                    <th className="py-2 px-2 text-right">MRP Value</th>
                    {data?.canViewPurchaseRates && (
                      <th className="py-2 px-2 text-right">Cost Value</th>
                    )}
                    {data?.canAdjust && <th className="py-2 pl-2 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRadarBatches.map((b) => (
                    <tr key={b.batchId}>
                      <td className="py-2.5 pr-3">
                        <Badge
                          variant={b.bucket === "EXPIRED" || b.isQuarantined ? "destructive" : "warning"}
                          className="text-[10px]"
                        >
                          {b.bucket === "EXPIRED"
                            ? "EXPIRED"
                            : b.isQuarantined
                              ? "QUARANTINED"
                              : `${b.daysRemaining}d left`}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="font-semibold text-slate-900">
                          {b.brandName}{" "}
                          {b.isSample && (
                            <Badge variant="outline" className="ml-1 text-[10px]">
                              Sample
                            </Badge>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {b.batchNumber} · {b.skuCode}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 font-mono">{formatIstDate(b.expiryDate)}</td>
                      <td className="py-2.5 px-2 text-slate-600">{b.rackLocation ?? "—"}</td>
                      <td className="py-2.5 px-2 text-right font-mono font-semibold">
                        {b.availableUnits} u
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono">₹{b.mrpValue}</td>
                      {data?.canViewPurchaseRates && (
                        <td className="py-2.5 px-2 text-right font-mono text-teal-800">
                          ₹{b.purchaseCostValue ?? "0.00"}
                        </td>
                      )}
                      {data?.canAdjust && (
                        <td className="py-2.5 pl-2 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openAdjustModal(b)}
                          >
                            <ShieldAlert className="h-3 w-3" />
                            <span>Adjust</span>
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Low Stock & Out-of-Stock */}
      <Card data-tour="alerts-low-stock">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <span>Low-Stock &amp; Out-of-Stock Medicines ({data?.lowStockItems.length ?? 0})</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!data || data.lowStockItems.length === 0 ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-6 text-center text-sm font-medium text-emerald-800">
              All active medicines are above their reorder thresholds.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 px-3">Medicine / Salt</th>
                    <th className="py-2 px-3 text-right">Sellable</th>
                    <th className="py-2 px-3 text-right">Reorder Level</th>
                    <th className="py-2 px-3 text-right">Suggested</th>
                    {data.canRestock && <th className="py-2 pl-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.lowStockItems.map((item) => (
                    <tr key={item.medicineId}>
                      <td className="py-2.5 pr-3">
                        <Badge variant={item.status === "OUT_OF_STOCK" ? "destructive" : "warning"}>
                          {item.status === "OUT_OF_STOCK" ? "Out of Stock" : "Low Stock"}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{item.brandName}</div>
                        <div className="text-xs text-slate-500">
                          {item.genericName} · {item.skuCode}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold">
                        {item.sellableUnits} u
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                        {item.reorderLevelUnits} u
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs text-teal-800">
                        {item.suggestedRestockStrips} strips
                      </td>
                      {data.canRestock && (
                        <td className="py-2.5 pl-3 text-right">
                          <Link
                            href={`/pharmacy/grn?restock=${item.medicineId}&strips=${item.suggestedRestockStrips}`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-teal-700 px-3 text-xs font-medium text-white hover:bg-teal-800"
                          >
                            <PackagePlus className="h-3.5 w-3.5" />
                            <span>Restock</span>
                          </Link>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Inline Quarantine / Write-Off Modal */}
      {adjustTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3">
              <h2 className="text-sm font-bold text-slate-900">
                Adjust / Quarantine {adjustTarget.brandName} ({adjustTarget.batchNumber})
              </h2>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="rounded p-1 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAdjustmentSubmit} className="space-y-3 p-5 text-sm">
              <p className="text-xs text-slate-600">
                Available: <strong>{adjustTarget.availableUnits} u</strong> · Expiry:{" "}
                <strong>{formatIstDate(adjustTarget.expiryDate)}</strong>
              </p>
              <div className="space-y-1">
                <Label htmlFor="adj-reason">Mandatory Reason Code *</Label>
                <select
                  id="adj-reason"
                  value={adjReason}
                  onChange={(e) =>
                    setAdjReason(e.target.value as (typeof STOCK_ADJUSTMENT_REASONS)[number])
                  }
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
                >
                  {STOCK_ADJUSTMENT_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="adj-delta">Unit Delta (Int)</Label>
                  <Input
                    id="adj-delta"
                    type="number"
                    step={1}
                    value={adjDelta}
                    onChange={(e) => setAdjDelta(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="adj-quar">Quarantine</Label>
                  <select
                    id="adj-quar"
                    value={adjQuarantine}
                    onChange={(e) =>
                      setAdjQuarantine(e.target.value as "NONE" | "QUARANTINE" | "RELEASE")
                    }
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
                  >
                    <option value="QUARANTINE">Quarantine Batch</option>
                    <option value="NONE">No Change</option>
                    <option value="RELEASE">Release Quarantine</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="adj-notes">Notes (Optional)</Label>
                <Input
                  id="adj-notes"
                  value={adjNotes}
                  onChange={(e) => setAdjNotes(e.target.value)}
                  placeholder="e.g. Moved to expiry return carton"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                <Button type="button" variant="outline" onClick={() => setAdjustTarget(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={adjSaving}>
                  {adjSaving ? "Saving..." : "Apply Adjustment"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
