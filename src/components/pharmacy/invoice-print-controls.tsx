"use client";

import { useState, type ReactNode } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export type InvoicePrintFormat = "THERMAL_80MM" | "A5" | "A4";

function normalizeFormat(raw?: string | null): InvoicePrintFormat {
  if (raw === "A4") return "A4";
  if (raw === "A5") return "A5";
  return "THERMAL_80MM";
}

export function InvoicePrintControls({
  thermalView,
  a5View,
  a4View,
  defaultFormat,
  actions,
}: {
  thermalView: ReactNode;
  a5View: ReactNode;
  a4View: ReactNode;
  defaultFormat?: string | null;
  actions?: ReactNode;
}) {
  const [format, setFormat] = useState<InvoicePrintFormat>(() => normalizeFormat(defaultFormat));

  const pageSizeCss =
    format === "THERMAL_80MM" ? "80mm auto" : format === "A5" ? "A5 portrait" : "A4 portrait";
  const pageMarginCss = format === "THERMAL_80MM" ? "3mm" : format === "A5" ? "8mm" : "10mm";

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-6 print:bg-white print:p-0">
      <style>{`
        @media print {
          @page {
            size: ${pageSizeCss};
            margin: ${pageMarginCss};
          }
        }
      `}</style>

      <div className="print:hidden mx-auto mb-6 flex max-w-5xl flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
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
            A5 Tax Invoice
          </Button>
          <Button
            type="button"
            size="sm"
            variant={format === "A4" ? "default" : "outline"}
            onClick={() => setFormat("A4")}
          >
            A4 Tax Invoice
          </Button>
        </div>

        <div className="flex items-center gap-2">
          {actions ? <div className="contents">{actions}</div> : null}
          <Button type="button" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            <span>
              Print ({format === "THERMAL_80MM" ? "80mm" : format === "A5" ? "A5" : "A4"})
            </span>
          </Button>
        </div>
      </div>

      {format === "THERMAL_80MM" ? (
        <div className="mx-auto w-[80mm] bg-white p-3 font-mono text-[11px] leading-tight text-slate-900 shadow-sm print:w-full print:p-0 print:shadow-none">
          {thermalView}
        </div>
      ) : format === "A5" ? (
        <div className="mx-auto max-w-[148mm] bg-white p-6 text-slate-900 shadow-sm print:max-w-none print:p-0 print:shadow-none">
          {a5View}
        </div>
      ) : (
        <div className="mx-auto max-w-[210mm] bg-white p-8 text-slate-900 shadow-sm print:max-w-none print:p-0 print:shadow-none">
          {a4View}
        </div>
      )}
    </div>
  );
}
