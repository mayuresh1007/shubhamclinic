import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { hasPermission, scopeToTenant } from "@/lib/auth/rbac";
import { getVerifiedServerSession } from "@/lib/auth/server-session";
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
      scheduleH1Records: true,
    },
  });

  if (!invoice) {
    notFound();
  }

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
      </header>

      <section className="border-b border-dashed border-slate-400 pb-1.5 text-[10px]">
        <div className="flex justify-between font-bold">
          <span>INV: {invoice.invoiceNumber}</span>
          <span>{new Date(invoice.finalizedAt).toLocaleDateString("en-IN")}</span>
        </div>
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
        <div>Mode: {invoice.paymentMode}</div>
      </section>

      <table className="w-full border-collapse text-[10px]">
        <thead>
          <tr className="border-b border-dashed border-slate-400 text-left">
            <th className="py-1">Item / Batch / Exp</th>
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
                  {formatExpiryMonthYear(item.snapshotExpiryDate)}
                </div>
              </td>
              <td className="py-1 text-right align-top">
                {item.qtyUnits}u{item.isLoose ? " (L)" : ""}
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
          <div className="flex justify-between">
            <span>CGST + SGST</span>
            <span>
              ₹
              {(
                Number(invoice.cgstAmount.toString()) + Number(invoice.sgstAmount.toString())
              ).toFixed(2)}
            </span>
          </div>
        )}
        <div className="flex justify-between">
          <span>Round Off</span>
          <span>₹{invoice.roundOff.toFixed(2)}</span>
        </div>
        <div className="flex justify-between border-t border-slate-400 pt-1 text-xs font-bold">
          <span>GRAND TOTAL</span>
          <span>₹{invoice.grandTotal.toFixed(2)}</span>
        </div>
      </section>

      {invoice.scheduleH1Records.length > 0 && (
        <p className="border-t border-dashed border-slate-400 pt-1 text-[9px] font-semibold">
          Schedule H1 Dispensed — Register Recorded ({invoice.scheduleH1Records.length} entry)
        </p>
      )}

      <footer className="border-t border-dashed border-slate-400 pt-1.5 text-center text-[9px]">
        <p>Rule 65 Tax Invoice · Get Well Soon!</p>
      </footer>
    </article>
  );

  const a5View = (
    <article className="space-y-4 text-slate-900">
      <header className="flex items-start justify-between gap-4 border-b-2 border-slate-800 pb-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">{invoice.snapshotStoreName}</h1>
          <p className="text-xs text-slate-600">{invoice.tenant.legalName}</p>
          <p className="text-xs text-slate-600">
            {invoice.tenant.address}, {invoice.tenant.city} - {invoice.tenant.pincode}
          </p>
          <p className="text-xs text-slate-600">Ph: {invoice.tenant.phone}</p>
          <p className="mt-1 font-mono text-[11px] font-semibold">
            GSTIN: {invoice.snapshotStoreGstin}
          </p>
          <p className="font-mono text-[10px] text-slate-600">
            DL Form 20: {invoice.snapshotDl20} · Form 20B: {invoice.snapshotDl20B}
          </p>
          <p className="font-mono text-[10px] text-slate-600">
            DL Form 21: {invoice.snapshotDl21} · Form 21B: {invoice.snapshotDl21B}
          </p>
        </div>

        <div className="text-right">
          <p className="text-xs font-bold uppercase tracking-wide text-teal-800">
            Rule 65 GST Tax Invoice
          </p>
          <p className="font-mono text-sm font-bold">{invoice.invoiceNumber}</p>
          <p className="text-xs text-slate-600">
            Date: {new Date(invoice.finalizedAt).toLocaleString("en-IN")}
          </p>
          <p className="text-xs text-slate-600">Payment: {invoice.paymentMode}</p>
          <p className="text-xs text-slate-600">
            Supply: {invoice.isInterState ? "Inter-State (IGST)" : "Intra-State (CGST+SGST)"}
          </p>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 rounded border border-slate-200 bg-slate-50 p-3 text-xs">
        <div>
          <p className="font-semibold uppercase text-slate-500">Patient / Buyer</p>
          <p className="font-semibold text-slate-900">
            {invoice.snapshotPatientName ?? "Walk-In Customer"}
            {invoice.snapshotPatientAge ? ` (${invoice.snapshotPatientAge} yrs)` : ""}
          </p>
          {invoice.snapshotPatientAddress && (
            <p className="text-slate-600">{invoice.snapshotPatientAddress}</p>
          )}
          {invoice.customerGstin && (
            <p className="font-mono text-slate-700">Buyer GSTIN: {invoice.customerGstin}</p>
          )}
        </div>
        <div>
          <p className="font-semibold uppercase text-slate-500">Prescribing Doctor</p>
          <p className="font-semibold text-slate-900">
            {invoice.snapshotDoctorName ?? "OTC / Counter Sale"}
          </p>
          {invoice.snapshotDoctorQualification && (
            <p className="text-slate-600">{invoice.snapshotDoctorQualification}</p>
          )}
          {invoice.snapshotDoctorRegNo && (
            <p className="font-mono text-slate-600">Reg: {invoice.snapshotDoctorRegNo}</p>
          )}
        </div>
      </section>

      <table className="w-full border-collapse text-xs">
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
          {invoice.items.map((item) => (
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

      <section className="flex flex-col items-end space-y-1 border-t border-slate-300 pt-3 text-xs">
        <div className="flex w-64 justify-between">
          <span className="text-slate-600">Taxable Value</span>
          <span className="font-mono">₹{invoice.taxableValue.toFixed(2)}</span>
        </div>
        {invoice.isInterState ? (
          <div className="flex w-64 justify-between">
            <span className="text-slate-600">IGST</span>
            <span className="font-mono">₹{invoice.igstAmount.toFixed(2)}</span>
          </div>
        ) : (
          <>
            <div className="flex w-64 justify-between">
              <span className="text-slate-600">CGST</span>
              <span className="font-mono">₹{invoice.cgstAmount.toFixed(2)}</span>
            </div>
            <div className="flex w-64 justify-between">
              <span className="text-slate-600">SGST</span>
              <span className="font-mono">₹{invoice.sgstAmount.toFixed(2)}</span>
            </div>
          </>
        )}
        <div className="flex w-64 justify-between text-slate-500">
          <span>Round Off</span>
          <span className="font-mono">₹{invoice.roundOff.toFixed(2)}</span>
        </div>
        <div className="flex w-64 justify-between border-t border-slate-400 pt-1 text-sm font-bold">
          <span>Grand Total</span>
          <span className="font-mono">₹{invoice.grandTotal.toFixed(2)}</span>
        </div>
      </section>

      <footer className="flex items-end justify-between border-t border-slate-200 pt-3 text-[11px] text-slate-500">
        <div>
          <p>Issued under Drugs &amp; Cosmetics Rules, 1945 (Rule 65).</p>
          {invoice.scheduleH1Records.length > 0 && (
            <p className="font-semibold text-amber-800">
              Statutory Schedule H1 Register entry recorded.
            </p>
          )}
        </div>
        <p className="font-semibold text-slate-700">Qualified Pharmacist Signatory</p>
      </footer>
    </article>
  );

  return (
    <InvoicePrintControls
      thermalView={thermalView}
      a5View={a5View}
      actions={
        <Link
          key="back-pos"
          href="/pharmacy"
          className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Back to POS Counter
        </Link>
      }
    />
  );
}
