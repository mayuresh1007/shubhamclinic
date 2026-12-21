import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/auth/rbac";
import { getVerifiedServerSession } from "@/lib/auth/server-session";
import { ClinicNav } from "@/components/clinic/clinic-nav";
import { GrnWorkspace } from "@/components/pharmacy/grn-workspace";

export default async function PurchaseGrnPage() {
  const session = await getVerifiedServerSession();
  if (!session) {
    redirect("/login");
  }

  if (!hasPermission(session.role, "inventory:grn")) {
    return (
      <div className="min-h-screen bg-slate-50">
        <ClinicNav fullName={session.fullName} role={session.role} />
        <main className="mx-auto max-w-xl px-6 py-16">
          <div className="rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm">
            <h1 className="text-lg font-semibold text-red-700">Access Restricted (403)</h1>
            <p className="mt-2 text-sm text-slate-600">
              Role <span className="font-mono font-semibold">{session.role}</span> does not have
              Purchase GRN intake access.
            </p>
          </div>
        </main>
      </div>
    );
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: session.tenantId },
    select: { stateCode: true },
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <ClinicNav fullName={session.fullName} role={session.role} />
      <GrnWorkspace tenantStateCode={tenant?.stateCode ?? "27"} />
    </div>
  );
}
