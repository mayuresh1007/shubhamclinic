"use client";

import { useState, type ReactNode } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintControls({
  children,
  actions,
}: {
  children: ReactNode;
  actions?: ReactNode;
}) {
  const [paperSize, setPaperSize] = useState<"A4" | "A5">("A4");

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-6 print:bg-white print:p-0">
      <style>{`
        @media print {
          @page {
            size: ${paperSize} portrait;
            margin: 10mm;
          }
        }
      `}</style>
      <div className="print:hidden mx-auto mb-6 flex max-w-4xl flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Paper Format
          </span>
          <Button
            type="button"
            size="sm"
            variant={paperSize === "A4" ? "default" : "outline"}
            onClick={() => setPaperSize("A4")}
          >
            A4
          </Button>
          <Button
            type="button"
            size="sm"
            variant={paperSize === "A5" ? "default" : "outline"}
            onClick={() => setPaperSize("A5")}
          >
            A5
          </Button>
        </div>
        <div className="flex items-center gap-2">
          {actions ? <div className="contents">{actions}</div> : null}
          <Button type="button" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            <span>Print ({paperSize})</span>
          </Button>
        </div>
      </div>
      <div
        className={
          paperSize === "A5"
            ? "mx-auto max-w-[148mm] bg-white p-6 shadow-sm print:max-w-none print:p-0 print:shadow-none"
            : "mx-auto max-w-[210mm] bg-white p-8 shadow-sm print:max-w-none print:p-0 print:shadow-none"
        }
      >
        {children}
      </div>
    </div>
  );
}
