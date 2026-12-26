import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { hasPermission, scopeToTenant } from "@/lib/auth/rbac";
import { getRequestAppSurface } from "@/lib/auth/request-surface";
import { getVerifiedServerSession } from "@/lib/auth/server-session";
import { getServerStoreBrand } from "@/lib/domain/tenant-brand-server";
import { ClinicNav } from "@/components/clinic/clinic-nav";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default async function ClinicH1AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string }>;
}) {
  const [surface, session, params, brand] = await Promise.all([
    getRequestAppSurface(),
    getVerifiedServerSession(),
    searchParams,
    getServerStoreBrand(),
  ]);
  if (!session) {
    redirect("/login");
  }

  if (!hasPermission(session.role, "h1_register:read")) {
    return (
      <div className="min-h-screen bg-slate-50">
        <ClinicNav
          fullName={session.fullName}
          role={session.role}
          brandName={brand.clinicName}
          showCrossAppSwitch={surface === "COMBINED"}
        />
        <main className="mx-auto max-w-xl px-6 py-16">
          <div className="rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm">
            <h1 className="text-lg font-semibold text-red-700">Access Restricted (403)</h1>
            <p className="mt-2 text-sm text-slate-600">
              Role <span className="font-mono font-semibold">{session.role}</span> does not have
              Schedule H1 audit access.
            </p>
          </div>
        </main>
      </div>
    );
  }

  const canFilterMine = Boolean(session.medicalCouncilRegNo);
  const mineOnly = canFilterMine && params.scope === "mine";

  const records = await prisma.scheduleH1Record.findMany({
    where: scopeToTenant(
      session,
      mineOnly && session.medicalCouncilRegNo
        ? { doctorRegNo: session.medicalCouncilRegNo }
        : {},
    ),
    orderBy: [{ dispensedAt: "desc" }],
    take: 50,
    include: {
      salesInvoice: { select: { invoiceNumber: true } },
      recordedBy: { select: { fullName: true } },
    },
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <ClinicNav
        fullName={session.fullName}
        role={session.role}
        brandName={brand.clinicName}
        showCrossAppSwitch={surface === "COMBINED"}
      />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <Card data-tour="clinic-h1-table">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Clinic Schedule H1 Audit (Read-Only)</CardTitle>
                <CardDescription>
                  Read-only clinical audit of Schedule H1 dispensations recorded against your
                  clinic tenant—isolated inside the Clinic workspace.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canFilterMine && (
                  <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs">
                    <Link
                      href="/clinic/h1-audit"
                      className={`rounded px-2.5 py-1 font-medium ${
                        !mineOnly
                          ? "bg-white text-teal-800 shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      All Clinic
                    </Link>
                    <Link
                      href="/clinic/h1-audit?scope=mine"
                      className={`rounded px-2.5 py-1 font-medium ${
                        mineOnly
                          ? "bg-white text-teal-800 shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      My Prescriptions Only
                    </Link>
                  </div>
                )}
                <Badge variant="warning">Read-Only ({records.length})</Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {records.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                No Schedule H1 dispensations match the selected filter.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                      <th className="py-2 pr-3">Dispensed / Invoice</th>
                      <th className="py-2 px-3">Patient</th>
                      <th className="py-2 px-3">Prescribing Doctor</th>
                      <th className="py-2 px-3">Medicine &amp; Batch</th>
                      <th className="py-2 px-3 text-right">Qty (Units)</th>
                      <th className="py-2 pl-3">Recorded By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {records.map((rec) => (
                      <tr key={rec.id}>
                        <td className="py-2.5 pr-3">
                          <div className="text-xs text-slate-500">
                            {new Date(rec.dispensedAt).toLocaleString("en-IN")}
                          </div>
                          <div className="font-mono text-xs font-semibold text-slate-800">
                            {rec.salesInvoice.invoiceNumber}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">
                            {rec.patientName} ({rec.patientAge}y)
                          </div>
                          <div className="text-xs text-slate-500">{rec.patientAddress}</div>
                        </td>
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
                          {rec.dispensedQtyUnits}
                        </td>
                        <td className="py-2.5 pl-3 text-xs text-slate-600">
                          {rec.recordedBy.fullName}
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
    </div>
  );
}
