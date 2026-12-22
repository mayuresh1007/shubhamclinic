"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BellRing, CalendarClock, PackagePlus, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { InventoryAlertsReport } from "@/lib/pharmacy/inventory-alerts";

interface AlertsApiResponse extends InventoryAlertsReport {
  canRestock: boolean;
}

export function AlertsWorkspace() {
  const [nearExpiryDays, setNearExpiryDays] = useState(90);
  const [data, setData] = useState<AlertsApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAlerts = useCallback(
    async (windowDays: number, showSpin = false) => {
      if (showSpin) setRefreshing(true);
      setError(null);
      try {
        const [res] = await Promise.all([
          fetch(`/api/pharmacy/alerts?nearExpiryDays=${windowDays}`),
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
    },
    [],
  );

  useEffect(() => {
    void loadAlerts(nearExpiryDays);
  }, [loadAlerts, nearExpiryDays]);

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <BellRing className="h-5 w-5 text-amber-600" />
            <span>Inventory Low-Stock &amp; Expiry Alerts</span>
          </h1>
          <p className="text-xs text-slate-600">
            Counts only actively sellable base units (excludes expired batches and doctor samples).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="near-expiry-window" className="text-xs font-medium text-slate-600">
            Expiry Window:
          </label>
          <select
            id="near-expiry-window"
            value={nearExpiryDays}
            onChange={(e) => setNearExpiryDays(Number(e.target.value))}
            className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium"
          >
            <option value={30}>Next 30 days</option>
            <option value={60}>Next 60 days</option>
            <option value={90}>Next 90 days</option>
            <option value={180}>Next 180 days</option>
          </select>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={refreshing}
            onClick={() => void loadAlerts(nearExpiryDays, true)}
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

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Out of Stock (0 sellable units)</CardDescription>
            <CardTitle className="text-2xl text-red-700">
              {loading ? "--" : data?.summary.outOfStockCount ?? 0}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Low Stock (≤ Reorder Level)</CardDescription>
            <CardTitle className="text-2xl text-amber-700">
              {loading ? "--" : data?.summary.lowStockCount ?? 0}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Expired Quarantine Stock</CardDescription>
            <CardTitle className="text-2xl text-red-700">
              {loading ? "--" : data?.summary.expiredBatchCount ?? 0}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Near Expiry (≤ {nearExpiryDays} days)</CardDescription>
            <CardTitle className="text-2xl text-amber-700">
              {loading ? "--" : data?.summary.nearExpiryBatchCount ?? 0}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Low Stock & Out-of-Stock Section */}
      <Card data-tour="alerts-low-stock">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                <span>Low-Stock &amp; Out-of-Stock Medicines ({data?.lowStockItems.length ?? 0})</span>
              </CardTitle>
              <CardDescription>
                Triggered automatically whenever sellable non-expired units drop to or below{" "}
                <code>reorderLevelUnits</code>.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="py-6 text-center text-sm text-slate-500">Checking live batch stock...</p>
          ) : !data || data.lowStockItems.length === 0 ? (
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
                    <th className="py-2 px-3 text-right">Sellable Units</th>
                    <th className="py-2 px-3 text-right">Reorder Level</th>
                    <th className="py-2 px-3 text-right">Suggested Order</th>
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
                          {item.genericName} · {item.skuCode} · {item.packLabel}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                        {item.sellableUnits} u
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                        {item.reorderLevelUnits} u
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs text-teal-800">
                        {item.suggestedRestockStrips} strips ({item.suggestedRestockStrips * item.unitsPerStrip} u)
                      </td>
                      {data.canRestock && (
                        <td className="py-2.5 pl-3 text-right">
                          <Link
                            href={`/pharmacy/grn?restock=${item.medicineId}&strips=${item.suggestedRestockStrips}`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-teal-700 px-3 text-xs font-medium text-white hover:bg-teal-800"
                          >
                            <PackagePlus className="h-3.5 w-3.5" />
                            <span>Restock in GRN</span>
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

      {/* Expired & Near-Expiry Batches */}
      <Card data-tour="alerts-expiry">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarClock className="h-4 w-4 text-red-600" />
            <span>
              Expired Quarantine &amp; Near-Expiry Batches (
              {(data?.expiredBatches.length ?? 0) + (data?.nearExpiryBatches.length ?? 0)})
            </span>
          </CardTitle>
          <CardDescription>
            Expired batches are hard-blocked at POS checkout; remove them from active shelves to
            quarantine.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!data || (data.expiredBatches.length === 0 && data.nearExpiryBatches.length === 0) ? (
            <p className="py-4 text-center text-sm text-slate-500">
              No expired or near-expiry batches within the selected {nearExpiryDays}-day window.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                    <th className="py-2 pr-3">Alert</th>
                    <th className="py-2 px-3">Medicine &amp; Batch</th>
                    <th className="py-2 px-3">Expiry Date</th>
                    <th className="py-2 px-3">Rack</th>
                    <th className="py-2 pl-3 text-right">Units Remaining</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...data.expiredBatches, ...data.nearExpiryBatches].map((b) => (
                    <tr key={b.batchId}>
                      <td className="py-2.5 pr-3">
                        <Badge variant={b.status === "EXPIRED_QUARANTINE" ? "destructive" : "warning"}>
                          {b.status === "EXPIRED_QUARANTINE"
                            ? "EXPIRED BLOCKED"
                            : `Expires in ${b.daysRemaining}d`}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">
                          {b.brandName}{" "}
                          {b.isSample && (
                            <Badge variant="outline" className="ml-1 text-[10px]">
                              Sample
                            </Badge>
                          )}
                        </div>
                        <div className="font-mono text-xs text-slate-500">
                          {b.batchNumber} · {b.skuCode}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs">
                        {new Date(b.expiryDate).toLocaleDateString("en-IN")}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600">
                        {b.rackLocation ?? "--"}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono font-semibold">
                        {b.availableUnits} u
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
