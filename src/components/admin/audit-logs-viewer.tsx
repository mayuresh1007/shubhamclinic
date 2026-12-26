"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardCheck, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatIstDateTime } from "@/lib/domain/ist-date";

interface AuditLogRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorRole: string | null;
  actorName: string;
  actorEmail: string | null;
  beforeJson: unknown;
  afterJson: unknown;
  reason: string | null;
  createdAt: string;
}

export function AuditLogsViewer() {
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [actions, setActions] = useState<string[]>([]);
  const [actionFilter, setActionFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setError(null);
    const params = new URLSearchParams();
    if (actionFilter) params.set("action", actionFilter);
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    params.set("limit", "100");

    const res = await fetch(`/api/admin/audit-logs?${params.toString()}`);
    const data = (await res.json()) as {
      error?: string;
      logs?: AuditLogRow[];
      availableActions?: string[];
    };
    if (!res.ok || !data.logs) {
      setError(data.error ?? "Failed to load audit logs.");
    } else {
      setLogs(data.logs);
      if (data.availableActions) setActions(data.availableActions);
    }
    setLoading(false);
  }, [actionFilter, fromDate, toDate]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ClipboardCheck className="h-5 w-5 text-teal-700" />
                <span>Append-Only Compliance Audit Logs</span>
              </CardTitle>
              <CardDescription>
                Immutable IST-timestamped trail for invoices, GRNs, medicines, staff, and store
                settings. Phone numbers are masked.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by audit action"
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="">All Actions</option>
                {actions.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
              <Input
                type="date"
                aria-label="From date (IST)"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-9 w-36 text-xs"
              />
              <Input
                type="date"
                aria-label="To date (IST)"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-9 w-36 text-xs"
              />
              <Button type="button" size="sm" variant="outline" onClick={() => void loadLogs()}>
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Refresh</span>
              </Button>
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
            <p className="py-8 text-center text-sm text-slate-500">Loading audit logs...</p>
          ) : logs.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">No audit entries match.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left uppercase text-slate-500">
                    <th className="py-2 pr-3">IST Timestamp</th>
                    <th className="py-2 px-3">Action</th>
                    <th className="py-2 px-3">Actor</th>
                    <th className="py-2 px-3">Entity</th>
                    <th className="py-2 pl-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((log) => (
                    <tr key={log.id} className="align-top">
                      <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-slate-600">
                        {formatIstDateTime(log.createdAt)}
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {log.action}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{log.actorName}</div>
                        <div className="text-[11px] text-slate-500">{log.actorRole ?? "SYSTEM"}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                        {log.entityType}
                        <div className="text-[10px] text-slate-400">{log.entityId.slice(0, 12)}</div>
                      </td>
                      <td className="max-w-md py-2.5 pl-3">
                        {log.reason && (
                          <p className="mb-1 font-medium text-slate-800">{log.reason}</p>
                        )}
                        <pre className="max-h-24 overflow-auto rounded bg-slate-50 p-2 font-mono text-[10px] text-slate-700">
                          {JSON.stringify(log.afterJson ?? log.beforeJson ?? {}, null, 2)}
                        </pre>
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
