"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, ClipboardList, History, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatIstDate, formatIstDateTime } from "@/lib/domain/ist-date";
import { STOCK_ADJUSTMENT_REASONS } from "@/lib/validation/inventory";

interface AuditSessionSummary {
  id: string;
  auditNumber: string;
  rackFilter: string;
  status: "OPEN" | "COMPLETED" | "CANCELLED";
  notes: string | null;
  lineCount: number;
  createdByName: string;
  completedAt: string | null;
  createdAt: string;
}

interface AuditLineDetail {
  id: string;
  medicineName: string;
  skuCode: string;
  unitsPerStrip: number;
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  rackLocation: string | null;
  systemUnits: number;
  currentLiveUnits: number;
  countedUnits: number;
  varianceUnits: number;
  reasonCode: string | null;
  notes: string | null;
}

interface AuditSessionDetail {
  id: string;
  auditNumber: string;
  rackFilter: string;
  status: "OPEN" | "COMPLETED" | "CANCELLED";
  notes: string | null;
  lines: AuditLineDetail[];
}

interface AdjustmentHistoryRow {
  id: string;
  medicineName: string;
  batchNumber: string;
  rackLocation: string | null;
  deltaUnits: number;
  unitsBefore: number;
  unitsAfter: number;
  reasonCode: string;
  notes: string | null;
  adjustedByName: string;
  createdAt: string;
}

export function StockAuditWorkspace() {
  const [tab, setTab] = useState<"audit" | "ledger">("audit");
  const [sessions, setSessions] = useState<AuditSessionSummary[]>([]);
  const [racks, setRacks] = useState<string[]>([]);
  const [selectedRack, setSelectedRack] = useState("ALL");
  const [auditNotes, setAuditNotes] = useState("");
  const [activeSession, setActiveSession] = useState<AuditSessionDetail | null>(null);
  const [adjustments, setAdjustments] = useState<AdjustmentHistoryRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    const res = await fetch("/api/pharmacy/stock-audit");
    if (res.ok) {
      const data = (await res.json()) as {
        sessions: AuditSessionSummary[];
        racks: string[];
      };
      setSessions(data.sessions);
      setRacks(data.racks);
    }
  }, []);

  const loadLedger = useCallback(async () => {
    const res = await fetch("/api/pharmacy/adjustments?limit=80");
    if (res.ok) {
      const data = (await res.json()) as { adjustments: AdjustmentHistoryRow[] };
      setAdjustments(data.adjustments);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
    void loadLedger();
  }, [loadSessions, loadLedger]);

  async function openSession(id: string) {
    setError(null);
    const res = await fetch(`/api/pharmacy/stock-audit/${id}`);
    const data = (await res.json()) as { error?: string; session?: AuditSessionDetail };
    if (!res.ok || !data.session) {
      setError(data.error ?? "Could not load audit session.");
      return;
    }
    setActiveSession(data.session);
  }

  async function handleStartSession(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setStatus(null);
    setBusy(true);
    try {
      const res = await fetch("/api/pharmacy/stock-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rackFilter: selectedRack, notes: auditNotes }),
      });
      const data = (await res.json()) as {
        error?: string;
        session?: { id: string; auditNumber: string };
      };
      if (!res.ok || !data.session) {
        setError(data.error ?? "Could not start audit session.");
        return;
      }
      setAuditNotes("");
      setStatus(`Started physical count ${data.session.auditNumber} for rack ${selectedRack}.`);
      await loadSessions();
      await openSession(data.session.id);
    } finally {
      setBusy(false);
    }
  }

  async function submitAuditAction(action: "SAVE_COUNTS" | "COMPLETE" | "CANCEL") {
    if (!activeSession) return;
    setError(null);
    setStatus(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/pharmacy/stock-audit/${activeSession.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          lines: activeSession.lines.map((l) => ({
            lineId: l.id,
            countedUnits: l.countedUnits,
            reasonCode: (l.reasonCode as (typeof STOCK_ADJUSTMENT_REASONS)[number]) || undefined,
            notes: l.notes ?? "",
          })),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        result?: { status: string; adjustedLines: number };
      };
      if (!res.ok) {
        setError(data.error ?? "Failed to update audit.");
        return;
      }
      setStatus(
        action === "COMPLETE"
          ? `Completed ${activeSession.auditNumber} (${data.result?.adjustedLines ?? 0} variance adjustments posted).`
          : action === "CANCEL"
            ? `Cancelled ${activeSession.auditNumber}.`
            : "Saved draft physical counts.",
      );
      await Promise.all([loadSessions(), loadLedger(), openSession(activeSession.id)]);
      window.dispatchEvent(new CustomEvent("pharmacy-inventory-updated"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <ClipboardList className="h-5 w-5 text-teal-700" />
            <span>Rack-by-Rack Stock Audit &amp; Adjustment Ledger</span>
          </h1>
          <p className="text-xs text-slate-600">
            Count shelves physically, review live variance against integer base-unit stock, and
            commit reason-coded adjustments to <code>audit_logs</code>.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={tab === "audit" ? "default" : "outline"}
            onClick={() => setTab("audit")}
          >
            Physical Audits
          </Button>
          <Button
            type="button"
            size="sm"
            variant={tab === "ledger" ? "default" : "outline"}
            onClick={() => setTab("ledger")}
          >
            <History className="h-3.5 w-3.5" />
            <span>Adjustment Ledger ({adjustments.length})</span>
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

      {tab === "audit" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Start Rack Audit</CardTitle>
                <CardDescription>Snapshot current system units for counting.</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleStartSession} className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="audit-rack">Rack Location</Label>
                    <select
                      id="audit-rack"
                      value={selectedRack}
                      onChange={(e) => setSelectedRack(e.target.value)}
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                    >
                      <option value="ALL">All Racks</option>
                      {racks.map((r) => (
                        <option key={r} value={r}>
                          Rack {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="audit-notes">Notes (Optional)</Label>
                    <Input
                      id="audit-notes"
                      value={auditNotes}
                      onChange={(e) => setAuditNotes(e.target.value)}
                      placeholder="e.g. Monthly Sunday shelf count"
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={busy}>
                    <Plus className="h-4 w-4" />
                    <span>Start Counting Session</span>
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Recent Sessions ({sessions.length})</CardTitle>
              </CardHeader>
              <CardContent className="divide-y divide-slate-100">
                {sessions.length === 0 ? (
                  <p className="py-4 text-xs text-slate-500">No physical audits started yet.</p>
                ) : (
                  sessions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => void openSession(s.id)}
                      className={`w-full py-2.5 text-left text-xs transition-colors hover:bg-slate-50 ${
                        activeSession?.id === s.id ? "bg-teal-50 px-2 rounded" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-900">
                          {s.auditNumber}
                        </span>
                        <Badge
                          variant={
                            s.status === "COMPLETED"
                              ? "secondary"
                              : s.status === "OPEN"
                                ? "warning"
                                : "outline"
                          }
                          className="text-[10px]"
                        >
                          {s.status}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-slate-500">
                        Rack {s.rackFilter} · {s.lineCount} batch(es) · {formatIstDate(s.createdAt)}
                      </p>
                    </button>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <Card className="lg:col-span-8">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    {activeSession
                      ? `${activeSession.auditNumber} — Rack ${activeSession.rackFilter}`
                      : "Select or Start an Audit Session"}
                  </CardTitle>
                  <CardDescription>
                    Enter actual integer base units counted on the shelf. Variances post to{" "}
                    <code>stock_adjustments</code>.
                  </CardDescription>
                </div>
                {activeSession && (
                  <Badge variant={activeSession.status === "OPEN" ? "warning" : "secondary"}>
                    {activeSession.status}
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {!activeSession ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  Start a rack audit on the left or pick an existing session to enter physical counts.
                </p>
              ) : (
                <>
                  <div className="max-h-[480px] overflow-auto">
                    <table className="w-full border-collapse text-xs">
                      <thead className="sticky top-0 bg-white">
                        <tr className="border-b border-slate-200 text-left uppercase text-slate-500">
                          <th className="py-2 pr-2">Medicine / Batch</th>
                          <th className="py-2 px-2">Rack</th>
                          <th className="py-2 px-2 text-right">System</th>
                          <th className="py-2 px-2 text-right">Counted</th>
                          <th className="py-2 px-2 text-right">Variance</th>
                          <th className="py-2 pl-2">Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeSession.lines.map((line) => {
                          const variance = line.countedUnits - line.systemUnits;
                          const editable = activeSession.status === "OPEN";
                          return (
                            <tr key={line.id}>
                              <td className="py-2 pr-2">
                                <div className="font-semibold text-slate-900">
                                  {line.medicineName}
                                </div>
                                <div className="font-mono text-[11px] text-slate-500">
                                  {line.batchNumber} · Exp {formatIstDate(line.expiryDate)}
                                </div>
                              </td>
                              <td className="py-2 px-2 font-mono">{line.rackLocation ?? "—"}</td>
                              <td className="py-2 px-2 text-right font-mono">{line.systemUnits} u</td>
                              <td className="py-2 px-2 text-right">
                                <Input
                                  type="number"
                                  min={0}
                                  step={1}
                                  disabled={!editable}
                                  className="ml-auto h-8 w-20 text-right font-mono text-xs"
                                  value={line.countedUnits}
                                  onChange={(e) => {
                                    const next = Math.max(0, Math.floor(Number(e.target.value) || 0));
                                    setActiveSession((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            lines: prev.lines.map((l) =>
                                              l.id === line.id ? { ...l, countedUnits: next } : l,
                                            ),
                                          }
                                        : null,
                                    );
                                  }}
                                />
                              </td>
                              <td
                                className={`py-2 px-2 text-right font-mono font-bold ${
                                  variance > 0
                                    ? "text-emerald-700"
                                    : variance < 0
                                      ? "text-red-700"
                                      : "text-slate-400"
                                }`}
                              >
                                {variance > 0 ? `+${variance}` : variance}
                              </td>
                              <td className="py-2 pl-2">
                                {variance !== 0 ? (
                                  <select
                                    disabled={!editable}
                                    value={
                                      line.reasonCode ??
                                      (variance > 0 ? "AUDIT_SURPLUS" : "AUDIT_SHORTAGE")
                                    }
                                    onChange={(e) =>
                                      setActiveSession((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              lines: prev.lines.map((l) =>
                                                l.id === line.id
                                                  ? { ...l, reasonCode: e.target.value }
                                                  : l,
                                              ),
                                            }
                                          : null,
                                      )
                                    }
                                    className="h-8 rounded border border-slate-300 bg-white px-1 text-[11px]"
                                  >
                                    {STOCK_ADJUSTMENT_REASONS.map((reason) => (
                                      <option key={reason} value={reason}>
                                        {reason}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span className="text-slate-400">Match</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {activeSession.status === "OPEN" && (
                    <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-3">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void submitAuditAction("CANCEL")}
                      >
                        Cancel Audit
                      </Button>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void submitAuditAction("SAVE_COUNTS")}
                        >
                          Save Draft Counts
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          onClick={() => void submitAuditAction("COMPLETE")}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>Complete &amp; Apply Adjustments</span>
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Append-Only Stock Adjustment Ledger</CardTitle>
            <CardDescription>
              Every opening-stock import, damage write-off, quarantine, and rack audit variance.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {adjustments.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">No adjustments recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-left uppercase text-slate-500">
                      <th className="py-2 pr-3">IST Time</th>
                      <th className="py-2 px-2">Medicine &amp; Batch</th>
                      <th className="py-2 px-2">Reason</th>
                      <th className="py-2 px-2 text-right">Before → After</th>
                      <th className="py-2 px-2 text-right">Delta</th>
                      <th className="py-2 pl-2">By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {adjustments.map((a) => (
                      <tr key={a.id}>
                        <td className="whitespace-nowrap py-2 pr-3 font-mono text-slate-500">
                          {formatIstDateTime(a.createdAt)}
                        </td>
                        <td className="py-2 px-2">
                          <div className="font-semibold text-slate-900">{a.medicineName}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {a.batchNumber} {a.rackLocation ? `· Rack ${a.rackLocation}` : ""}
                          </div>
                        </td>
                        <td className="py-2 px-2">
                          <Badge variant="outline" className="text-[10px]">
                            {a.reasonCode}
                          </Badge>
                          {a.notes && <div className="mt-0.5 text-[11px] text-slate-500">{a.notes}</div>}
                        </td>
                        <td className="py-2 px-2 text-right font-mono">
                          {a.unitsBefore} → {a.unitsAfter} u
                        </td>
                        <td
                          className={`py-2 px-2 text-right font-mono font-bold ${
                            a.deltaUnits > 0
                              ? "text-emerald-700"
                              : a.deltaUnits < 0
                                ? "text-red-700"
                                : "text-slate-500"
                          }`}
                        >
                          {a.deltaUnits > 0 ? `+${a.deltaUnits}` : a.deltaUnits}
                        </td>
                        <td className="py-2 pl-2 text-slate-600">{a.adjustedByName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </main>
  );
}
