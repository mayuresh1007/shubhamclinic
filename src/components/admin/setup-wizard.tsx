"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Database,
  Printer,
  Save,
  SlidersHorizontal,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buildUpiPayUri, isValidUpiVpa } from "@/lib/domain/upi";

interface TenantSettingsData {
  id: string;
  name: string;
  legalName: string;
  gstin: string;
  stateCode: string;
  drugLicense20: string;
  drugLicense20B: string;
  drugLicense21: string;
  drugLicense21B: string;
  address: string;
  city: string;
  pincode: string;
  phone: string;
  email: string | null;
  currentFiscalYear: string;
  invoicePrefix: string;
  opdPrefix: string;
  debitNotePrefix: string;
  creditNotePrefix: string;
  poPrefix: string;
  setupCompletedAt: string | null;
  upiVpa: string | null;
  upiPayeeName: string | null;
  defaultPrintFormat: "THERMAL_80MM" | "A5" | "A4";
  defaultOpdFee: string;
  lowMarginThresholdPct: number;
  rateHikeAlertPct: number;
  nearExpiryAlertDays: number;
}

const STEPS = [
  { id: 1, title: "Store & Licenses", icon: Building2 },
  { id: 2, title: "Print & UPI QR", icon: Printer },
  { id: 3, title: "Prefixes & Alerts", icon: SlidersHorizontal },
  { id: 4, title: "Medicine Catalog", icon: Database },
] as const;

export function SetupWizard() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [stats, setStats] = useState({
    globalCatalogCount: 0,
    medicineCount: 0,
    distributorCount: 0,
  });

  const [form, setForm] = useState<TenantSettingsData>({
    id: "",
    name: "",
    legalName: "",
    gstin: "",
    stateCode: "27",
    drugLicense20: "",
    drugLicense20B: "",
    drugLicense21: "",
    drugLicense21B: "",
    address: "",
    city: "",
    pincode: "",
    phone: "",
    email: "",
    currentFiscalYear: "26-27",
    invoicePrefix: "INV",
    opdPrefix: "OPD",
    debitNotePrefix: "DN",
    creditNotePrefix: "CN",
    poPrefix: "PO",
    setupCompletedAt: null,
    upiVpa: "",
    upiPayeeName: "",
    defaultPrintFormat: "THERMAL_80MM",
    defaultOpdFee: "100.00",
    lowMarginThresholdPct: 10,
    rateHikeAlertPct: 5,
    nearExpiryAlertDays: 90,
  });

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/admin/settings");
        const data = (await res.json()) as {
          error?: string;
          settings?: TenantSettingsData;
          stats?: { globalCatalogCount: number; medicineCount: number; distributorCount: number };
        };
        if (!res.ok || !data.settings) {
          setError(data.error ?? "Failed to load store settings.");
          return;
        }
        setForm({
          ...data.settings,
          email: data.settings.email ?? "",
          upiVpa: data.settings.upiVpa ?? "",
          upiPayeeName: data.settings.upiPayeeName ?? "",
        });
        if (data.stats) setStats(data.stats);
      } catch {
        setError("Network error while loading store settings.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const derivedStateCode = /^\d{2}/.test(form.gstin.trim())
    ? form.gstin.trim().slice(0, 2)
    : form.stateCode;

  let upiPreview: string | null = null;
  if (form.upiVpa && isValidUpiVpa(form.upiVpa)) {
    try {
      upiPreview = buildUpiPayUri({
        vpa: form.upiVpa,
        payeeName: form.upiPayeeName || form.name || "Medical Store",
        amountPaise: 10000n,
        transactionNote: "Test Store UPI",
      });
    } catch {
      upiPreview = null;
    }
  }

  async function saveSettings(markComplete = false) {
    setError(null);
    setStatus(null);
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          legalName: form.legalName,
          gstin: form.gstin.trim().toUpperCase(),
          stateCode: derivedStateCode,
          drugLicense20: form.drugLicense20,
          drugLicense20B: form.drugLicense20B,
          drugLicense21: form.drugLicense21,
          drugLicense21B: form.drugLicense21B,
          address: form.address,
          city: form.city,
          pincode: form.pincode,
          phone: form.phone,
          email: form.email ?? "",
          invoicePrefix: form.invoicePrefix,
          opdPrefix: form.opdPrefix,
          debitNotePrefix: form.debitNotePrefix,
          creditNotePrefix: form.creditNotePrefix,
          poPrefix: form.poPrefix,
          defaultPrintFormat: form.defaultPrintFormat,
          defaultOpdFee: form.defaultOpdFee,
          upiVpa: form.upiVpa ?? "",
          upiPayeeName: form.upiPayeeName ?? "",
          lowMarginThresholdPct: form.lowMarginThresholdPct,
          rateHikeAlertPct: form.rateHikeAlertPct,
          nearExpiryAlertDays: form.nearExpiryAlertDays,
          markSetupCompleted: markComplete,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        issues?: Array<{ path: string; message: string }>;
        settings?: TenantSettingsData;
      };
      if (!res.ok || !data.settings) {
        const msg = data.issues?.[0]?.message;
        setError(msg ? `${data.error ?? "Validation error:"} ${msg}` : (data.error ?? "Save failed."));
        return;
      }
      setForm({
        ...data.settings,
        email: data.settings.email ?? "",
        upiVpa: data.settings.upiVpa ?? "",
        upiPayeeName: data.settings.upiPayeeName ?? "",
      });
      setStatus(
        markComplete
          ? "Store setup completed! Branding and compliance settings updated across the app."
          : "Store settings saved successfully.",
      );
      router.refresh();
    } catch {
      setError("Network error while saving settings.");
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void saveSettings(step === 4);
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 text-center text-sm text-slate-500">
        Loading store configuration...
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            Single-Store Setup &amp; Compliance Settings
          </h1>
          <p className="text-xs text-slate-600">
            Update your store name once here—it reflects dynamically across headers, receipts, and
            Rule 65 tax invoices.
          </p>
        </div>
        <Badge variant={form.setupCompletedAt ? "secondary" : "warning"}>
          {form.setupCompletedAt ? "Setup Complete" : "Setup Pending"}
        </Badge>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STEPS.map((s) => {
          const Icon = s.icon;
          const active = s.id === step;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setStep(s.id)}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                active
                  ? "border-teal-700 bg-teal-50 text-teal-900"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? "text-teal-700" : "text-slate-400"}`} />
              <span>
                {s.id}. {s.title}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          {error}
        </div>
      )}
      {status && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900" role="status">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{status}</span>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Step {step}: {STEPS.find((s) => s.id === step)?.title}
            </CardTitle>
            <CardDescription>
              All fields are validated with Zod and logged in append-only audit logs.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {step === 1 && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="store-name">Combined Store / Clinic Name *</Label>
                    <Input
                      id="store-name"
                      required
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="e.g. Bramhanath Care Clinic & Medicals"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="legal-name">Legal Entity Name *</Label>
                    <Input
                      id="legal-name"
                      required
                      value={form.legalName}
                      onChange={(e) => setForm({ ...form, legalName: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="store-gstin">GSTIN (15-character) *</Label>
                    <Input
                      id="store-gstin"
                      required
                      maxLength={15}
                      className="font-mono uppercase"
                      value={form.gstin}
                      onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="store-state">State Code (Auto)</Label>
                    <Input id="store-state" readOnly value={derivedStateCode} className="font-mono bg-slate-50" />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="dl-20">Drug License Form 20 (Retail) *</Label>
                    <Input
                      id="dl-20"
                      required
                      value={form.drugLicense20}
                      onChange={(e) => setForm({ ...form, drugLicense20: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="dl-20b">Drug License Form 20B (Wholesale) *</Label>
                    <Input
                      id="dl-20b"
                      required
                      value={form.drugLicense20B}
                      onChange={(e) => setForm({ ...form, drugLicense20B: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="dl-21">Drug License Form 21 (Schedule C/C1 Retail) *</Label>
                    <Input
                      id="dl-21"
                      required
                      value={form.drugLicense21}
                      onChange={(e) => setForm({ ...form, drugLicense21: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="dl-21b">Drug License Form 21B (Wholesale C/C1) *</Label>
                    <Input
                      id="dl-21b"
                      required
                      value={form.drugLicense21B}
                      onChange={(e) => setForm({ ...form, drugLicense21B: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1 sm:col-span-3">
                    <Label htmlFor="store-address">Registered Address *</Label>
                    <Input
                      id="store-address"
                      required
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="store-city">City *</Label>
                    <Input
                      id="store-city"
                      required
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="store-pincode">Pincode *</Label>
                    <Input
                      id="store-pincode"
                      required
                      maxLength={6}
                      value={form.pincode}
                      onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="store-phone">Phone *</Label>
                    <Input
                      id="store-phone"
                      required
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="store-email">Store Email (Optional)</Label>
                  <Input
                    id="store-email"
                    type="email"
                    value={form.email ?? ""}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="print-format">Default Pharmacy Invoice Print Format</Label>
                    <select
                      id="print-format"
                      value={form.defaultPrintFormat}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          defaultPrintFormat: e.target.value as "THERMAL_80MM" | "A5" | "A4",
                        })
                      }
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                    >
                      <option value="THERMAL_80MM">80mm Thermal Roll</option>
                      <option value="A5">A5 GST Tax Invoice</option>
                      <option value="A4">A4 GST Tax Invoice</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="default-opd-fee">Default OPD Consultation Fee (₹ · Entry 74)</Label>
                    <Input
                      id="default-opd-fee"
                      value={form.defaultOpdFee}
                      onChange={(e) => setForm({ ...form, defaultOpdFee: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="upi-vpa">Store UPI ID (for dynamic QR)</Label>
                    <Input
                      id="upi-vpa"
                      value={form.upiVpa ?? ""}
                      onChange={(e) => setForm({ ...form, upiVpa: e.target.value })}
                      placeholder="e.g. bramhanathmedical@okaxis"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="upi-payee">UPI Payee Display Name</Label>
                    <Input
                      id="upi-payee"
                      value={form.upiPayeeName ?? ""}
                      onChange={(e) => setForm({ ...form, upiPayeeName: e.target.value })}
                      placeholder="e.g. Bramhanath Medical"
                    />
                  </div>
                </div>

                {upiPreview && (
                  <div className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-xs text-teal-900">
                    <p className="font-semibold">Dynamic UPI URI Valid (₹100.00 test):</p>
                    <p className="mt-1 break-all font-mono">{upiPreview}</p>
                  </div>
                )}
              </>
            )}

            {step === 3 && (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label htmlFor="pfx-inv">Sales Invoice Prefix</Label>
                    <Input
                      id="pfx-inv"
                      className="font-mono uppercase"
                      value={form.invoicePrefix}
                      onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value.toUpperCase() })}
                    />
                    <p className="text-[11px] text-slate-500">
                      Sample: {form.invoicePrefix || "INV"}/{form.currentFiscalYear}/00001
                    </p>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="pfx-opd">OPD Receipt Prefix</Label>
                    <Input
                      id="pfx-opd"
                      className="font-mono uppercase"
                      value={form.opdPrefix}
                      onChange={(e) => setForm({ ...form, opdPrefix: e.target.value.toUpperCase() })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="pfx-po">Purchase Order Prefix</Label>
                    <Input
                      id="pfx-po"
                      className="font-mono uppercase"
                      value={form.poPrefix}
                      onChange={(e) => setForm({ ...form, poPrefix: e.target.value.toUpperCase() })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="pfx-dn">Debit Note Prefix (Expiry Returns)</Label>
                    <Input
                      id="pfx-dn"
                      className="font-mono uppercase"
                      value={form.debitNotePrefix}
                      onChange={(e) => setForm({ ...form, debitNotePrefix: e.target.value.toUpperCase() })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="pfx-cn">Credit Note Prefix (Cust Returns)</Label>
                    <Input
                      id="pfx-cn"
                      className="font-mono uppercase"
                      value={form.creditNotePrefix}
                      onChange={(e) => setForm({ ...form, creditNotePrefix: e.target.value.toUpperCase() })}
                    />
                  </div>
                </div>

                <div className="grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label htmlFor="thr-margin">Low-Margin Alert (%)</Label>
                    <Input
                      id="thr-margin"
                      type="number"
                      min={0}
                      max={80}
                      step={0.5}
                      value={form.lowMarginThresholdPct}
                      onChange={(e) =>
                        setForm({ ...form, lowMarginThresholdPct: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="thr-hike">Rate-Hike Alert (%)</Label>
                    <Input
                      id="thr-hike"
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={form.rateHikeAlertPct}
                      onChange={(e) =>
                        setForm({ ...form, rateHikeAlertPct: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="thr-expiry">Near-Expiry Radar (Days)</Label>
                    <Input
                      id="thr-expiry"
                      type="number"
                      min={15}
                      max={365}
                      step={1}
                      value={form.nearExpiryAlertDays}
                      onChange={(e) =>
                        setForm({ ...form, nearExpiryAlertDays: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>
              </>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <p className="text-xs text-slate-500">Active Store Medicines</p>
                    <p className="text-2xl font-bold text-slate-900">{stats.medicineCount}</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <p className="text-xs text-slate-500">Pre-Loaded Indian Catalog</p>
                    <p className="text-2xl font-bold text-teal-800">{stats.globalCatalogCount}</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <p className="text-xs text-slate-500">Active Distributors</p>
                    <p className="text-2xl font-bold text-slate-900">{stats.distributorCount}</p>
                  </div>
                </div>

                <div className="rounded-lg border border-teal-200 bg-teal-50/60 p-4 text-sm text-slate-700">
                  <p className="font-semibold text-teal-900">Ready to manage medicines &amp; staff</p>
                  <p className="mt-1 text-xs">
                    Import additional Indian brands (including Schedule X examples, chronic cardiac/diabetes drugs, and substitutes) directly from your Medicine Master.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link
                      href="/pharmacy/medicines"
                      className="inline-flex h-8 items-center rounded-md bg-teal-700 px-3 text-xs font-medium text-white hover:bg-teal-800"
                    >
                      Open Medicine Master &amp; Catalog Import
                    </Link>
                    <Link
                      href="/admin/staff"
                      className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Manage Staff Accounts
                    </Link>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <Button
                type="button"
                variant="outline"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Previous</span>
              </Button>

              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" disabled={saving} onClick={() => void saveSettings(false)}>
                  <Save className="h-4 w-4" />
                  <span>{saving ? "Saving..." : "Save Draft"}</span>
                </Button>

                {step < 4 ? (
                  <Button type="button" onClick={() => setStep((s) => Math.min(4, s + 1))}>
                    <span>Next Step</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button type="submit" disabled={saving}>
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{saving ? "Completing..." : "Save & Mark Setup Complete"}</span>
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </form>
    </main>
  );
}
