"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { AlertTriangle, FileCheck2, ShieldAlert, ShieldCheck, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface ScheduleH1CartRequirement {
  medicineId: string;
  medicineName: string;
  batchNumber: string;
  qtyUnits: number;
}

export interface ScheduleH1CapturedValues {
  patientName: string;
  patientAge: number;
  patientAddress: string;
  doctorName: string;
  doctorQualification: string;
  doctorRegNo: string;
  medicineName: string;
  batchNumber: string;
  dispensedQtyUnits: number;
  prescriptionImageUrl?: string;
  prescriptionDocumentId?: string;
}

export type ScheduleXIdProofType =
  | "AADHAAR"
  | "PAN"
  | "VOTER_ID"
  | "DRIVING_LICENSE"
  | "PASSPORT";

export interface ScheduleXCapturedValues extends ScheduleH1CapturedValues {
  patientIdProofType: ScheduleXIdProofType;
  patientIdProofLast4: string;
  duplicateRxRetained: true;
}

export function ScheduleH1Modal({
  open,
  h1Items,
  xItems,
  initialPatient,
  initialDoctor,
  onCancel,
  onConfirm,
  submitting,
}: {
  open: boolean;
  h1Items: ScheduleH1CartRequirement[];
  xItems: ScheduleH1CartRequirement[];
  initialPatient: { name: string; age: string; address: string };
  initialDoctor: { name: string; qualification: string; regNo: string };
  onCancel: () => void;
  onConfirm: (payload: {
    h1Entries: ScheduleH1CapturedValues[];
    xEntries: ScheduleXCapturedValues[];
  }) => void;
  submitting: boolean;
}) {
  const [patientName, setPatientName] = useState(initialPatient.name);
  const [patientAge, setPatientAge] = useState(initialPatient.age);
  const [patientAddress, setPatientAddress] = useState(initialPatient.address);
  const [doctorName, setDoctorName] = useState(initialDoctor.name);
  const [doctorQualification, setDoctorQualification] = useState(
    initialDoctor.qualification || "MBBS",
  );
  const [doctorRegNo, setDoctorRegNo] = useState(initialDoctor.regNo);

  const [idProofType, setIdProofType] = useState<ScheduleXIdProofType>("AADHAAR");
  const [idProofLast4, setIdProofLast4] = useState("");
  const [duplicateRxRetained, setDuplicateRxRetained] = useState(false);

  const [prescriptionImageUrl, setPrescriptionImageUrl] = useState("");
  const [uploadedDoc, setUploadedDoc] = useState<{
    id: string;
    originalFilename: string;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  if (!open) return null;

  const hasH1 = h1Items.length > 0;
  const hasX = xItems.length > 0;

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("purpose", hasX ? "RX_X" : "RX_H1");

      const res = await fetch("/api/pharmacy/uploads", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as {
        error?: string;
        document?: { id: string; originalFilename: string };
      };
      if (!res.ok || !data.document) {
        setUploadError(data.error ?? "Prescription upload failed.");
        return;
      }
      setUploadedDoc(data.document);
    } catch {
      setUploadError("Network error while uploading prescription scan.");
    } finally {
      setUploading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setValidationError(null);

    const parsedAge = Number(patientAge);
    if (patientName.trim().length < 2) {
      setValidationError("Patient full name is mandatory.");
      return;
    }
    if (!Number.isInteger(parsedAge) || parsedAge < 0 || parsedAge > 130) {
      setValidationError("Enter a valid patient age (0-130).");
      return;
    }
    if (patientAddress.trim().length < 5) {
      setValidationError("Full patient address is mandatory.");
      return;
    }
    if (doctorName.trim().length < 2) {
      setValidationError("Prescribing doctor name is mandatory.");
      return;
    }
    if (doctorQualification.trim().length < 2) {
      setValidationError("Doctor qualification is mandatory (e.g. MBBS, MD).");
      return;
    }
    if (doctorRegNo.trim().length < 3) {
      setValidationError("Medical council registration number is mandatory.");
      return;
    }

    const cleanLast4 = idProofLast4.trim().toUpperCase();
    if (hasX) {
      if (!/^[A-Z0-9]{4}$/.test(cleanLast4)) {
        setValidationError(
          "For Schedule X, enter only the last 4 alphanumeric characters of Patient ID proof (DPDP hygiene).",
        );
        return;
      }
      if (!duplicateRxRetained) {
        setValidationError(
          "Confirm the duplicate signed Schedule X prescription is physically retained for 2 years.",
        );
        return;
      }
    }

    const base = {
      patientName: patientName.trim(),
      patientAge: parsedAge,
      patientAddress: patientAddress.trim(),
      doctorName: doctorName.trim(),
      doctorQualification: doctorQualification.trim(),
      doctorRegNo: doctorRegNo.trim(),
      prescriptionImageUrl: prescriptionImageUrl.trim() || undefined,
      prescriptionDocumentId: uploadedDoc?.id || undefined,
    };

    const h1Entries: ScheduleH1CapturedValues[] = h1Items.map((item) => ({
      ...base,
      medicineName: item.medicineName,
      batchNumber: item.batchNumber,
      dispensedQtyUnits: item.qtyUnits,
    }));

    const xEntries: ScheduleXCapturedValues[] = xItems.map((item) => ({
      ...base,
      medicineName: item.medicineName,
      batchNumber: item.batchNumber,
      dispensedQtyUnits: item.qtyUnits,
      patientIdProofType: idProofType,
      patientIdProofLast4: cleanLast4,
      duplicateRxRetained: true,
    }));

    onConfirm({ h1Entries, xEntries });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="controlled-modal-title"
    >
      <div
        className={`max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border bg-white shadow-xl ${
          hasX ? "border-red-300" : "border-amber-300"
        }`}
      >
        <div
          className={`flex items-start justify-between border-b px-5 py-4 ${
            hasX ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {hasX ? (
              <ShieldAlert className="mt-0.5 h-5 w-5 text-red-700" />
            ) : (
              <AlertTriangle className="mt-0.5 h-5 w-5 text-amber-700" />
            )}
            <div>
              <h2 id="controlled-modal-title" className="text-base font-bold text-slate-900">
                {hasH1 && hasX
                  ? "Schedule H1 & Schedule X Statutory Capture Required"
                  : hasX
                    ? "Schedule X Statutory Register Capture Required"
                    : "Schedule H1 Register Capture Required"}
              </h2>
              <p className={`text-xs ${hasX ? "text-red-900" : "text-amber-900"}`}>
                Drugs &amp; Cosmetics Rule 65 blocks billing until mandatory patient, prescriber,
                and statutory register records are verified.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded p-1 text-slate-500 hover:bg-white/60 hover:text-slate-900"
            aria-label="Close compliance capture modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {hasH1 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3">
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-amber-900">
                Schedule H1 Items ({h1Items.length})
              </p>
              <ul className="space-y-1 text-sm">
                {h1Items.map((item, idx) => (
                  <li
                    key={`h1-${item.medicineId}-${item.batchNumber}-${idx}`}
                    className="flex items-center justify-between font-medium text-slate-900"
                  >
                    <span>
                      {item.medicineName}{" "}
                      <span className="font-mono text-xs text-slate-500">({item.batchNumber})</span>
                    </span>
                    <span className="font-mono text-xs font-semibold text-amber-800">
                      {item.qtyUnits} units
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {hasX && (
            <div className="rounded-lg border border-red-200 bg-red-50/70 p-3">
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-red-900">
                Schedule X Items — Separate Statutory Register ({xItems.length})
              </p>
              <ul className="space-y-1 text-sm">
                {xItems.map((item, idx) => (
                  <li
                    key={`x-${item.medicineId}-${item.batchNumber}-${idx}`}
                    className="flex items-center justify-between font-medium text-slate-900"
                  >
                    <span>
                      {item.medicineName}{" "}
                      <span className="font-mono text-xs text-slate-500">({item.batchNumber})</span>
                    </span>
                    <span className="font-mono text-xs font-semibold text-red-800">
                      {item.qtyUnits} units
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="h1-patient-name">Patient Full Name *</Label>
              <Input
                id="h1-patient-name"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                required
                placeholder="e.g. Aarav Mehta"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="h1-patient-age">Age (yrs) *</Label>
              <Input
                id="h1-patient-age"
                type="number"
                min={0}
                max={130}
                value={patientAge}
                onChange={(e) => setPatientAge(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="h1-patient-address">Patient Full Address *</Label>
            <Input
              id="h1-patient-address"
              value={patientAddress}
              onChange={(e) => setPatientAddress(e.target.value)}
              required
              placeholder="Flat / Street / Area / City / Pincode"
            />
          </div>

          {hasX && (
            <div className="space-y-3 rounded-lg border border-red-200 bg-red-50/40 p-3">
              <p className="text-xs font-semibold text-red-900">
                Schedule X Patient ID Proof (DPDP Hygiene: last 4 characters only)
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="x-id-proof-type">ID Proof Type *</Label>
                  <select
                    id="x-id-proof-type"
                    value={idProofType}
                    onChange={(e) => setIdProofType(e.target.value as ScheduleXIdProofType)}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                  >
                    <option value="AADHAAR">Aadhaar Card</option>
                    <option value="PAN">PAN Card</option>
                    <option value="VOTER_ID">Voter ID</option>
                    <option value="DRIVING_LICENSE">Driving License</option>
                    <option value="PASSPORT">Passport</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="x-id-proof-last4">Last 4 Characters Only *</Label>
                  <Input
                    id="x-id-proof-last4"
                    value={idProofLast4}
                    onChange={(e) =>
                      setIdProofLast4(e.target.value.replace(/[^a-zA-Z0-9]/g, "").slice(0, 4))
                    }
                    maxLength={4}
                    required
                    className="font-mono uppercase"
                    placeholder="e.g. 4821"
                  />
                </div>
              </div>
              <label className="flex items-start gap-2 text-xs font-medium text-red-950">
                <input
                  type="checkbox"
                  checked={duplicateRxRetained}
                  onChange={(e) => setDuplicateRxRetained(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I confirm the duplicate signed Schedule X prescription copy is retained in the
                  locked statutory file for at least 2 years.
                </span>
              </label>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="h1-doctor-name">Prescribing Doctor *</Label>
              <Input
                id="h1-doctor-name"
                value={doctorName}
                onChange={(e) => setDoctorName(e.target.value)}
                required
                placeholder="Dr. Priya Kulkarni"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="h1-doctor-qual">Qualification *</Label>
              <Input
                id="h1-doctor-qual"
                value={doctorQualification}
                onChange={(e) => setDoctorQualification(e.target.value)}
                required
                placeholder="MBBS, MD"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="h1-doctor-reg">Council Reg. No. *</Label>
              <Input
                id="h1-doctor-reg"
                value={doctorRegNo}
                onChange={(e) => setDoctorRegNo(e.target.value)}
                required
                placeholder="MMC-2016-041298"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="rx-file-upload" className="text-xs font-semibold text-slate-700">
                Upload Prescription Photo / PDF (Optional, max 5 MB)
              </Label>
              {uploadedDoc && (
                <a
                  href={`/api/pharmacy/uploads/${uploadedDoc.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                >
                  <FileCheck2 className="h-3.5 w-3.5" />
                  <span>{uploadedDoc.originalFilename}</span>
                </a>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Input
                id="rx-file-upload"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={handleFileChange}
                disabled={uploading || submitting}
                className="text-xs"
              />
              {uploading && (
                <span className="inline-flex shrink-0 items-center gap-1 text-xs text-slate-500">
                  <Upload className="h-3.5 w-3.5 animate-pulse" />
                  Uploading...
                </span>
              )}
            </div>
            {uploadError && <p className="text-xs text-red-700">{uploadError}</p>}

            <div className="space-y-1 pt-1">
              <Label htmlFor="h1-rx-image" className="text-[11px] text-slate-500">
                Or external scan URL (optional)
              </Label>
              <Input
                id="h1-rx-image"
                type="url"
                value={prescriptionImageUrl}
                onChange={(e) => setPrescriptionImageUrl(e.target.value)}
                placeholder="https://..."
                className="h-8 text-xs"
              />
            </div>
          </div>

          {validationError && (
            <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
              {validationError}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
            <Button type="button" variant="outline" onClick={onCancel} disabled={submitting}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting || uploading}
              className={hasX ? "bg-red-700 hover:bg-red-800" : undefined}
            >
              <ShieldCheck className="h-4 w-4" />
              <span>
                {submitting
                  ? "Recording & Billing..."
                  : hasH1 && hasX
                    ? "Confirm H1/X & Complete Sale"
                    : hasX
                      ? "Confirm Schedule X & Complete Sale"
                      : "Confirm H1 & Complete Sale"}
              </span>
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
