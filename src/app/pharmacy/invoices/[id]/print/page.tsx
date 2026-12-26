import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { hasPermission, scopeToTenant } from "@/lib/auth/rbac";
import { getVerifiedServerSession } from "@/lib/auth/server-session";
import { formatIstDate, formatIstDateTime } from "@/lib/domain/ist-date";
import { buildHsnSummary } from "@/lib/pharmacy/hsn-summary";
import { InvoicePrintControls } from "@/components/pharmacy/invoice-print-controls";

function formatExpiryMonthYear(date: Date): string {
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const y = String(date.getUTCFullYear()).slice(-2);
  return `${m}/${y}`;
}

export default async function PharmacyInvoicePrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getVerifiedServerSession();
  if (!session) {
    redirect("/login");
  }
  const canViewInvoice =
    hasPermission(session.role, "pos:bill") ||
    hasPermission(session.role, "reports:gst") ||
    hasPermission(session.role, "h1_register:read");
  if (!canViewInvoice) {
    return (
      <main className="mx-auto max-w-xl px-6 py-16">
        <div className="rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold text-red-700">Access Restricted (403)</h1>
          <p className="mt-2 text-sm text-slate-600">
            Role <span className="font-mono font-semibold">{session.role}</span> cannot view or
            print pharmacy tax invoices.
          </p>
        </div>
      </main>
    );
  }

  const { id } = await params;
  const invoice = await prisma.salesInvoice.findFirst({
    where: scopeToTenant(session, { id }),
    include: {
      tenant: true,
      items: true,
      originalInvoice: { select: { id: true, invoiceNumber: true } },
      scheduleH1Records: true,
      scheduleXRecords: true,
    },
  });

  if (!invoice) {
    notFound();
  }
  const inv = invoice;

  const isReturn = inv.invoiceType === "RETURN";
  const docTitle = isReturn ? "GST Credit Note (Sales Return)" : "Rule 65 GST Tax Invoice";
  const docShortLabel = isReturn ? "CN" : "INV";

  const hsnRows = buildHsnSummary(
    invoice.items.map((item) => ({
      hsnCode: item.snapshotHsnCode,
      gstRate: item.gstRate.toFixed(2),
      taxableValue: item.taxableValue.toFixed(2),
      cgstAmount: item.cgstAmount.toFixed(2),
      sgstAmount: item.sgstAmount.toFixed(2),
      igstAmount: item.igstAmount.toFixed(2),
      lineTotal: item.lineTotal.toFixed(2),
    })),
  );

  const hasSplitOrCredit =
    invoice.paymentMode === "SPLIT" || Number(invoice.creditAmount.toString()) > 0;

  const thermalView = (
    <article className="space-y-2 text-slate-900">
      <header className="border-b border-dashed border-slate-400 pb-2 text-center">
        <p className="text-sm font-bold uppercase">{invoice.snapshotStoreName}</p>
        <p className="text-[10px]">
          {invoice.tenant.address}, {invoice.tenant.city} - {invoice.tenant.pincode}
        </p>
        <p className="text-[10px]">Ph: {invoice.tenant.phone}</p>
        <p className="text-[10px] font-semibold">GSTIN: {invoice.snapshotStoreGstin}</p>
        <p className="text-[9px]">
          DL: 20:{invoice.snapshotDl20} | 20B:{invoice.snapshotDl20B}
        </p>
        <p className="text-[9px]">
          21:{invoice.snapshotDl21} | 21B:{invoice.snapshotDl21B}
        </p>
        {isReturn && (
          <p className="mt-1 inline-block border border-slate-900 px-1.5 py-0.5 text-[10px] font-bold uppercase">
            GST Credit Note
          </p>
        )}
      </header>

      <section className="border-b border-dashed border-slate-400 pb-1.5 text-[10px]">
        <div className="flex justify-between font-bold">
          <span>
            {docShortLabel}: {invoice.invoiceNumber}
          </span>
          <span>{formatIstDate(invoice.finalizedAt)}</span>
        </div>
        {isReturn && invoice.originalInvoice && (
          <div>Ref Bill: {invoice.originalInvoice.invoiceNumber}</div>
        )}
        {isReturn && invoice.returnReason && <div>Reason: {invoice.returnReason}</div>}
        <div>
          Patient: {invoice.snapshotPatientName ?? "Walk-In"}
          {invoice.snapshotPatientAge ? ` (${invoice.snapshotPatientAge}y)` : ""}
        </div>
        {invoice.snapshotDoctorName && (
          <div>
            Dr: {invoice.snapshotDoctorName}{" "}
            {invoice.snapshotDoctorRegNo ? `(${invoice.snapshotDoctorRegNo})` : ""}
          </div>
        )}
        {invoice.customerGstin && <div>Buyer GSTIN: {invoice.customerGstin}</div>}
        <div>
          Mode: {invoice.paymentMode} ({invoice.paymentStatus})
        </div>
        {hasSplitOrCredit && (
          <div className="text-[9px]">
            C:{invoice.cashAmount.toFixed(0)} U:{invoice.upiAmount.toFixed(0)} Card:
            {invoice.cardAmount.toFixed(0)} Cr:{invoice.creditAmount.toFixed(0)}
          </div>
        )}
      </section>

      <table className="w-full border-collapse text-[10px]">
        <thead>
          <tr className="border-b border-dashed border-slate-400 text-left">
            <th className="py-1">Item / Batch / Exp / GST%</th>
            <th className="py-1 text-right">Qty</th>
            <th className="py-1 text-right">MRP</th>
            <th className="py-1 text-right">Amt</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-dotted divide-slate-300">
          {invoice.items.map((item) => (
            <tr key={item.id}>
              <td className="py-1 pr-1">
                <div className="font-semibold">{item.snapshotMedicineName}</div>
                <div className="text-[9px] text-slate-600">
                  HSN:{item.snapshotHsnCode} · B:{item.snapshotBatchNumber} · E:
                  {formatExpiryMonthYear(item.snapshotExpiryDate)} · GST:
                  {Number(item.gstRate.toString())}%
                </div>
              </td>
              <td className="py-1 text-right align-top">
                {item.qtyUnits}u{item.isLoose ? "(L)" : ""}
              </td>
              <td className="py-1 text-right align-top">{item.unitMrp.toFixed(2)}</td>
              <td className="py-1 text-right align-top font-semibold">
                {item.lineTotal.toFixed(2)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="space-y-0.5 border-t border-dashed border-slate-400 pt-1.5 text-[10px]">
        <div className="flex justify-between">
          <span>Taxable Value</span>
          <span>₹{invoice.taxableValue.toFixed(2)}</span>
        </div>
        {invoice.isInterState ? (
          <div className="flex justify-between">
            <span>IGST</span>
            <span>₹{invoice.igstAmount.toFixed(2)}</span>
          </div>
        ) : (
          <>
            <div className="flex justify-between">
              <span>CGST</span>
              <span>₹{invoice.cgstAmount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span>SGST</span>
              <span>₹{invoice.sgstAmount.toFixed(2)}</span>
            </div>
          </>
        )}
        <div className="flex justify-between">
          <span>Round Off</span>
          <span>₹{invoice.roundOff.toFixed(2)}</span>
        </div>
        <div className="flex justify-between border-t border-slate-400 pt-1 text-xs font-bold">
          <span>{isReturn ? "REFUND TOTAL" : "GRAND TOTAL"}</span>
          <span>₹{invoice.grandTotal.toFixed(2)}</span>
        </div>
      </section>

      {invoice.scheduleH1Records.length > 0 && (
        <p className="border-t border-dashed border-slate-400 pt-1 text-[9px] font-semibold">
          Schedule H1 Dispensed — Register Recorded ({invoice.scheduleH1Records.length} entry)
        </p>
      )}
      {invoice.scheduleXRecords.length > 0 && (
        <p className="pt-0.5 text-[9px] font-semibold">
          Schedule X Dispensed — Separate Register &amp; Dup Rx Retained (
          {invoice.scheduleXRecords.length})
        </p>
      )}

      <footer className="border-t border-dashed border-slate-400 pt-1.5 text-center text-[9px]">
        <p>
          {isReturn ? "Credit Note — Stock Restored" : "Rule 65 Tax Invoice · Get Well Soon!"}
        </p>
      </footer>
    </article>
  );

  function renderFullTaxInvoice(isA4: boolean) {
    return (
      <article className={isA4 ? "space-y-5 text-slate-900" : "space-y-4 text-slate-900"}>
        <header className="flex items-start justify-between gap-4 border-b-2 border-slate-800 pb-3">
          <div>
            <h1 className={isA4 ? "text-2xl font-bold text-slate-900" : "text-lg font-bold text-slate-900"}>
              {inv.snapshotStoreName}
            </h1>
            <p className="text-xs text-slate-600">{inv.tenant.legalName}</p>
            <p className="text-xs text-slate-600">
              {inv.tenant.address}, {inv.tenant.city} - {inv.tenant.pincode}
            </p>
            <p className="text-xs text-slate-600">Ph: {inv.tenant.phone}</p>
            <p className="mt-1 font-mono text-[11px] font-semibold">
              GSTIN: {inv.snapshotStoreGstin}
            </p>
            <p className="font-mono text-[10px] text-slate-600">
              DL Form 20: {inv.snapshotDl20} · Form 20B: {inv.snapshotDl20B}
            </p>
            <p className="font-mono text-[10px] text-slate-600">
              DL Form 21: {inv.snapshotDl21} · Form 21B: {inv.snapshotDl21B}
            </p>
          </div>

          <div className="text-right">
            <p
              className={`text-xs font-bold uppercase tracking-wide ${
                isReturn ? "text-red-700" : "text-teal-800"
              }`}
            >
              {docTitle}
            </p>
            <p className="font-mono text-sm font-bold">{inv.invoiceNumber}</p>
            {isReturn && inv.originalInvoice && (
              <p className="font-mono text-[11px] text-slate-700">
                Original Bill: {inv.originalInvoice.invoiceNumber}
              </p>
            )}
            <p className="text-xs text-slate-600">
              Date: {formatIstDateTime(inv.finalizedAt)} IST
            </p>
            <p className="text-xs text-slate-600">
              Payment: {inv.paymentMode} ({inv.paymentStatus})
            </p>
            <p className="text-xs text-slate-600">
              Supply: {inv.isInterState ? "Inter-State (IGST)" : "Intra-State (CGST+SGST)"}
            </p>
          </div>
        </header>

        <section className="grid grid-cols-2 gap-3 rounded border border-slate-200 bg-slate-50 p-3 text-xs">
          <div>
            <p className="font-semibold uppercase text-slate-500">Patient / Buyer</p>
            <p className="font-semibold text-slate-900">
              {inv.snapshotPatientName ?? "Walk-In Customer"}
              {inv.snapshotPatientAge ? ` (${inv.snapshotPatientAge} yrs)` : ""}
            </p>
            {inv.snapshotPatientAddress && (
              <p className="text-slate-600">{inv.snapshotPatientAddress}</p>
            )}
            {inv.customerGstin && (
              <p className="font-mono text-slate-700">Buyer GSTIN: {inv.customerGstin}</p>
            )}
            {isReturn && inv.returnReason && (
              <p className="mt-1 font-medium text-red-800">Return Reason: {inv.returnReason}</p>
            )}
          </div>
          <div>
            <p className="font-semibold uppercase text-slate-500">Prescribing Doctor</p>
            <p className="font-semibold text-slate-900">
              {inv.snapshotDoctorName ?? "OTC / Counter Sale"}
            </p>
            {inv.snapshotDoctorQualification && (
              <p className="text-slate-600">{inv.snapshotDoctorQualification}</p>
            )}
            {inv.snapshotDoctorRegNo && (
              <p className="font-mono text-slate-600">Reg: {inv.snapshotDoctorRegNo}</p>
            )}
          </div>
        </section>

        <table className={`w-full border-collapse ${isA4 ? "text-xs" : "text-[11px]"}`}>
          <thead>
            <tr className="border-b border-slate-400 text-left uppercase text-slate-600">
              <th className="py-1.5">Medicine</th>
              <th className="py-1.5">HSN</th>
              <th className="py-1.5">Batch</th>
              <th className="py-1.5">Exp</th>
              <th className="py-1.5 text-right">Qty</th>
              <th className="py-1.5 text-right">MRP/u</th>
              <th className="py-1.5 text-right">Taxable</th>
              <th className="py-1.5 text-right">GST</th>
              <th className="py-1.5 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {inv.items.map((item) => (
              <tr key={item.id}>
                <td className="py-1.5 pr-2 font-medium">
                  {item.snapshotMedicineName}
                  {item.isLoose && (
                    <span className="ml-1 text-[10px] text-slate-500">(Loose)</span>
                  )}
                </td>
                <td className="py-1.5 font-mono">{item.snapshotHsnCode}</td>
                <td className="py-1.5 font-mono">{item.snapshotBatchNumber}</td>
                <td className="py-1.5 font-mono">
                  {formatExpiryMonthYear(item.snapshotExpiryDate)}
                </td>
                <td className="py-1.5 text-right font-mono">{item.qtyUnits}</td>
                <td className="py-1.5 text-right font-mono">₹{item.unitMrp.toFixed(2)}</td>
                <td className="py-1.5 text-right font-mono">₹{item.taxableValue.toFixed(2)}</td>
                <td className="py-1.5 text-right font-mono">{Number(item.gstRate.toString())}%</td>
                <td className="py-1.5 text-right font-mono font-semibold">
                  ₹{item.lineTotal.toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* HSN Tax Summary Table */}
        <section className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
            HSN Tax Summary
          </p>
          <table className="w-full border-collapse border border-slate-300 text-[10px]">
            <thead className="bg-slate-50">
              <tr className="border-b border-slate-300 text-left uppercase text-slate-600">
                <th className="px-2 py-1">HSN</th>
                <th className="px-2 py-1 text-right">GST %</th>
                <th className="px-2 py-1 text-right">Taxable Value</th>
                {inv.isInterState ? (
                  <th className="px-2 py-1 text-right">IGST</th>
                ) : (
                  <>
                    <th className="px-2 py-1 text-right">CGST</th>
                    <th className="px-2 py-1 text-right">SGST</th>
                  </>
                )}
                <th className="px-2 py-1 text-right">Total Tax</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-mono">
              {hsnRows.map((row) => (
                <tr key={`${row.hsnCode}-${row.gstRate}`}>
                  <td className="px-2 py-1">{row.hsnCode}</td>
                  <td className="px-2 py-1 text-right">{row.gstRate}%</td>
                  <td className="px-2 py-1 text-right">₹{row.taxableValue}</td>
                  {inv.isInterState ? (
                    <td className="px-2 py-1 text-right">₹{row.igstAmount}</td>
                  ) : (
                    <>
                      <td className="px-2 py-1 text-right">₹{row.cgstAmount}</td>
                      <td className="px-2 py-1 text-right">₹{row.sgstAmount}</td>
                    </>
                  )}
                  <td className="px-2 py-1 text-right font-semibold">₹{row.totalTax}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="flex flex-wrap items-end justify-between gap-4 border-t border-slate-300 pt-3 text-xs">
          <div className="space-y-1">
            {hasSplitOrCredit && (
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-[11px]">
                <p className="font-semibold text-slate-700">Payment Breakdown</p>
                <p className="font-mono text-slate-600">
                  Cash: ₹{inv.cashAmount.toFixed(2)} · UPI: ₹{inv.upiAmount.toFixed(2)} ·
                  Card: ₹{inv.cardAmount.toFixed(2)} · Credit: ₹
                  {inv.creditAmount.toFixed(2)}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex w-64 justify-between">
              <span className="text-slate-600">Taxable Value</span>
              <span className="font-mono">₹{inv.taxableValue.toFixed(2)}</span>
            </div>
            {inv.isInterState ? (
              <div className="flex w-64 justify-between">
                <span className="text-slate-600">IGST</span>
                <span className="font-mono">₹{inv.igstAmount.toFixed(2)}</span>
              </div>
            ) : (
              <>
                <div className="flex w-64 justify-between">
                  <span className="text-slate-600">CGST</span>
                  <span className="font-mono">₹{inv.cgstAmount.toFixed(2)}</span>
                </div>
                <div className="flex w-64 justify-between">
                  <span className="text-slate-600">SGST</span>
                  <span className="font-mono">₹{inv.sgstAmount.toFixed(2)}</span>
                </div>
              </>
            )}
            <div className="flex w-64 justify-between text-slate-500">
              <span>Round Off</span>
              <span className="font-mono">₹{inv.roundOff.toFixed(2)}</span>
            </div>
            <div className="flex w-64 justify-between border-t border-slate-400 pt-1 text-sm font-bold">
              <span>{isReturn ? "Total Credit / Refund" : "Grand Total"}</span>
              <span className="font-mono">₹{inv.grandTotal.toFixed(2)}</span>
            </div>
          </div>
        </section>

        <footer className="flex items-end justify-between border-t border-slate-200 pt-3 text-[11px] text-slate-500">
          <div className="space-y-0.5">
            <p>
              {isReturn
                ? "Issued against original Rule 65 tax invoice; inventory restored to original batch."
                : "Issued under Drugs & Cosmetics Rules, 1945 (Rule 65)."}
            </p>
            {inv.scheduleH1Records.length > 0 && (
              <p className="font-semibold text-amber-800">
                Statutory Schedule H1 Register entry recorded ({inv.scheduleH1Records.length}).
              </p>
            )}
            {inv.scheduleXRecords.length > 0 && (
              <p className="font-semibold text-red-800">
                Statutory Schedule X Register recorded; duplicate signed Rx retained (
                {inv.scheduleXRecords.length}).
              </p>
            )}
          </div>
          <p className="font-semibold text-slate-700">Qualified Pharmacist Signatory</p>
        </footer>
      </article>
    );
  }

  return (
    <InvoicePrintControls
      thermalView={thermalView}
      a5View={renderFullTaxInvoice(false)}
      a4View={renderFullTaxInvoice(true)}
      defaultFormat={invoice.tenant.defaultPrintFormat}
      actions={
        <div className="flex items-center gap-2">
          {isReturn ? (
            <Link
              href="/pharmacy/returns"
              className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Back to Returns
            </Link>
          ) : null}
          <Link
            href="/pharmacy"
            className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to POS Counter
          </Link>
        </div>
      }
    />
  );
}
