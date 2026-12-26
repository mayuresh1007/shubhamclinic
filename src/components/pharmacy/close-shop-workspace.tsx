"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarCheck2,
  CheckCircle2,
  ClipboardList,
  Lock,
  TrendingUp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { paiseToRupees, rupeesToPaise } from "@/lib/domain/billing-math";
import { formatIstDateTime, getIstDateString } from "@/lib/domain/ist-date";

interface ClosingSummary {
  invoiceCount: number;
  returnCount: number;
  salesTotal: string;
  returnsTotal: string;
  expectedCash: string;
  expectedUpi: string;
  expectedCard: string;
  expectedCredit: string;
  expensesAmount: string;
  cogsTotal?: string;
  grossProfit?: string;
  netProfit?: string;
}

interface ClosingRecord extends ClosingSummary {
  id: string;
  closingDate: string;
  actualCash: string;
  cashVariance: string;
  expensesNote: string | null;
  pendingShortbookCount: number;
  nearExpiryCount: number;
  expiredCount: number;
  notes: string | null;
  closedAt: string;
  closedBy: { fullName: string; role: string } | null;
}

interface DailyClosingResponse {
  date: string;
  canViewProfit: boolean;
  summary: ClosingSummary;
  actions: {
    expiredCount: number;
    nearExpiryCount: number;
    lowStockCount: number;
    nearExpiryWindowDays: number;
  };
  existingClosing: ClosingRecord | null;
  history: ClosingRecord[];
}

function safeRupees(raw: string): bigint {
  const cleaned = raw.trim();
  if (!cleaned) return 0n;
  try {
    return rupeesToPaise(cleaned);
  } catch {
    return 0n;
  }
}

export function CloseShopWorkspace() {
  const [date, setDate] = useState(() => getIstDateString());
  const [data, setData] = useState<DailyClosingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [actualCash, setActualCash] = useState("");
  const [expensesAmount, setExpensesAmount] = useState("0");
  const [expensesNote, setExpensesNote] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadDay = useCallback(async (targetDate: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/pharmacy/daily-closing?date=${encodeURIComponent(targetDate)}`);
      const payload = (await res.json()) as DailyClosingResponse & { error?: string };
      if (!res.ok) {
        setError(payload.error ?? "Failed to load daily closing summary.");
        return;
      }
      setData(payload);
      if (!payload.existingClosing) {
        setActualCash(payload.summary.expectedCash);
      }
    } catch {
      setError("Network error while loading daily closing dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDay(date);
  }, [date, loadDay]);

  const liveCashVariancePaise = useMemo(() => {
    if (!data) return 0n;
    return safeRupees(actualCash) - safeRupees(data.summary.expectedCash);
  }, [actualCash, data]);

  const liveNetProfitPaise = useMemo(() => {
    if (!data?.canViewProfit || !data.summary.grossProfit) return null;
    return safeRupees(data.summary.grossProfit) - safeRupees(expensesAmount);
  }, [data, expensesAmount]);

  async function handleSubmitClosing(e: FormEvent) {
    e.preventDefault();
    if (!data) return;
    setError(null);
    setStatusMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/pharmacy/daily-closing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          closingDate: date,
          actualCash: paiseToRupees(safeRupees(actualCash)),
          expensesAmount: paiseToRupees(safeRupees(expensesAmount)),
          expensesNote: expensesNote.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(payload.error ?? "Failed to submit daily closing.");
        return;
      }
      setStatusMsg(`Day ${date} closed and logged to audit trail.`);
      await loadDay(date);
    } catch {
      setError("Network error while submitting daily closing.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <CalendarCheck2 className="h-5 w-5 text-teal-700" />
            <span>Close Shop — 2-Minute Daily Dashboard</span>
          </h1>
          <p className="text-xs text-slate-600">
            IST day-end reconciliation (00:00–23:59 IST), cash drawer variance, and tomorrow&apos;s
            action checklist.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="closing-date" className="text-xs text-slate-600">
            IST Date
          </Label>
          <Input
            id="closing-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-8 w-40 text-xs"
          />
        </div>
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

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-700" />
          <span>{statusMsg}</span>
        </div>
      )}

      {loading || !data ? (
        <p className="py-12 text-center text-sm text-slate-500">Loading IST closing metrics...</p>
      ) : (
        <>
          {/* KPI Row */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Sales ({data.summary.invoiceCount} bills)</CardDescription>
                <CardTitle className="font-mono text-2xl">₹{data.summary.salesTotal}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-slate-500">
                Returns ({data.summary.returnCount}): -₹{data.summary.returnsTotal}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Expected Cash in Drawer</CardDescription>
                <CardTitle className="font-mono text-2xl text-teal-800">
                  ₹{data.summary.expectedCash}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-slate-500">Net of cash refunds</CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>UPI &amp; Card Collected</CardDescription>
                <CardTitle className="font-mono text-xl">
                  ₹{data.summary.expectedUpi} / ₹{data.summary.expectedCard}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-slate-500">
                Credit / Udhaar: ₹{data.summary.expectedCredit}
              </CardContent>
            </Card>
            {data.canViewProfit ? (
              <Card className="border-emerald-200 bg-emerald-50/40">
                <CardHeader className="pb-1">
                  <CardDescription className="flex items-center gap-1 text-emerald-900">
                    <TrendingUp className="h-3.5 w-3.5" />
                    <span>Gross Profit (Owner Only)</span>
                  </CardDescription>
                  <CardTitle className="font-mono text-2xl text-emerald-800">
                    ₹{data.summary.grossProfit ?? "0.00"}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-emerald-900">
                  COGS: ₹{data.summary.cogsTotal ?? "0.00"}
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardHeader className="pb-1">
                  <CardDescription>Profit / Margin</CardDescription>
                  <CardTitle className="flex items-center gap-1.5 text-base text-slate-500">
                    <Lock className="h-4 w-4" />
                    <span>Owner Only</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-slate-500">
                  Purchase cost &amp; profit are restricted to Store Owner.
                </CardContent>
              </Card>
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Closing Form */}
            <Card className="lg:col-span-7">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">
                    Cash Drawer Count &amp; Day Closing ({data.date})
                  </CardTitle>
                  {data.existingClosing && (
                    <Badge className="bg-emerald-100 text-emerald-900">Closed &amp; Locked</Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {data.existingClosing ? (
                  <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 text-sm">
                    <div className="grid gap-2 sm:grid-cols-3">
                      <div>
                        <p className="text-xs text-slate-600">Expected Cash</p>
                        <p className="font-mono font-semibold">
                          ₹{data.existingClosing.expectedCash}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-600">Actual Counted</p>
                        <p className="font-mono font-semibold">
                          ₹{data.existingClosing.actualCash}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-600">Cash Variance</p>
                        <p
                          className={`font-mono font-bold ${
                            Number(data.existingClosing.cashVariance) === 0
                              ? "text-emerald-700"
                              : "text-red-700"
                          }`}
                        >
                          ₹{data.existingClosing.cashVariance}
                        </p>
                      </div>
                    </div>
                    {data.canViewProfit && (
                      <div className="grid gap-2 border-t border-emerald-200 pt-2 sm:grid-cols-3 text-xs">
                        <div>
                          <span className="text-slate-600">COGS:</span>{" "}
                          <span className="font-mono font-semibold">
                            ₹{data.existingClosing.cogsTotal}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-600">Expenses:</span>{" "}
                          <span className="font-mono font-semibold">
                            ₹{data.existingClosing.expensesAmount}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-600">Net Profit:</span>{" "}
                          <span className="font-mono font-bold text-emerald-800">
                            ₹{data.existingClosing.netProfit}
                          </span>
                        </div>
                      </div>
                    )}
                    <p className="text-xs text-slate-600">
                      Closed by {data.existingClosing.closedBy?.fullName ?? "Staff"} on{" "}
                      {formatIstDateTime(data.existingClosing.closedAt)} IST
                      {data.existingClosing.notes ? ` · Note: ${data.existingClosing.notes}` : ""}
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitClosing} className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label htmlFor="close-actual-cash">Actual Cash Counted (₹) *</Label>
                        <Input
                          id="close-actual-cash"
                          value={actualCash}
                          onChange={(e) => setActualCash(e.target.value)}
                          required
                          className="font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="close-expenses">Petty Cash / Daily Expenses (₹)</Label>
                        <Input
                          id="close-expenses"
                          value={expensesAmount}
                          onChange={(e) => setExpensesAmount(e.target.value)}
                          className="font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label htmlFor="close-expenses-note">Expense Note (Optional)</Label>
                        <Input
                          id="close-expenses-note"
                          value={expensesNote}
                          onChange={(e) => setExpensesNote(e.target.value)}
                          placeholder="e.g. Carry bags, tea, courier"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="close-notes">Closing Notes (Optional)</Label>
                        <Input
                          id="close-notes"
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="e.g. Drawer handed over smoothly"
                        />
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
                      <div className="flex justify-between">
                        <span className="text-slate-600">Drawer Cash Variance (Actual − Expected)</span>
                        <span
                          className={`font-mono font-bold ${
                            liveCashVariancePaise === 0n
                              ? "text-emerald-700"
                              : liveCashVariancePaise < 0n
                                ? "text-red-700"
                                : "text-amber-700"
                          }`}
                        >
                          ₹{paiseToRupees(liveCashVariancePaise)}
                        </span>
                      </div>
                      {liveNetProfitPaise !== null && (
                        <div className="mt-1 flex justify-between border-t border-slate-200 pt-1 text-xs">
                          <span className="text-emerald-900">Estimated Net Profit (Owner)</span>
                          <span className="font-mono font-bold text-emerald-800">
                            ₹{paiseToRupees(liveNetProfitPaise)}
                          </span>
                        </div>
                      )}
                    </div>

                    <Button type="submit" disabled={submitting} className="w-full" size="lg">
                      <CalendarCheck2 className="h-4 w-4" />
                      <span>{submitting ? "Closing Shop..." : `Close Shop for ${data.date}`}</span>
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>

            {/* Tomorrow's Action Checklist */}
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ClipboardList className="h-4 w-4 text-teal-700" />
                  <span>Tomorrow&apos;s Action Checklist</span>
                </CardTitle>
                <CardDescription>Live store exceptions to review first thing tomorrow.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <Link
                  href="/pharmacy/alerts"
                  className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 hover:bg-red-100"
                >
                  <div>
                    <p className="font-semibold text-red-900">Expired Batches (Blocked)</p>
                    <p className="text-xs text-red-800">Quarantine or return to distributor</p>
                  </div>
                  <Badge variant="destructive">{data.actions.expiredCount}</Badge>
                </Link>
                <Link
                  href="/pharmacy/alerts"
                  className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 hover:bg-amber-100"
                >
                  <div>
                    <p className="font-semibold text-amber-900">
                      Near-Expiry ({data.actions.nearExpiryWindowDays} days)
                    </p>
                    <p className="text-xs text-amber-800">Push via FEFO or plan return memo</p>
                  </div>
                  <Badge variant="warning">{data.actions.nearExpiryCount}</Badge>
                </Link>
                <Link
                  href="/pharmacy/alerts"
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 hover:bg-slate-100"
                >
                  <div>
                    <p className="font-semibold text-slate-900">Low / Out-of-Stock Items</p>
                    <p className="text-xs text-slate-600">Reorder on distributor GRN tomorrow</p>
                  </div>
                  <Badge variant="secondary">{data.actions.lowStockCount}</Badge>
                </Link>
              </CardContent>
            </Card>
          </div>

          {/* Closing History */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Recent Daily Closings (Last 14 Days)</CardTitle>
            </CardHeader>
            <CardContent>
              {data.history.length === 0 ? (
                <p className="py-4 text-xs text-slate-500">No daily closings submitted yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-left uppercase text-slate-500">
                        <th className="py-2 pr-2">Date</th>
                        <th className="py-2 px-2 text-right">Bills</th>
                        <th className="py-2 px-2 text-right">Sales</th>
                        <th className="py-2 px-2 text-right">Exp Cash</th>
                        <th className="py-2 px-2 text-right">Act Cash</th>
                        <th className="py-2 px-2 text-right">Variance</th>
                        {data.canViewProfit && (
                          <th className="py-2 px-2 text-right">Net Profit</th>
                        )}
                        <th className="py-2 pl-2">Closed By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.history.map((row) => (
                        <tr key={row.id}>
                          <td className="py-2 pr-2 font-mono font-semibold">{row.closingDate}</td>
                          <td className="py-2 px-2 text-right font-mono">{row.invoiceCount}</td>
                          <td className="py-2 px-2 text-right font-mono">₹{row.salesTotal}</td>
                          <td className="py-2 px-2 text-right font-mono">₹{row.expectedCash}</td>
                          <td className="py-2 px-2 text-right font-mono">₹{row.actualCash}</td>
                          <td
                            className={`py-2 px-2 text-right font-mono font-semibold ${
                              Number(row.cashVariance) === 0
                                ? "text-emerald-700"
                                : "text-red-700"
                            }`}
                          >
                            ₹{row.cashVariance}
                          </td>
                          {data.canViewProfit && (
                            <td className="py-2 px-2 text-right font-mono font-semibold text-emerald-800">
                              ₹{row.netProfit ?? "0.00"}
                            </td>
                          )}
                          <td className="py-2 pl-2 text-slate-600">
                            {row.closedBy?.fullName ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
