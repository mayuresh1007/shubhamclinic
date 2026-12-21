"use client";

import { useState, type FormEvent } from "react";
import { Building2, Power, Save, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface DistributorRecord {
  id: string;
  name: string;
  gstin: string;
  stateCode: string;
  drugLicenseNo: string;
  phone: string;
  email: string | null;
  address: string;
  isActive: boolean;
}

export function DistributorModal({
  open,
  mode,
  initialDistributor,
  tenantStateCode,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: "create" | "edit";
  initialDistributor: DistributorRecord | null;
  tenantStateCode: string;
  onClose: () => void;
  onSaved: (distributor: DistributorRecord, action: "created" | "updated") => void;
}) {
  const [name, setName] = useState(initialDistributor?.name ?? "");
  const [gstin, setGstin] = useState(initialDistributor?.gstin ?? "");
  const [drugLicenseNo, setDrugLicenseNo] = useState(initialDistributor?.drugLicenseNo ?? "");
  const [phone, setPhone] = useState(initialDistributor?.phone ?? "");
  const [email, setEmail] = useState(initialDistributor?.email ?? "");
  const [address, setAddress] = useState(initialDistributor?.address ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return null;
  }

  const normalizedGstin = gstin.trim().toUpperCase();
  const previewStateCode = /^\d{2}/.test(normalizedGstin) ? normalizedGstin.slice(0, 2) : "--";
  const isInterStatePreview =
    previewStateCode !== "--" && previewStateCode !== tenantStateCode;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    try {
      const payload = {
        name: name.trim(),
        gstin: normalizedGstin,
        stateCode: previewStateCode !== "--" ? previewStateCode : undefined,
        drugLicenseNo: drugLicenseNo.trim(),
        phone: phone.trim(),
        email: email.trim(),
        address: address.trim(),
      };

      const isEdit = mode === "edit" && initialDistributor;
      const res = await fetch(
        isEdit
          ? `/api/pharmacy/distributors/${initialDistributor.id}`
          : "/api/pharmacy/distributors",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );

      const data = (await res.json()) as {
        error?: string;
        issues?: Array<{ path: string; message: string }>;
        distributor?: DistributorRecord;
      };

      if (!res.ok || !data.distributor) {
        const issueMsg = data.issues?.[0]?.message;
        setError(issueMsg ? `${data.error ?? "Validation error"} ${issueMsg}` : data.error ?? "Failed to save distributor.");
        return;
      }

      onSaved(data.distributor, isEdit ? "updated" : "created");
    } catch {
      setError("Network error while saving distributor.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive() {
    if (!initialDistributor) return;
    setError(null);
    setSaving(true);

    try {
      const res = await fetch(`/api/pharmacy/distributors/${initialDistributor.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !initialDistributor.isActive }),
      });
      const data = (await res.json()) as { error?: string; distributor?: DistributorRecord };
      if (!res.ok || !data.distributor) {
        setError(data.error ?? "Failed to update distributor status.");
        return;
      }
      onSaved(data.distributor, "updated");
    } catch {
      setError("Network error while updating status.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="distributor-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
          <div className="flex items-start gap-2.5">
            <Building2 className="mt-0.5 h-5 w-5 text-teal-700" />
            <div>
              <h2 id="distributor-modal-title" className="text-base font-bold text-slate-900">
                {mode === "edit" ? "Edit Wholesale Distributor" : "Add New Wholesale Distributor"}
              </h2>
              <p className="text-xs text-slate-600">
                Saved to your store catalog for GRN intake and GSTR-2B ITC matching.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-800"
            aria-label="Close distributor modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div className="space-y-1">
            <Label htmlFor="dist-name">Distributor / Agency Name *</Label>
            <Input
              id="dist-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sahyadri Pharma Agencies"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="dist-gstin">GSTIN (15-char) *</Label>
                <Badge variant={isInterStatePreview ? "outline" : "secondary"} className="text-[10px]">
                  State {previewStateCode} · {isInterStatePreview ? "IGST" : "CGST+SGST"}
                </Badge>
              </div>
              <Input
                id="dist-gstin"
                required
                maxLength={15}
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="27AABCS1234D1Z5"
                className="font-mono uppercase"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="dist-dl">Drug License No. (20B/21B) *</Label>
              <Input
                id="dist-dl"
                required
                value={drugLicenseNo}
                onChange={(e) => setDrugLicenseNo(e.target.value)}
                placeholder="MH-MUM-20B-2025-1102"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="dist-phone">Phone (10–12 digits) *</Label>
              <Input
                id="dist-phone"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9820055443"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="dist-email">Billing Email (Optional)</Label>
              <Input
                id="dist-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="accounts@agency.example"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="dist-address">Full Registered Address *</Label>
            <Input
              id="dist-address"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Unit 4, Pharma Trade Center, Andheri East, Mumbai 400069"
            />
          </div>

          {error && (
            <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
            {mode === "edit" && initialDistributor ? (
              <Button
                type="button"
                size="sm"
                variant={initialDistributor.isActive ? "destructive" : "outline"}
                disabled={saving}
                onClick={handleToggleActive}
              >
                <Power className="h-3.5 w-3.5" />
                <span>{initialDistributor.isActive ? "Deactivate" : "Reactivate"}</span>
              </Button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                <Save className="h-4 w-4" />
                <span>
                  {saving
                    ? "Saving..."
                    : mode === "edit"
                      ? "Save Changes"
                      : "Save Distributor"}
                </span>
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
