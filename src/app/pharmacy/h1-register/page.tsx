import { redirect } from "next/navigation";
import { hasPermission } from "@/lib/auth/rbac";
import { getRequestAppSurface } from "@/lib/auth/request-surface";
import { getVerifiedServerSession } from "@/lib/auth/server-session";
import { getServerStoreBrand } from "@/lib/domain/tenant-brand-server";
import { PharmacyNav } from "@/components/pharmacy/pharmacy-nav";
import { ComplianceRegistersWorkspace } from "@/components/pharmacy/compliance-registers-workspace";

export default async function ScheduleH1RegisterPage() {
  const [surface, session, brand] = await Promise.all([
    getRequestAppSurface(),
    getVerifiedServerSession(),
    getServerStoreBrand(),
  ]);
  if (!session) {
    redirect("/login");
  }

  if (!hasPermission(session.role, "h1_register:read")) {
    return (
      <div className="min-h-screen bg-slate-50">
        <PharmacyNav
          fullName={session.fullName}
          role={session.role}
          brandName={brand.medicalStoreName}
          showCrossAppSwitch={surface === "COMBINED"}
        />
        <main className="mx-auto max-w-xl px-6 py-16">
          <div className="rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm">
            <h1 className="text-lg font-semibold text-red-700">Access Restricted (403)</h1>
            <p className="mt-2 text-sm text-slate-600">
              Role <span className="font-mono font-semibold">{session.role}</span> does not have
              Schedule H1/X register access.
            </p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <PharmacyNav
        fullName={session.fullName}
        role={session.role}
        brandName={brand.medicalStoreName}
        showCrossAppSwitch={surface === "COMBINED"}
      />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <ComplianceRegistersWorkspace />
      </main>
    </div>
  );
}
