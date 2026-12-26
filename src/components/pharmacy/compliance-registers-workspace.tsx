"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, ExternalLink, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatIstDateTime, getIstDateString } from "@/lib/domain/ist-date";

interface RegisterRecord {
  id: string;
  patientName: string;
  patientAge: number;
  patientAddress: string;
  patientIdProofType?: string;
  patientIdProofLast4?: string;
  duplicateRxRetained?: boolean;
  doctorName: string;
  doctorQualification: string;
  doctorRegNo: string;
  medicineName: string;
  batchNumber: string;
  dispensedQtyUnits: number;
  dispensedAt: string;
  prescriptionImageUrl: string | null;
  prescriptionDocumentId: string | null;
  salesInvoice: { id: string; invoiceNumber: string };
  recordedBy: { fullName: string };
}

interface PaginationState {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  from: string;
  to: string;
}

function defaultFromThreeYearsAgo(): string {
  const today = getIstDateString();
  const [y, m, d] = today.split("-").map(Number);
  return `${String((y ?? 2026) - 3).padStart(4, "0")}-${String(m ?? 1).padStart(2, "0")}-${String(d ?? 1).padStart(2, "0")}`;
}

export function ComplianceRegistersWorkspace() {
  const [tab, setTab] = useState<"H1" | "X">("H1");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState(() => defaultFromThreeYearsAgo());
  const [to, setTo] = useState(() => getIstDateString());
  const [page, setPage] = useState(1);

  const [records, setRecords] = useState<RegisterRecord[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({
    page: 1,
    pageSize: 50,
    total: 0,
    totalPages: 1,
    from: defaultFromThreeYearsAgo(),
    to: getIstDateString(),
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const endpoint = tab === "H1" ? "/api/pharmacy/h1-register" : "/api/pharmacy/x-register";

  const fetchRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        from,
        to,
        page: String(page),
        pageSize: "50",
      });
      if (q.trim()) params.set("q", q.trim());

      const res = await fetch(`${endpoint}?${params.toString()}`);
      const data = (await res.json()) as {
        error?: string;
        records?: RegisterRecord[];
        pagination?: PaginationState;
      };
      if (!res.ok) {
        setError(data.error ?? "Failed to load compliance register.");
        return;
      }
      setRecords(data.records ?? []);
      if (data.pagination) setPagination(data.pagination);
    } catch {
      setError("Network error while loading compliance register.");
    } finally {
      setLoading(false);
    }
  }, [endpoint, from, page, q, to]);

  useEffect(() => {
    void fetchRecords();
  }, [fetchRecords]);

  function buildCsvHref(): string {
    const params = new URLSearchParams({ from, to, format: "csv" });
    if (q.trim()) params.set("q", q.trim());
    return `${endpoint}?${params.toString()}`;
  }

  return (
    <Card data-tour="h1-table">
      <CardHeader className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Statutory Schedule H1 &amp; X Registers</CardTitle>
            <CardDescription>
              3-year default IST window · DB-enforced append-only legal ledgers (Rule 65/H1 &amp;
              separate Schedule X register).
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={tab === "X" ? "destructive" : "warning"}>
              Append-Only ({pagination.total})
            </Badge>
            <a
              href={buildCsvHref()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </a>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          <Button
            type="button"
            size="sm"
            variant={tab === "H1" ? "default" : "outline"}
            onClick={() => {
              setTab("H1");
              setPage(1);
            }}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Schedule H1 Register</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant={tab === "X" ? "default" : "outline"}
            className={tab === "X" ? "bg-red-700 hover:bg-red-800" : undefined}
            onClick={() => {
              setTab("X");
              setPage(1);
            }}
          >
            <ShieldAlert className="h-4 w-4" />
            <span>Schedule X Register</span>
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-12">
          <div className="space-y-1 sm:col-span-6">
            <Label htmlFor="reg-search">Search Patient / Doctor / Reg No / Medicine / Batch / Inv</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                id="reg-search"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                className="pl-9"
                placeholder="Search register entries..."
              />
            </div>
          </div>
          <div className="space-y-1 sm:col-span-3">
            <Label htmlFor="reg-from">From Date (IST)</Label>
            <Input
              id="reg-from"
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="space-y-1 sm:col-span-3">
            <Label htmlFor="reg-to">To Date (IST)</Label>
            <Input
              id="reg-to"
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>
      </CardHeader>

      <CardContent>
        {error && (
          <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            {error}
          </p>
        )}

        {loading ? (
          <p className="py-10 text-center text-sm text-slate-500">Loading statutory register...</p>
        ) : records.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            No {tab === "H1" ? "Schedule H1" : "Schedule X"} entries found in this date range.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                    <th className="py-2 pr-3">Dispensed (IST) / Invoice</th>
                    <th className="py-2 px-3">Patient</th>
                    {tab === "X" && <th className="py-2 px-3">ID Proof / Dup Rx</th>}
                    <th className="py-2 px-3">Prescribing Doctor</th>
                    <th className="py-2 px-3">Medicine &amp; Batch</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3">Rx Scan</th>
                    <th className="py-2 pl-3">Recorded By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {records.map((rec) => (
                    <tr key={rec.id} className="align-top">
                      <td className="py-2.5 pr-3">
                        <div className="text-xs text-slate-500">
                          {formatIstDateTime(rec.dispensedAt)}
                        </div>
                        <Link
                          href={`/pharmacy/invoices/${rec.salesInvoice.id}/print`}
                          className="font-mono text-xs font-semibold text-teal-800 hover:underline"
                        >
                          {rec.salesInvoice.invoiceNumber}
                        </Link>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">
                          {rec.patientName} ({rec.patientAge}y)
                        </div>
                        <div className="text-xs text-slate-500">{rec.patientAddress}</div>
                      </td>
                      {tab === "X" && (
                        <td className="py-2.5 px-3 text-xs">
                          <div className="font-mono font-semibold text-red-900">
                            {rec.patientIdProofType}: XXXX-{rec.patientIdProofLast4}
                          </div>
                          <div className="text-slate-600">
                            Dup Rx: {rec.duplicateRxRetained ? "Retained" : "Pending"}
                          </div>
                        </td>
                      )}
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{rec.doctorName}</div>
                        <div className="text-xs text-slate-500">
                          {rec.doctorQualification} · Reg: {rec.doctorRegNo}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{rec.medicineName}</div>
                        <div className="font-mono text-xs text-slate-500">{rec.batchNumber}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold">
                        {rec.dispensedQtyUnits}u
                      </td>
                      <td className="py-2.5 px-3 text-xs">
                        {rec.prescriptionDocumentId ? (
                          <a
                            href={`/api/pharmacy/uploads/${rec.prescriptionDocumentId}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-teal-700 hover:underline"
                          >
                            <span>View Rx</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : rec.prescriptionImageUrl ? (
                          <a
                            href={rec.prescriptionImageUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-teal-700 hover:underline"
                          >
                            <span>Link</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 text-xs text-slate-600">
                        {rec.recordedBy.fullName}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs text-slate-600">
              <span>
                Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} total
                records)
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
