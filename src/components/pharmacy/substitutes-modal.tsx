"use client";

import { useEffect, useState } from "react";
import { ArrowLeftRight, MapPin, Plus, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatIstDate } from "@/lib/domain/ist-date";
import type { RankedSubstituteItem } from "@/lib/pharmacy/substitutes";

interface SubstitutesApiResponse {
  source: {
    id: string;
    brandName: string;
    genericName: string;
    composition: string;
  };
  saltKey: string;
  substitutes: RankedSubstituteItem[];
  canViewMargins: boolean;
}

export function SubstitutesModal({
  open,
  medicineId,
  medicineLabel,
  mode,
  onClose,
  onSelectSubstitute,
}: {
  open: boolean;
  medicineId: string | null;
  medicineLabel: string;
  mode: "add" | "swap";
  onClose: () => void;
  onSelectSubstitute: (sub: RankedSubstituteItem) => void;
}) {
  const [data, setData] = useState<SubstitutesApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !medicineId) return;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const res = await fetch(
          `/api/pharmacy/substitutes?medicineId=${encodeURIComponent(medicineId)}`,
        );
        const body = (await res.json()) as SubstitutesApiResponse & { error?: string };
        if (!res.ok) {
          setError(body.error ?? "Failed to find substitutes.");
          return;
        }
        setData(body);
      } catch {
        setError("Network error while looking up substitutes.");
      } finally {
        setLoading(false);
      }
    })();
  }, [open, medicineId]);

  if (!open || !medicineId) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="substitutes-modal-title"
    >
      <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-200 bg-teal-50 px-5 py-3.5">
          <div>
            <h2 id="substitutes-modal-title" className="flex items-center gap-2 text-base font-bold text-slate-900">
              <ArrowLeftRight className="h-4 w-4 text-teal-700" />
              <span>Same-Salt Substitutes for {medicineLabel}</span>
            </h2>
            {data?.source && (
              <p className="mt-0.5 text-xs text-teal-900">
                {data.source.composition} · Key: <code className="font-mono">{data.saltKey}</code>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-500 hover:bg-teal-100 hover:text-slate-900"
            aria-label="Close substitutes modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          {loading ? (
            <p className="py-8 text-center text-sm text-slate-500">Searching in-stock alternatives...</p>
          ) : error ? (
            <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
              {error}
            </p>
          ) : !data || data.substitutes.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 py-8 text-center text-sm text-slate-500">
              No other in-stock, non-expired brands with the exact same salt &amp; strength found.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.substitutes.map((sub) => (
                <div key={sub.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-900">{sub.brandName}</span>
                      <Badge variant={sub.scheduleType === "H1" ? "warning" : "outline"} className="text-[10px]">
                        {sub.scheduleType}
                      </Badge>
                      {sub.rackLocation && (
                        <Badge variant="secondary" className="gap-0.5 font-mono text-[10px]">
                          <MapPin className="h-2.5 w-2.5" />
                          {sub.rackLocation}
                        </Badge>
                      )}
                      {data.canViewMargins && sub.marginPct !== undefined && (
                        <Badge variant="outline" className="text-[10px] text-emerald-800 border-emerald-300 bg-emerald-50">
                          {sub.marginPct.toFixed(1)}% Mgn
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {sub.manufacturer} · {sub.packLabel} · Batch {sub.batchNumber} (Exp {formatIstDate(sub.expiryDate)})
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right font-mono text-xs">
                      <div className="font-bold text-slate-900">₹{sub.unitMrp}/u</div>
                      <div className="text-[11px] text-slate-500">
                        ₹{sub.mrpPerStrip}/str · {sub.sellableUnits}u
                      </div>
                    </div>
                    <Button type="button" size="sm" onClick={() => onSelectSubstitute(sub)}>
                      {mode === "swap" ? <ArrowLeftRight className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                      <span>{mode === "swap" ? "Swap" : "Add"}</span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
