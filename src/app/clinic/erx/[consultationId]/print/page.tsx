import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { hasPermission, scopeToTenant } from "@/lib/auth/rbac";
import { getVerifiedServerSession } from "@/lib/auth/server-session";
import { PrintControls } from "@/components/clinic/print-controls";
import type { ErxItemState, VitalsState } from "@/components/clinic/erx-builder";
import { getClinicDisplayName } from "@/lib/domain/tenant-display";

export default async function ErxPrintPage({
  params,
}: {
  params: Promise<{ consultationId: string }>;
}) {
  const session = await getVerifiedServerSession();
  if (!session) {
    redirect("/login");
  }
  if (!hasPermission(session.role, "prescriptions:write")) {
    return (
      <main className="mx-auto max-w-xl px-6 py-16">
        <div className="rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold text-red-700">Access Restricted (403)</h1>
          <p className="mt-2 text-sm text-slate-600">
            Role <span className="font-mono font-semibold">{session.role}</span> cannot view or
            print clinical e-Prescriptions.
          </p>
        </div>
      </main>
    );
  }

  const { consultationId } = await params;
  const consultation = await prisma.consultation.findFirst({
    where: scopeToTenant(session, { id: consultationId }),
    include: {
      tenant: true,
      patient: true,
      doctor: {
        select: {
          fullName: true,
          doctorQualification: true,
          medicalCouncilRegNo: true,
        },
      },
      prescription: true,
    },
  });

  if (!consultation) {
    notFound();
  }

  const rx = consultation.prescription;
  const vitals = (rx?.vitalsJson ?? consultation.vitalsJson ?? {}) as VitalsState;
  const items = (Array.isArray(rx?.itemsJson) ? rx.itemsJson : []) as unknown as ErxItemState[];
  const lang = rx?.instructionLanguage ?? "EN";

  return (
    <PrintControls
      actions={
        <Link
          key="back-erx"
          href={`/clinic/erx/${consultation.id}`}
          className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Back to e-Rx Builder
        </Link>
      }
    >
      <article className="space-y-5 text-slate-900">
        {/* Branded Clinic Letterhead */}
        <header className="flex items-start justify-between gap-4 border-b-2 border-teal-800 pb-4">
          <div>
            <h1 className="text-xl font-bold text-teal-900">
              {getClinicDisplayName(consultation.tenant.name)}
            </h1>
            <p className="text-xs text-slate-600">
              {consultation.tenant.address}, {consultation.tenant.city} -{" "}
              {consultation.tenant.pincode}
            </p>
            <p className="text-xs text-slate-600">Tel: {consultation.tenant.phone}</p>
          </div>
          <div className="text-right">
            <p className="text-sm font-bold">{consultation.doctor.fullName}</p>
            <p className="text-xs text-slate-700">
              {consultation.doctor.doctorQualification ?? "MBBS"}
            </p>
            <p className="text-xs text-slate-600">
              Reg. No: {consultation.doctor.medicalCouncilRegNo ?? "N/A"}
            </p>
            <p className="mt-1 font-mono text-xs text-slate-500">
              {rx?.prescriptionNumber ?? consultation.receiptNumber} ·{" "}
              {new Date(consultation.visitDate).toLocaleDateString("en-IN")}
            </p>
          </div>
        </header>

        {/* Patient Details & Allergies */}
        <section className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
          <div>
            <span className="font-semibold">Patient:</span> {consultation.patient.fullName} (
            {consultation.patient.uhid}) · {consultation.patient.age}y /{" "}
            {consultation.patient.gender}
          </div>
          {consultation.patient.allergies.length > 0 && (
            <div className="font-semibold text-red-700">
              Allergies: {consultation.patient.allergies.join(", ")}
            </div>
          )}
        </section>

        {/* Vitals Strip */}
        {(vitals.bpSystolic || vitals.pulseBpm || vitals.tempF || vitals.spo2 || vitals.weightKg) && (
          <section className="flex flex-wrap gap-4 border-b border-slate-200 pb-3 text-xs text-slate-700">
            <span className="font-semibold uppercase text-slate-500">Vitals:</span>
            {vitals.bpSystolic && vitals.bpDiastolic && (
              <span>
                BP: <strong>{vitals.bpSystolic}/{vitals.bpDiastolic}</strong> mmHg
              </span>
            )}
            {vitals.pulseBpm && (
              <span>
                Pulse: <strong>{vitals.pulseBpm}</strong> bpm
              </span>
            )}
            {vitals.tempF && (
              <span>
                Temp: <strong>{vitals.tempF}</strong> °F
              </span>
            )}
            {vitals.spo2 && (
              <span>
                SpO₂: <strong>{vitals.spo2}%</strong>
              </span>
            )}
            {vitals.weightKg && (
              <span>
                Wt: <strong>{vitals.weightKg}</strong> kg
              </span>
            )}
          </section>
        )}

        {/* Diagnosis */}
        {(rx?.diagnosis || consultation.diagnosis) && (
          <section className="text-sm">
            <span className="font-semibold text-slate-700">Diagnosis: </span>
            <span>{rx?.diagnosis ?? consultation.diagnosis}</span>
          </section>
        )}

        {/* Rx Table */}
        <section>
          <p className="mb-2 text-lg font-serif font-bold text-teal-900">℞</p>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-600">
                <th className="py-2">#</th>
                <th className="py-2">Medicine</th>
                <th className="py-2">Dosage &amp; Instructions ({lang})</th>
                <th className="py-2 text-right">Qty</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => {
                const instruction =
                  lang === "MR"
                    ? item.instructionMr
                    : lang === "HI"
                      ? item.instructionHi
                      : item.instructionEn;
                return (
                  <tr key={`${item.medicineName}-${idx}`} className="border-b border-slate-200">
                    <td className="py-2.5 text-xs text-slate-500">{idx + 1}</td>
                    <td className="py-2.5">
                      <div className="font-semibold">{item.medicineName}</div>
                      {item.genericName && (
                        <div className="text-xs text-slate-500">{item.genericName}</div>
                      )}
                    </td>
                    <td className="py-2.5">
                      <div>{instruction}</div>
                      {item.customNote && (
                        <div className="text-xs text-slate-500">{item.customNote}</div>
                      )}
                    </td>
                    <td className="py-2.5 text-right font-mono">{item.qtyUnits}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* Advice & Follow-up */}
        {(rx?.notes || rx?.followUpDate) && (
          <section className="space-y-1 rounded border border-slate-200 p-3 text-xs">
            {rx.notes && (
              <p>
                <strong>Advice:</strong> {rx.notes}
              </p>
            )}
            {rx.followUpDate && (
              <p>
                <strong>Follow-up:</strong>{" "}
                {new Date(rx.followUpDate).toLocaleDateString("en-IN")}
              </p>
            )}
          </section>
        )}

        <footer className="flex items-end justify-between border-t border-slate-200 pt-6 text-xs text-slate-500">
          <span>
            Pharmacy Handoff: <strong>{rx?.pharmacyHandoffStatus ?? "DRAFT"}</strong>
          </span>
          <div className="text-right">
            <p className="font-semibold text-slate-800">{consultation.doctor.fullName}</p>
            <p>
              {consultation.doctor.doctorQualification ?? "MBBS"} ·{" "}
              {consultation.doctor.medicalCouncilRegNo ?? ""}
            </p>
          </div>
        </footer>
      </article>
    </PrintControls>
  );
}
