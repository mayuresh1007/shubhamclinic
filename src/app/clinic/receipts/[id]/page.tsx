import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { hasPermission, scopeToTenant } from "@/lib/auth/rbac";
import { getVerifiedServerSession } from "@/lib/auth/server-session";
import { PrintControls } from "@/components/clinic/print-controls";
import { getClinicDisplayName } from "@/lib/domain/tenant-display";

export default async function OpdReceiptPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getVerifiedServerSession();
  if (!session) {
    redirect("/login");
  }
  if (!hasPermission(session.role, "consultations:write")) {
    return (
      <main className="mx-auto max-w-xl px-6 py-16">
        <div className="rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold text-red-700">Access Restricted (403)</h1>
          <p className="mt-2 text-sm text-slate-600">
            Role <span className="font-mono font-semibold">{session.role}</span> cannot view or
            print OPD consultation receipts.
          </p>
        </div>
      </main>
    );
  }

  const { id } = await params;
  const consultation = await prisma.consultation.findFirst({
    where: scopeToTenant(session, { id }),
    include: {
      tenant: true,
      patient: true,
    },
  });

  if (!consultation) {
    notFound();
  }

  return (
    <PrintControls
      actions={
        <Link
          key="back-opd"
          href="/clinic"
          className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Back to OPD Queue
        </Link>
      }
    >
      <article className="space-y-6 text-slate-900">
        <header className="border-b border-slate-300 pb-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold">{getClinicDisplayName(consultation.tenant.name)}</h1>
              <p className="text-xs text-slate-600">{consultation.tenant.legalName}</p>
              <p className="mt-1 text-xs text-slate-600">
                {consultation.tenant.address}, {consultation.tenant.city} -{" "}
                {consultation.tenant.pincode}
              </p>
              <p className="text-xs text-slate-600">Phone: {consultation.tenant.phone}</p>
            </div>
            <div className="text-right">
              <p className="text-sm font-bold uppercase tracking-wide text-teal-800">
                OPD Consultation Receipt
              </p>
              <p className="font-mono text-sm font-semibold">{consultation.receiptNumber}</p>
              <p className="text-xs text-slate-600">
                Token #{consultation.tokenNumber} ·{" "}
                {new Date(consultation.visitDate).toLocaleDateString("en-IN")}
              </p>
            </div>
          </div>
        </header>

        <section className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
          <div>
            <p className="text-xs font-semibold uppercase text-slate-500">Patient</p>
            <p className="font-semibold">{consultation.snapshotPatientName}</p>
            <p className="text-xs text-slate-600">
              UHID: {consultation.patient.uhid} · {consultation.patient.age}y /{" "}
              {consultation.patient.gender}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase text-slate-500">Consulting Doctor</p>
            <p className="font-semibold">{consultation.snapshotDoctorName}</p>
            <p className="text-xs text-slate-600">
              {consultation.snapshotDoctorQualification ?? "MBBS"} · Reg:{" "}
              {consultation.snapshotDoctorRegNo ?? "N/A"}
            </p>
          </div>
        </section>

        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-600">
              <th className="py-2">Description</th>
              <th className="py-2">SAC / Tax Status</th>
              <th className="py-2 text-right">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-slate-200">
              <td className="py-3">
                OPD Medical Consultation ({consultation.chiefComplaint})
              </td>
              <td className="py-3 text-xs text-slate-600">
                SAC 999312 · GST Exempt (Entry 74)
              </td>
              <td className="py-3 text-right font-mono font-semibold">
                ₹{consultation.consultationFee.toFixed(2)}
              </td>
            </tr>
          </tbody>
        </table>

        <section className="flex flex-col items-end space-y-1 text-sm">
          <div className="flex w-64 justify-between">
            <span className="text-slate-600">CGST / SGST (0%)</span>
            <span className="font-mono">₹0.00</span>
          </div>
          <div className="flex w-64 justify-between border-t border-slate-300 pt-1 text-base font-bold">
            <span>Total Paid ({consultation.paymentMode})</span>
            <span className="font-mono">₹{consultation.consultationFee.toFixed(2)}</span>
          </div>
          <div className="flex w-64 justify-between text-xs text-slate-600">
            <span>Cash: ₹{consultation.cashAmount.toFixed(2)}</span>
            <span>UPI: ₹{consultation.upiAmount.toFixed(2)}</span>
          </div>
        </section>

        <footer className="border-t border-slate-200 pt-4 text-xs text-slate-500">
          Healthcare services are exempt from GST under Notification No. 12/2017-Central Tax (Rate)
          Entry 74.
        </footer>
      </article>
    </PrintControls>
  );
}
