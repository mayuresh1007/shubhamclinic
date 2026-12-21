"use client";

import { useState, type FormEvent } from "react";
import { AlertTriangle, ShieldCheck, X } from "lucide-react";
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
}

export function ScheduleH1Modal({
  open,
  h1Items,
  initialPatient,
  initialDoctor,
  onCancel,
  onConfirm,
  submitting,
}: {
  open: boolean;
  h1Items: ScheduleH1CartRequirement[];
  initialPatient: { name: string; age: string; address: string };
  initialDoctor: { name: string; qualification: string; regNo: string };
  onCancel: () => void;
  onConfirm: (entries: ScheduleH1CapturedValues[]) => void;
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
  const [prescriptionImageUrl, setPrescriptionImageUrl] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);

  if (!open) {
    return null;
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setValidationError(null);

    const parsedAge = Number(patientAge);
    if (patientName.trim().length < 2) {
      setValidationError("Patient full name is mandatory for Schedule H1.");
      return;
    }
    if (!Number.isInteger(parsedAge) || parsedAge < 0 || parsedAge > 130) {
      setValidationError("Enter a valid patient age (0-130).");
      return;
    }
    if (patientAddress.trim().length < 5) {
      setValidationError("Full patient address is mandatory for Schedule H1.");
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

    const entries: ScheduleH1CapturedValues[] = h1Items.map((item) => ({
      patientName: patientName.trim(),
      patientAge: parsedAge,
      patientAddress: patientAddress.trim(),
      doctorName: doctorName.trim(),
      doctorQualification: doctorQualification.trim(),
      doctorRegNo: doctorRegNo.trim(),
      medicineName: item.medicineName,
      batchNumber: item.batchNumber,
      dispensedQtyUnits: item.qtyUnits,
      prescriptionImageUrl: prescriptionImageUrl.trim() || undefined,
    }));

    onConfirm(entries);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="h1-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-amber-300 bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-amber-200 bg-amber-50 px-5 py-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 text-amber-700" />
            <div>
              <h2 id="h1-modal-title" className="text-base font-bold text-slate-900">
                Schedule H1 Register Capture Required
              </h2>
              <p className="text-xs text-amber-900">
                Statutory Rule 65/H1 compliance blocks billing until patient &amp; prescriber details
                are logged.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded p-1 text-slate-500 hover:bg-amber-100 hover:text-slate-900"
            aria-label="Close Schedule H1 modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
              Schedule H1 Items Being Dispensed
            </p>
            <ul className="space-y-1 text-sm">
              {h1Items.map((item) => (
                <li
                  key={`${item.medicineId}-${item.batchNumber}`}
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

          <div className="space-y-1">
            <Label htmlFor="h1-rx-image">Prescription Scan URL (Optional)</Label>
            <Input
              id="h1-rx-image"
              type="url"
              value={prescriptionImageUrl}
              onChange={(e) => setPrescriptionImageUrl(e.target.value)}
              placeholder="https://..."
            />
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
            <Button type="submit" disabled={submitting}>
              <ShieldCheck className="h-4 w-4" />
              <span>{submitting ? "Recording & Billing..." : "Confirm H1 & Complete Sale"}</span>
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
