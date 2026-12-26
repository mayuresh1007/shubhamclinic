"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Database, Download, Pencil, Plus, Power, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DOSAGE_FORMS } from "@/lib/validation/admin";

interface TenantMedicineRow {
  id: string;
  skuCode: string;
  barcode: string | null;
  brandName: string;
  genericName: string;
  normalizedSaltKey: string | null;
  manufacturer: string;
  composition: string;
  hsnCode: string;
  gstRate: number;
  scheduleType: "OTC" | "H" | "H1" | "X";
  dosageForm: (typeof DOSAGE_FORMS)[number];
  packLabel: string;
  unitsPerStrip: number;
  reorderLevelUnits: number;
  maxStockLevelUnits: number | null;
  defaultRackLocation: string | null;
  isChronic: boolean;
  defaultRefillDays: number | null;
  isActive: boolean;
  sellableUnits: number;
}

interface GlobalCatalogRow {
  id: string;
  catalogCode: string;
  brandName: string;
  genericName: string;
  manufacturer: string;
  composition: string;
  hsnCode: string;
  gstRate: number;
  scheduleType: "OTC" | "H" | "H1" | "X";
  dosageForm: string;
  packLabel: string;
  unitsPerStrip: number;
  isChronic: boolean;
  alreadyImported: boolean;
}

const EMPTY_FORM = {
  skuCode: "",
  barcode: "",
  brandName: "",
  genericName: "",
  manufacturer: "",
  composition: "",
  hsnCode: "30049099",
  gstRate: 5,
  scheduleType: "OTC" as "OTC" | "H" | "H1" | "X",
  dosageForm: "TABLET" as (typeof DOSAGE_FORMS)[number],
  packLabel: "Strip of 10 Tablets",
  unitsPerStrip: 10,
  reorderLevelUnits: 30,
  maxStockLevelUnits: "",
  defaultRackLocation: "",
  isChronic: false,
  defaultRefillDays: "",
};

export function MedicinesWorkspace() {
  const [tab, setTab] = useState<"store" | "global">("store");
  const [query, setQuery] = useState("");
  const [schedule, setSchedule] = useState("");
  const [medicines, setMedicines] = useState<TenantMedicineRow[]>([]);
  const [globalItems, setGlobalItems] = useState<GlobalCatalogRow[]>([]);
  const [selectedImportIds, setSelectedImportIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingMed, setEditingMed] = useState<TenantMedicineRow | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const loadStoreMedicines = useCallback(async () => {
    const params = new URLSearchParams({ limit: "150", includeInactive: "true" });
    if (query.trim()) params.set("q", query.trim());
    if (schedule) params.set("schedule", schedule);
    const res = await fetch(`/api/pharmacy/medicines?${params.toString()}`);
    if (res.ok) {
      const data = (await res.json()) as { medicines: TenantMedicineRow[] };
      setMedicines(data.medicines);
    }
  }, [query, schedule]);

  const loadGlobalCatalog = useCallback(async () => {
    const params = new URLSearchParams({ source: "global", limit: "150" });
    if (query.trim()) params.set("q", query.trim());
    if (schedule) params.set("schedule", schedule);
    const res = await fetch(`/api/pharmacy/medicines?${params.toString()}`);
    if (res.ok) {
      const data = (await res.json()) as { items: GlobalCatalogRow[] };
      setGlobalItems(data.items);
    }
  }, [query, schedule]);

  useEffect(() => {
    setLoading(true);
    const timer = setTimeout(() => {
      void (async () => {
        if (tab === "store") {
          await loadStoreMedicines();
        } else {
          await loadGlobalCatalog();
        }
        setLoading(false);
      })();
    }, 150);
    return () => clearTimeout(timer);
  }, [tab, loadStoreMedicines, loadGlobalCatalog]);

  function openCreate() {
    setError(null);
    setEditingMed(null);
    setForm(EMPTY_FORM);
    setModalMode("create");
  }

  function openEdit(med: TenantMedicineRow) {
    setError(null);
    setEditingMed(med);
    setForm({
      skuCode: med.skuCode,
      barcode: med.barcode ?? "",
      brandName: med.brandName,
      genericName: med.genericName,
      manufacturer: med.manufacturer,
      composition: med.composition,
      hsnCode: med.hsnCode,
      gstRate: med.gstRate,
      scheduleType: med.scheduleType,
      dosageForm: med.dosageForm,
      packLabel: med.packLabel,
      unitsPerStrip: med.unitsPerStrip,
      reorderLevelUnits: med.reorderLevelUnits,
      maxStockLevelUnits: med.maxStockLevelUnits ? String(med.maxStockLevelUnits) : "",
      defaultRackLocation: med.defaultRackLocation ?? "",
      isChronic: med.isChronic,
      defaultRefillDays: med.defaultRefillDays ? String(med.defaultRefillDays) : "",
    });
    setModalMode("edit");
  }

  async function handleSaveMedicine(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setStatus(null);
    setSaving(true);
    try {
      const payload = {
        ...(modalMode === "create" && form.skuCode.trim() ? { skuCode: form.skuCode.trim() } : {}),
        barcode: form.barcode,
        brandName: form.brandName,
        genericName: form.genericName,
        manufacturer: form.manufacturer,
        composition: form.composition,
        hsnCode: form.hsnCode,
        gstRate: Number(form.gstRate),
        scheduleType: form.scheduleType,
        dosageForm: form.dosageForm,
        packLabel: form.packLabel,
        unitsPerStrip: Number(form.unitsPerStrip),
        reorderLevelUnits: Number(form.reorderLevelUnits),
        maxStockLevelUnits: form.maxStockLevelUnits ? Number(form.maxStockLevelUnits) : null,
        defaultRackLocation: form.defaultRackLocation,
        isChronic: form.isChronic,
        defaultRefillDays: form.defaultRefillDays ? Number(form.defaultRefillDays) : null,
      };

      const isEdit = modalMode === "edit" && editingMed;
      const res = await fetch(
        isEdit ? `/api/pharmacy/medicines/${editingMed.id}` : "/api/pharmacy/medicines",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = (await res.json()) as { error?: string; issues?: Array<{ message: string }> };
      if (!res.ok) {
        setError(data.issues?.[0]?.message ?? data.error ?? "Failed to save medicine.");
        return;
      }

      setModalMode(null);
      setStatus(isEdit ? `Updated ${form.brandName}.` : `Added ${form.brandName} to store catalog.`);
      await loadStoreMedicines();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(med: TenantMedicineRow) {
    setError(null);
    const res = await fetch(`/api/pharmacy/medicines/${med.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !med.isActive }),
    });
    if (!res.ok) {
      const data = (await res.json()) as { error?: string };
      setError(data.error ?? "Failed to update status.");
      return;
    }
    setStatus(`${med.brandName} marked ${med.isActive ? "inactive" : "active"}.`);
    await loadStoreMedicines();
  }

  async function handleImportSelected() {
    if (selectedImportIds.length === 0) return;
    setError(null);
    setStatus(null);
    setSaving(true);
    try {
      const res = await fetch("/api/pharmacy/medicines/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ catalogIds: selectedImportIds }),
      });
      const data = (await res.json()) as {
        error?: string;
        imported?: Array<{ brandName: string }>;
        skipped?: string[];
      };
      if (!res.ok) {
        setError(data.error ?? "Import failed.");
        return;
      }
      setStatus(
        `Imported ${data.imported?.length ?? 0} medicine(s)${data.skipped?.length ? `, skipped ${data.skipped.length} duplicate(s)` : ""}.`,
      );
      setSelectedImportIds([]);
      await loadGlobalCatalog();
    } finally {
      setSaving(false);
    }
  }

  function scheduleBadgeVariant(scheduleType: string) {
    if (scheduleType === "X") return "destructive";
    if (scheduleType === "H1") return "warning";
    return "outline";
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Database className="h-5 w-5 text-teal-700" />
            <span>Medicine Master &amp; Indian Reference Catalog</span>
          </h1>
          <p className="text-xs text-slate-600">
            Manage SKUs, barcodes, HSN, GST (0/5/12/18%), Schedule OTC/H/H1/X, rack defaults, and
            Min/Max reorder thresholds.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant={tab === "store" ? "default" : "outline"} size="sm" onClick={() => setTab("store")}>
            Store Catalog ({medicines.length})
          </Button>
          <Button type="button" variant={tab === "global" ? "default" : "outline"} size="sm" onClick={() => setTab("global")}>
            <Download className="h-3.5 w-3.5" />
            <span>Import Indian Catalog</span>
          </Button>
          {tab === "store" && (
            <Button type="button" size="sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" />
              <span>Add Medicine</span>
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          {error}
        </div>
      )}
      {status && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900" role="status">
          {status}
        </div>
      )}

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="pl-9"
                placeholder="Search brand, generic salt, manufacturer, SKU, or barcode..."
              />
            </div>
            <select
              aria-label="Filter by schedule type"
              value={schedule}
              onChange={(e) => setSchedule(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium"
            >
              <option value="">All Schedules</option>
              <option value="OTC">OTC</option>
              <option value="H">Schedule H</option>
              <option value="H1">Schedule H1</option>
              <option value="X">Schedule X</option>
            </select>
            {tab === "global" && (
              <Button
                type="button"
                size="sm"
                disabled={saving || selectedImportIds.length === 0}
                onClick={() => void handleImportSelected()}
              >
                <Download className="h-3.5 w-3.5" />
                <span>Import Selected ({selectedImportIds.length})</span>
              </Button>
            )}
          </div>
          {tab === "global" && (
            <CardDescription>
              Pre-loaded Indian reference drugs (including Schedule X and chronic diabetes/cardiac
              brands). Imported rows start with 0 stock—add stock via Opening Stock or GRN.
            </CardDescription>
          )}
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="py-8 text-center text-sm text-slate-500">Loading catalog...</p>
          ) : tab === "store" ? (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left uppercase text-slate-500">
                    <th className="py-2 pr-3">Medicine / Salt</th>
                    <th className="py-2 px-2">HSN / GST</th>
                    <th className="py-2 px-2">Schedule</th>
                    <th className="py-2 px-2">Pack / Rack</th>
                    <th className="py-2 px-2 text-right">Stock / Min</th>
                    <th className="py-2 pl-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {medicines.map((med) => (
                    <tr key={med.id} className={!med.isActive ? "opacity-55" : ""}>
                      <td className="py-2.5 pr-3">
                        <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900">
                          <span>{med.brandName}</span>
                          {med.isChronic && (
                            <Badge variant="secondary" className="text-[10px]">
                              Chronic
                            </Badge>
                          )}
                          {!med.isActive && (
                            <Badge variant="destructive" className="text-[10px]">
                              Inactive
                            </Badge>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {med.genericName} · {med.skuCode}
                          {med.barcode ? ` · ${med.barcode}` : ""}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 font-mono">
                        {med.hsnCode}
                        <div className="text-slate-500">{med.gstRate}% GST</div>
                      </td>
                      <td className="py-2.5 px-2">
                        <Badge variant={scheduleBadgeVariant(med.scheduleType)} className="text-[10px]">
                          {med.scheduleType}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-2">
                        <div>{med.unitsPerStrip}/strip</div>
                        <div className="text-[11px] text-slate-500">
                          Rack: {med.defaultRackLocation ?? "—"}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono">
                        <div className="font-semibold">{med.sellableUnits} u</div>
                        <div className="text-[11px] text-slate-500">
                          Min {med.reorderLevelUnits}
                          {med.maxStockLevelUnits ? ` / Max ${med.maxStockLevelUnits}` : ""}
                        </div>
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <div className="inline-flex gap-1">
                          <Button type="button" size="sm" variant="outline" onClick={() => openEdit(med)}>
                            <Pencil className="h-3 w-3" />
                            <span>Edit</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void handleToggleActive(med)}
                            title={med.isActive ? "Deactivate" : "Reactivate"}
                          >
                            <Power className="h-3 w-3" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left uppercase text-slate-500">
                    <th className="py-2 pr-2 w-8"></th>
                    <th className="py-2 pr-3">Brand / Salt</th>
                    <th className="py-2 px-2">Manufacturer</th>
                    <th className="py-2 px-2">HSN / GST</th>
                    <th className="py-2 px-2">Schedule</th>
                    <th className="py-2 pl-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {globalItems.map((item) => {
                    const checked = selectedImportIds.includes(item.id);
                    return (
                      <tr key={item.id}>
                        <td className="py-2.5 pr-2">
                          <input
                            type="checkbox"
                            disabled={item.alreadyImported}
                            checked={checked}
                            onChange={(e) => {
                              setSelectedImportIds((prev) =>
                                e.target.checked
                                  ? [...prev, item.id]
                                  : prev.filter((id) => id !== item.id),
                              );
                            }}
                          />
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-slate-900">
                            {item.brandName}{" "}
                            {item.isChronic && (
                              <Badge variant="secondary" className="ml-1 text-[10px]">
                                Chronic
                              </Badge>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {item.genericName} · {item.packLabel}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-slate-600">{item.manufacturer}</td>
                        <td className="py-2.5 px-2 font-mono">
                          {item.hsnCode} · {item.gstRate}%
                        </td>
                        <td className="py-2.5 px-2">
                          <Badge variant={scheduleBadgeVariant(item.scheduleType)} className="text-[10px]">
                            {item.scheduleType}
                          </Badge>
                        </td>
                        <td className="py-2.5 pl-2">
                          {item.alreadyImported ? (
                            <Badge variant="secondary" className="text-[10px]">
                              Imported
                            </Badge>
                          ) : (
                            <span className="text-slate-500">Available</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3">
              <h2 className="text-base font-bold text-slate-900">
                {modalMode === "edit" ? `Edit ${editingMed?.brandName}` : "Add New Medicine"}
              </h2>
              <button type="button" onClick={() => setModalMode(null)} className="rounded p-1 hover:bg-slate-200">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveMedicine} className="space-y-3 p-5 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="m-brand">Brand Name *</Label>
                  <Input id="m-brand" required value={form.brandName} onChange={(e) => setForm({ ...form, brandName: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="m-generic">Generic Salt *</Label>
                  <Input id="m-generic" required value={form.genericName} onChange={(e) => setForm({ ...form, genericName: e.target.value })} />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="m-comp">Full Composition (for Substitute Finder) *</Label>
                <Input id="m-comp" required value={form.composition} onChange={(e) => setForm({ ...form, composition: e.target.value })} />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label htmlFor="m-mfg">Manufacturer *</Label>
                  <Input id="m-mfg" required value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="m-hsn">HSN Code *</Label>
                  <Input id="m-hsn" required value={form.hsnCode} onChange={(e) => setForm({ ...form, hsnCode: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="m-barcode">Barcode</Label>
                  <Input id="m-barcode" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="m-gst">GST %</Label>
                  <select
                    id="m-gst"
                    value={form.gstRate}
                    onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                  >
                    <option value={0}>0%</option>
                    <option value={5}>5%</option>
                    <option value={12}>12%</option>
                    <option value={18}>18%</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="m-sched">Schedule</Label>
                  <select
                    id="m-sched"
                    value={form.scheduleType}
                    onChange={(e) =>
                      setForm({ ...form, scheduleType: e.target.value as "OTC" | "H" | "H1" | "X" })
                    }
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                  >
                    <option value="OTC">OTC</option>
                    <option value="H">H</option>
                    <option value="H1">H1</option>
                    <option value="X">X</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="m-form">Dosage Form</Label>
                  <select
                    id="m-form"
                    value={form.dosageForm}
                    onChange={(e) =>
                      setForm({ ...form, dosageForm: e.target.value as (typeof DOSAGE_FORMS)[number] })
                    }
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                  >
                    {DOSAGE_FORMS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="m-units">Units/Strip *</Label>
                  <Input
                    id="m-units"
                    type="number"
                    min={1}
                    required
                    value={form.unitsPerStrip}
                    onChange={(e) => setForm({ ...form, unitsPerStrip: Number(e.target.value) })}
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="m-pack">Pack Label *</Label>
                  <Input id="m-pack" required value={form.packLabel} onChange={(e) => setForm({ ...form, packLabel: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="m-min">Min Units</Label>
                  <Input
                    id="m-min"
                    type="number"
                    min={0}
                    value={form.reorderLevelUnits}
                    onChange={(e) => setForm({ ...form, reorderLevelUnits: Number(e.target.value) })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="m-rack">Default Rack</Label>
                  <Input id="m-rack" value={form.defaultRackLocation} onChange={(e) => setForm({ ...form, defaultRackLocation: e.target.value })} />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.isChronic}
                    onChange={(e) => setForm({ ...form, isChronic: e.target.checked })}
                  />
                  <span>Chronic Medicine (for Refill Tracker)</span>
                </label>
                {form.isChronic && (
                  <div className="flex items-center gap-2 text-xs">
                    <Label htmlFor="m-refill">Refill Days:</Label>
                    <Input
                      id="m-refill"
                      type="number"
                      min={1}
                      max={365}
                      className="h-8 w-20"
                      value={form.defaultRefillDays}
                      onChange={(e) => setForm({ ...form, defaultRefillDays: e.target.value })}
                      placeholder="30"
                    />
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                <Button type="button" variant="outline" onClick={() => setModalMode(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? "Saving..." : modalMode === "edit" ? "Save Changes" : "Create Medicine"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
