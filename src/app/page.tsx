import Link from "next/link";
import { ShieldCheck, Database, Pill, ClipboardList, ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const CORE_TABLES = [
  "tenants",
  "users",
  "patients",
  "consultations",
  "prescriptions",
  "distributors",
  "medicines",
  "inventory_batches",
  "purchase_invoices",
  "purchase_invoice_items",
  "sales_invoices",
  "sales_invoice_items",
  "schedule_h1_register",
  "audit_logs",
] as const;

export default function HomePage() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <header className="mb-10 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>Next.js App Router</Badge>
          <Badge variant="secondary">Prisma 6 + PostgreSQL</Badge>
          <Badge variant="warning">Rule 65 &amp; Schedule H1 Ready</Badge>
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">
          Clinic &amp; Medical Store Management Software
        </h1>
        <p className="max-w-2xl text-slate-600">
          Multi-tenant foundation initialized with strict TypeScript, integer base-unit stock math,
          exact-paisa GST calculation, FEFO batch guards, RBAC, and append-only compliance logs.
        </p>
        <div className="mt-2 flex flex-wrap gap-3">
          <Link
            href="/clinic"
            className="inline-flex h-10 items-center gap-2 rounded-md bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-800"
          >
            <span>Open Clinic OPD &amp; e-Rx</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/pharmacy"
            className="inline-flex h-10 items-center gap-2 rounded-md bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800"
          >
            <span>Open Pharmacy POS</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/pharmacy/grn"
            className="inline-flex h-10 items-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            Purchase GRN
          </Link>
          <Link
            href="/login"
            className="inline-flex h-10 items-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            Staff Sign In
          </Link>
        </div>
      </header>

      <section className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <Database className="mb-1 h-5 w-5 text-teal-700" />
            <CardTitle className="text-2xl">14</CardTitle>
            <CardDescription>Core multi-tenant tables</CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <ShieldCheck className="mb-1 h-5 w-5 text-teal-700" />
            <CardTitle className="text-2xl">6</CardTitle>
            <CardDescription>Server-enforced RBAC roles</CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <Pill className="mb-1 h-5 w-5 text-teal-700" />
            <CardTitle className="text-2xl">50</CardTitle>
            <CardDescription>Indian medicines seeded</CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <ClipboardList className="mb-1 h-5 w-5 text-teal-700" />
            <CardTitle className="text-2xl">0%</CardTitle>
            <CardDescription>Float money / stock math</CardDescription>
          </CardHeader>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Core Schema Tables</CardTitle>
          <CardDescription>
            Every tenant-scoped table is indexed with <code>tenantId</code> first and uses{" "}
            <code>Decimal(12, 2)</code> money + <code>Int</code> base units.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {CORE_TABLES.map((table) => (
              <Badge key={table} variant="outline" className="font-mono text-xs">
                {table}
              </Badge>
            ))}
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
