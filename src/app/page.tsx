import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Pill, ShieldCheck, Stethoscope } from "lucide-react";
import { getRequestAppSurface } from "@/lib/auth/request-surface";
import { getVerifiedServerSession } from "@/lib/auth/server-session";
import { defaultRouteForRole, isRoleAllowedOnSurface } from "@/lib/domain/app-surface";
import { getServerStoreBrand } from "@/lib/domain/tenant-brand-server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default async function HomePage() {
  const [surface, session, brand] = await Promise.all([
    getRequestAppSurface(),
    getVerifiedServerSession(),
    getServerStoreBrand(),
  ]);

  if (session && isRoleAllowedOnSurface(session.role, surface)) {
    redirect(defaultRouteForRole(session.role, surface));
  }

  if (surface === "CLINIC" || surface === "PHARMACY") {
    redirect("/login");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-12">
      <div className="w-full max-w-4xl space-y-8">
        <header className="space-y-3 text-center">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Badge>{brand.shortName}</Badge>
            <Badge variant="secondary">Modular Workspaces</Badge>
            <Badge variant="warning">Rule 65 · Schedule H1 · Entry 74</Badge>
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            Select Your Workspace
          </h1>
          <p className="mx-auto max-w-xl text-sm text-slate-600">
            Clinic OPD and Medical Store operate as isolated role-based portals over a shared,
            tenant-scoped PostgreSQL database.
          </p>
        </header>

        <section className="grid gap-6 md:grid-cols-2">
          <Card className="border-teal-200 transition-shadow hover:shadow-md">
            <CardHeader>
              <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                <Stethoscope className="h-5 w-5" />
              </div>
              <CardTitle>Clinic OPD &amp; e-Rx</CardTitle>
              <CardDescription>
                For Doctors, Receptionists, and Owners managing outpatient consultations.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <ul className="space-y-1.5 text-sm text-slate-600">
                <li>• Family profile search &amp; DPDP patient consent</li>
                <li>• Token queue &amp; Entry 74 GST-exempt receipts</li>
                <li>• Trilingual (EN / MR / HI) e-Rx &amp; Pharmacy handoff</li>
                <li>• Read-only Schedule H1 audit view</li>
              </ul>
              <Link
                href="/login?next=%2Fclinic"
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-800"
              >
                <span>Sign In to Clinic</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </CardContent>
          </Card>

          <Card className="border-slate-300 transition-shadow hover:shadow-md">
            <CardHeader>
              <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-900">
                <Pill className="h-5 w-5" />
              </div>
              <CardTitle>Medical Store &amp; Pharmacy</CardTitle>
              <CardDescription>
                For Pharmacists, Inventory Managers, Accountants, and Owners.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <ul className="space-y-1.5 text-sm text-slate-600">
                <li>• Keyboard-first POS (F2 / Enter / F10) &amp; barcode scan</li>
                <li>• FEFO batch auto-pick &amp; expired stock hard block</li>
                <li>• Distributor GRN (10+1 free schemes) &amp; stock alerts</li>
                <li>• Rule 65 GST billing &amp; statutory Schedule H1 register</li>
              </ul>
              <Link
                href="/login?next=%2Fpharmacy"
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800"
              >
                <span>Sign In to Medical Store</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </CardContent>
          </Card>
        </section>

        <p className="flex items-center justify-center gap-1.5 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 text-teal-700" />
          <span>Multi-tenant isolation, server-side RBAC, and append-only audit logs enforced.</span>
        </p>
      </div>
    </main>
  );
}
