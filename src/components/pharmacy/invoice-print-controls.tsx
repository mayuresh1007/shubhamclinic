"use client";

import { useState, type ReactNode } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function InvoicePrintControls({
  thermalView,
  a5View,
  actions,
}: {
  thermalView: ReactNode;
  a5View: ReactNode;
  actions?: ReactNode;
}) {
  const [format, setFormat] = useState<"THERMAL_80MM" | "A5">("THERMAL_80MM");

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-6 print:bg-white print:p-0">
      <style>{`
        @media print {
          @page {
            size: ${format === "THERMAL_80MM" ? "80mm auto" : "A5 portrait"};
            margin: ${format === "THERMAL_80MM" ? "3mm" : "8mm"};
          }
        }
      `}</style>

      <div className="print:hidden mx-auto mb-6 flex max-w-4xl flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Invoice Format
          </span>
          <Button
            type="button"
            size="sm"
            variant={format === "THERMAL_80MM" ? "default" : "outline"}
            onClick={() => setFormat("THERMAL_80MM")}
          >
            80mm Thermal
          </Button>
          <Button
            type="button"
            size="sm"
            variant={format === "A5" ? "default" : "outline"}
            onClick={() => setFormat("A5")}
          >
            A5 GST Tax Invoice
          </Button>
        </div>

        <div className="flex items-center gap-2">
          {actions ? <div className="contents">{actions}</div> : null}
          <Button type="button" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            <span>Print ({format === "THERMAL_80MM" ? "80mm" : "A5"})</span>
          </Button>
        </div>
      </div>

      {format === "THERMAL_80MM" ? (
        <div className="mx-auto w-[80mm] bg-white p-3 font-mono text-[11px] leading-tight text-slate-900 shadow-sm print:w-full print:p-0 print:shadow-none">
          {thermalView}
        </div>
      ) : (
        <div className="mx-auto max-w-[148mm] bg-white p-6 text-slate-900 shadow-sm print:max-w-none print:p-0 print:shadow-none">
          {a5View}
        </div>
      )}
    </div>
  );
}
