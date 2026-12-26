import { redirect } from "next/navigation";
import { hasPermission } from "@/lib/auth/rbac";
import { getRequestAppSurface } from "@/lib/auth/request-surface";
import { getVerifiedServerSession } from "@/lib/auth/server-session";
import { getServerStoreBrand } from "@/lib/domain/tenant-brand-server";
import { ClinicNav } from "@/components/clinic/clinic-nav";
import { OpdWorkspace } from "@/components/clinic/opd-workspace";

export default async function ClinicPage() {
  const [surface, session, brand] = await Promise.all([
    getRequestAppSurface(),
    getVerifiedServerSession(),
    getServerStoreBrand(),
  ]);
  if (!session) {
    redirect("/login");
  }

  if (!hasPermission(session.role, "consultations:write") && !hasPermission(session.role, "prescriptions:write")) {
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
              Clinic OPD access.
            </p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <ClinicNav
        fullName={session.fullName}
        role={session.role}
        brandName={brand.clinicName}
        showCrossAppSwitch={surface === "COMBINED"}
      />
      <OpdWorkspace role={session.role} />
    </div>
  );
}
