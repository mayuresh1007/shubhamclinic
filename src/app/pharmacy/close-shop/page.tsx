import { redirect } from "next/navigation";
import { hasPermission } from "@/lib/auth/rbac";
import { getRequestAppSurface } from "@/lib/auth/request-surface";
import { getVerifiedServerSession } from "@/lib/auth/server-session";
import { getServerStoreBrand } from "@/lib/domain/tenant-brand-server";
import { PharmacyNav } from "@/components/pharmacy/pharmacy-nav";
import { CloseShopWorkspace } from "@/components/pharmacy/close-shop-workspace";

export default async function CloseShopPage() {
  const [surface, session, brand] = await Promise.all([
    getRequestAppSurface(),
    getVerifiedServerSession(),
    getServerStoreBrand(),
  ]);
  if (!session) {
    redirect("/login");
  }

  const allowed =
    hasPermission(session.role, "pos:bill") ||
    hasPermission(session.role, "tenant:manage") ||
    hasPermission(session.role, "reports:gst");

  if (!allowed) {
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
              Role <span className="font-mono font-semibold">{session.role}</span> cannot access the
              Daily Closing dashboard.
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
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <CloseShopWorkspace />
      </main>
    </div>
  );
}
