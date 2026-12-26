import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { hasPermission, scopeToTenant } from "@/lib/auth/rbac";
import { getRequestAppSurface } from "@/lib/auth/request-surface";
import { getVerifiedServerSession } from "@/lib/auth/server-session";
import { getServerStoreBrand } from "@/lib/domain/tenant-brand-server";
import { ClinicNav } from "@/components/clinic/clinic-nav";
import { ErxBuilder, type ErxItemState, type VitalsState } from "@/components/clinic/erx-builder";
import type { InstructionLang } from "@/lib/domain/erx-templates";

export default async function ErxPage({
  params,
}: {
  params: Promise<{ consultationId: string }>;
}) {
  const [surface, session, brand] = await Promise.all([
    getRequestAppSurface(),
    getVerifiedServerSession(),
    getServerStoreBrand(),
  ]);
  if (!session) {
    redirect("/login");
  }

  if (!hasPermission(session.role, "prescriptions:write")) {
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
              Only a <strong>DOCTOR</strong> or <strong>OWNER</strong> can author and hand off
              e-Prescriptions.
            </p>
          </div>
        </main>
      </div>
    );
  }

  const { consultationId } = await params;
  const consultation = await prisma.consultation.findFirst({
    where: scopeToTenant(session, { id: consultationId }),
    include: {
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

  const initialVitals = ((consultation.vitalsJson as VitalsState | null) ?? {}) satisfies VitalsState;
  const rx = consultation.prescription;

  return (
    <div className="min-h-screen bg-slate-50">
      <ClinicNav
        fullName={session.fullName}
        role={session.role}
        brandName={brand.clinicName}
        showCrossAppSwitch={surface === "COMBINED"}
      />
      <ErxBuilder
        consultationId={consultation.id}
        receiptNumber={consultation.receiptNumber}
        chiefComplaint={consultation.chiefComplaint}
        consultationBilling={{
          consultationFee: consultation.consultationFee.toFixed(2),
          cashAmount: consultation.cashAmount.toFixed(2),
          upiAmount: consultation.upiAmount.toFixed(2),
          paymentMode:
            consultation.paymentMode === "UPI" ||
            consultation.paymentMode === "SPLIT" ||
            consultation.paymentMode === "CREDIT"
              ? consultation.paymentMode
              : "CASH",
          paymentStatus: consultation.paymentStatus,
        }}
        patient={{
          uhid: consultation.patient.uhid,
          fullName: consultation.patient.fullName,
          age: consultation.patient.age,
          gender: consultation.patient.gender,
          allergies: consultation.patient.allergies,
          chronicConditions: consultation.patient.chronicConditions,
        }}
        doctor={{
          fullName: consultation.doctor.fullName,
          doctorQualification: consultation.doctor.doctorQualification,
          medicalCouncilRegNo: consultation.doctor.medicalCouncilRegNo,
        }}
        initialVitals={initialVitals}
        initialPrescription={
          rx
            ? {
                id: rx.id,
                prescriptionNumber: rx.prescriptionNumber,
                diagnosis: rx.diagnosis,
                instructionLanguage: rx.instructionLanguage as InstructionLang,
                notes: rx.notes,
                pharmacyHandoffStatus: rx.pharmacyHandoffStatus,
                followUpDate: rx.followUpDate
                  ? rx.followUpDate.toISOString().slice(0, 10)
                  : null,
                vitals: ((rx.vitalsJson as VitalsState | null) ?? initialVitals) satisfies VitalsState,
                items: (Array.isArray(rx.itemsJson) ? rx.itemsJson : []) as unknown as ErxItemState[],
              }
            : null
        }
      />
    </div>
  );
}
