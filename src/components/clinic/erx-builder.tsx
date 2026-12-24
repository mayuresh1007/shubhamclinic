"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  IndianRupee,
  Plus,
  Printer,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  DIAGNOSIS_TEMPLATES,
  DOSAGE_FORM_LIST,
  TIMING_DISPLAY_LABELS,
  buildAllLanguageInstructions,
  estimateDefaultQtyUnits,
  getDosePresetConfig,
  normalizeDosageForm,
  type DosagePattern,
  type ErxDosageForm,
  type InstructionLang,
  type MealTiming,
} from "@/lib/domain/erx-templates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface ErxItemState {
  medicineId?: string;
  skuCode?: string;
  medicineName: string;
  genericName?: string;
  dosageForm?: ErxDosageForm;
  doseAmount?: string;
  pattern: DosagePattern;
  mealTiming: MealTiming;
  durationDays: number;
  qtyUnits: number;
  instructionEn: string;
  instructionMr: string;
  instructionHi: string;
  customNote?: string;
}

export interface VitalsState {
  bpSystolic?: number;
  bpDiastolic?: number;
  pulseBpm?: number;
  tempF?: number;
  spo2?: number;
  weightKg?: number;
  heightCm?: number;
}

interface MedicineOption {
  id: string;
  skuCode: string;
  brandName: string;
  genericName: string;
  composition: string;
  dosageForm: string;
  packLabel: string;
  unitsPerStrip: number;
  scheduleType: string;
}

export interface ErxBuilderInitialProps {
  consultationId: string;
  receiptNumber: string;
  chiefComplaint: string;
  consultationBilling: {
    consultationFee: string;
    cashAmount: string;
    upiAmount: string;
    paymentMode: "CASH" | "UPI" | "SPLIT" | "CREDIT";
    paymentStatus: string;
  };
  patient: {
    uhid: string;
    fullName: string;
    age: number;
    gender: string;
    allergies: string[];
    chronicConditions: string[];
  };
  doctor: {
    fullName: string;
    doctorQualification: string | null;
    medicalCouncilRegNo: string | null;
  };
  initialPrescription: {
    id: string;
    prescriptionNumber: string;
    diagnosis: string | null;
    instructionLanguage: InstructionLang;
    notes: string | null;
    pharmacyHandoffStatus: string;
    followUpDate: string | null;
    vitals: VitalsState;
    items: ErxItemState[];
  } | null;
  initialVitals: VitalsState;
}

export function ErxBuilder(props: ErxBuilderInitialProps) {
  const queryClient = useQueryClient();
  const [prescriptionId, setPrescriptionId] = useState<string | null>(
    props.initialPrescription?.id ?? null,
  );
  const [rxNumber, setRxNumber] = useState<string | null>(
    props.initialPrescription?.prescriptionNumber ?? null,
  );
  const [handoffStatus, setHandoffStatus] = useState<string>(
    props.initialPrescription?.pharmacyHandoffStatus ?? "DRAFT",
  );

  const [vitals, setVitals] = useState<VitalsState>(
    props.initialPrescription?.vitals ?? props.initialVitals,
  );
  const [diagnosis, setDiagnosis] = useState<string>(
    props.initialPrescription?.diagnosis ?? "",
  );
  const [lang, setLang] = useState<InstructionLang>(
    props.initialPrescription?.instructionLanguage ?? "MR",
  );
  const [notes, setNotes] = useState<string>(
    props.initialPrescription?.notes ?? "",
  );
  const [followUpDate, setFollowUpDate] = useState<string>(
    props.initialPrescription?.followUpDate ?? "",
  );
  const [items, setItems] = useState<ErxItemState[]>(
    props.initialPrescription?.items ?? [],
  );

  // Entry 74 Consultation Fee & Chief Complaint (single-doctor collection inside e-Rx)
  const [chiefComplaint, setChiefComplaint] = useState(props.chiefComplaint);
  const [consultationFee, setConsultationFee] = useState(
    props.consultationBilling.consultationFee,
  );
  const [paymentMode, setPaymentMode] = useState<
    "CASH" | "UPI" | "SPLIT" | "CREDIT"
  >(props.consultationBilling.paymentMode);
  const [cashAmount, setCashAmount] = useState(
    props.consultationBilling.paymentMode === "SPLIT"
      ? props.consultationBilling.cashAmount
      : "50.00",
  );
  const [upiAmount, setUpiAmount] = useState(
    props.consultationBilling.paymentMode === "SPLIT"
      ? props.consultationBilling.upiAmount
      : "50.00",
  );
  const [paymentStatus, setPaymentStatus] = useState(
    props.consultationBilling.paymentStatus,
  );
  const [billingDirty, setBillingDirty] = useState(false);
  const [savingBilling, setSavingBilling] = useState(false);

  // Medicine search & add state
  const [medQuery, setMedQuery] = useState("");
  const [medResults, setMedResults] = useState<MedicineOption[]>([]);
  const [selectedMed, setSelectedMed] = useState<MedicineOption | null>(null);
  const [customMedName, setCustomMedName] = useState("");
  const [dosageForm, setDosageForm] = useState<ErxDosageForm>("TABLET");
  const [doseAmount, setDoseAmount] = useState<string>("1 tab");
  const [pattern, setPattern] = useState<DosagePattern>("1-0-1");
  const [mealTiming, setMealTiming] = useState<MealTiming>("AFTER_FOOD");
  const [durationDays, setDurationDays] = useState(5);
  const [qtyUnits, setQtyUnits] = useState(10);
  const [customNote, setCustomNote] = useState("");

  const activeFormPreset = getDosePresetConfig(dosageForm);

  function selectDosageFormPreset(
    nextForm: ErxDosageForm,
    nextDays = durationDays,
    nextPattern = pattern,
  ) {
    const preset = getDosePresetConfig(nextForm);
    setDosageForm(nextForm);
    setDoseAmount(preset.defaultDose);
    setMealTiming((prev) =>
      preset.timingOptions.includes(prev) ? prev : preset.defaultTiming,
    );
    setQtyUnits(estimateDefaultQtyUnits(nextPattern, nextDays, nextForm));
  }

  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    message: string;
  } | null>(null);

  async function searchMedicines(query: string) {
    setMedQuery(query);
    if (!query.trim()) {
      setMedResults([]);
      return;
    }
    const res = await fetch(
      `/api/clinic/medicines?q=${encodeURIComponent(query)}`,
    );
    if (res.ok) {
      const data = (await res.json()) as { medicines: MedicineOption[] };
      setMedResults(data.medicines);
    }
  }

  function applyTemplate(templateId: string) {
    const tpl = DIAGNOSIS_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    setDiagnosis(tpl.diagnosis);
    setNotes(tpl.advice);
    setItems(
      tpl.items.map((item) => {
        const instructions = buildAllLanguageInstructions(
          item.pattern,
          item.mealTiming,
          item.durationDays,
          { dosageForm: item.dosageForm, doseAmount: item.doseAmount },
        );
        return {
          ...item,
          instructionEn: instructions.EN,
          instructionMr: instructions.MR,
          instructionHi: instructions.HI,
        };
      }),
    );
    setFeedback({ type: "ok", message: `Applied template: ${tpl.label}` });
  }

  function addLineItem() {
    const medName = selectedMed?.brandName ?? customMedName.trim();
    if (!medName) {
      setFeedback({
        type: "err",
        message: "Choose a medicine from search or enter a name.",
      });
      return;
    }
    const instructions = buildAllLanguageInstructions(
      pattern,
      mealTiming,
      durationDays,
      { dosageForm, doseAmount },
    );
    setItems((prev) => [
      ...prev,
      {
        medicineId: selectedMed?.id,
        skuCode: selectedMed?.skuCode,
        medicineName: medName,
        genericName: selectedMed?.genericName,
        dosageForm,
        doseAmount,
        pattern,
        mealTiming,
        durationDays,
        qtyUnits,
        instructionEn: instructions.EN,
        instructionMr: instructions.MR,
        instructionHi: instructions.HI,
        customNote: customNote.trim() || undefined,
      },
    ]);
    setSelectedMed(null);
    setCustomMedName("");
    setMedQuery("");
    setMedResults([]);
    setCustomNote("");
    selectDosageFormPreset("TABLET", durationDays, pattern);
    setFeedback(null);
  }

  async function saveConsultationBilling(): Promise<boolean> {
    setSavingBilling(true);
    try {
      const res = await fetch(`/api/clinic/queue/${props.consultationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chiefComplaint: chiefComplaint.trim() || "OPD Consultation",
          consultationFee,
          paymentMode,
          ...(paymentMode === "SPLIT" ? { cashAmount, upiAmount } : {}),
        }),
      });
      const data = (await res.json()) as {
        consultation?: { paymentStatus: string; consultationFee: string };
        error?: string;
        issues?: Array<{ message: string }>;
      };
      if (!res.ok || !data.consultation) {
        throw new Error(
          data.issues?.[0]?.message ??
            data.error ??
            "Failed to update consultation fee.",
        );
      }
      setPaymentStatus(data.consultation.paymentStatus);
      setBillingDirty(false);
      void queryClient.invalidateQueries({ queryKey: ["clinic-queue"] });
      void queryClient.invalidateQueries({ queryKey: ["clinic-unpaid"] });
      setFeedback({
        type: "ok",
        message: `Fee & complaint updated (${data.consultation.paymentStatus} · ${paymentMode}).`,
      });
      return true;
    } catch (err) {
      setFeedback({
        type: "err",
        message:
          err instanceof Error
            ? err.message
            : "Failed to save consultation fee.",
      });
      return false;
    } finally {
      setSavingBilling(false);
    }
  }

  async function savePrescription(): Promise<string | null> {
    setSaving(true);
    setFeedback(null);
    try {
      if (billingDirty) {
        const billingOk = await saveConsultationBilling();
        if (!billingOk) return null;
      }

      const cleanVitals = Object.fromEntries(
        Object.entries(vitals).filter(
          ([, v]) => v !== undefined && !Number.isNaN(v),
        ),
      );
      const res = await fetch("/api/clinic/prescriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consultationId: props.consultationId,
          vitals: cleanVitals,
          diagnosis,
          instructionLanguage: lang,
          notes,
          followUpDate,
          items,
        }),
      });
      const data = (await res.json()) as {
        prescription?: {
          id: string;
          prescriptionNumber: string;
          pharmacyHandoffStatus: string;
        };
        error?: string;
        issues?: Array<{ message: string }>;
      };
      if (!res.ok || !data.prescription) {
        throw new Error(
          data.issues?.[0]?.message ?? data.error ?? "Failed to save e-Rx.",
        );
      }
      setPrescriptionId(data.prescription.id);
      setRxNumber(data.prescription.prescriptionNumber);
      setHandoffStatus(data.prescription.pharmacyHandoffStatus);
      void queryClient.invalidateQueries({ queryKey: ["clinic-queue"] });
      setFeedback({
        type: "ok",
        message: `Saved ${data.prescription.prescriptionNumber} (${data.prescription.pharmacyHandoffStatus}).`,
      });
      return data.prescription.id;
    } catch (err) {
      setFeedback({
        type: "err",
        message: err instanceof Error ? err.message : "Failed to save e-Rx.",
      });
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleSendToPharmacy() {
    setSending(true);
    setFeedback(null);
    try {
      // Save latest edits first, then trigger one-click handoff
      const savedId = await savePrescription();
      const targetId = savedId ?? prescriptionId;
      if (!targetId) return;

      const res = await fetch(
        `/api/clinic/prescriptions/${targetId}/send-to-pharmacy`,
        {
          method: "POST",
        },
      );
      const data = (await res.json()) as {
        prescription?: { pharmacyHandoffStatus: string };
        error?: string;
      };
      if (!res.ok || !data.prescription) {
        throw new Error(data.error ?? "Failed to send to pharmacy.");
      }
      setHandoffStatus(data.prescription.pharmacyHandoffStatus);
      void queryClient.invalidateQueries({ queryKey: ["clinic-queue"] });
      setFeedback({
        type: "ok",
        message: `Sent to Pharmacy! pharmacyHandoffStatus = '${data.prescription.pharmacyHandoffStatus}'.`,
      });
    } catch (err) {
      setFeedback({
        type: "err",
        message:
          err instanceof Error ? err.message : "Failed to send to pharmacy.",
      });
    } finally {
      setSending(false);
    }
  }

  const previewInstructions = buildAllLanguageInstructions(
    pattern,
    mealTiming,
    durationDays,
    { dosageForm, doseAmount },
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/clinic"
            className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>OPD Queue</span>
          </Link>
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Smart e-Rx Builder
            </h1>
            <p className="text-xs text-slate-600">
              {props.receiptNumber} · {props.doctor.fullName} (
              {props.doctor.doctorQualification ?? "MBBS"})
            </p>
          </div>
        </div>

        <div
          data-tour="erx-actions"
          className="flex flex-wrap items-center gap-2"
        >
          <Badge
            variant={handoffStatus === "PENDING" ? "default" : "secondary"}
          >
            Pharmacy Handoff: {handoffStatus}
          </Badge>
          {rxNumber && (
            <Badge variant="outline" className="font-mono">
              {rxNumber}
            </Badge>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={savePrescription}
            disabled={saving}
          >
            {saving ? "Saving..." : "Save Draft e-Rx"}
          </Button>
          <Button
            type="button"
            onClick={handleSendToPharmacy}
            disabled={
              sending || saving || items.length === 0 || !diagnosis.trim()
            }
          >
            <Send className="h-4 w-4" />
            <span>{sending ? "Sending..." : "Send to Pharmacy"}</span>
          </Button>
          <Link
            href={`/clinic/erx/${props.consultationId}/print`}
            className="inline-flex h-10 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            <Printer className="h-4 w-4" />
            <span>A4 / A5 Print</span>
          </Link>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm ${
            feedback.type === "err"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-teal-200 bg-teal-50 text-teal-900"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Patient & Allergy Alert Banner */}
      <Card data-tour="erx-allergies">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-6">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-semibold text-slate-900">
                {props.patient.fullName}
              </span>
              <Badge variant="outline" className="font-mono">
                {props.patient.uhid}
              </Badge>
            </div>
            <p className="text-sm text-slate-600">
              {props.patient.age}y / {props.patient.gender} · Chief Complaint:{" "}
              {chiefComplaint}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {props.patient.allergies.map((a) => (
              <Badge key={a} variant="destructive">
                <AlertTriangle className="mr-1 h-3 w-3" />
                Allergy: {a}
              </Badge>
            ))}
            {props.patient.chronicConditions.map((c) => (
              <Badge key={c} variant="warning">
                Chronic: {c}
              </Badge>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Single-Doctor Consultation Fee & Entry 74 Receipt */}
      <Card>
        <CardContent className="pt-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <IndianRupee className="h-4 w-4 text-teal-700" />
              <span className="text-sm font-semibold text-slate-900">
                Consultation Fee &amp; Entry 74 Receipt
              </span>
              <Badge variant={paymentStatus === "PAID" ? "default" : "warning"}>
                {paymentStatus === "PAID" ? "PAID" : "FEE PENDING"}
              </Badge>
              <Badge variant="outline" className="text-[11px]">
                GST Exempt · Entry 74
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={savingBilling}
                onClick={() => void saveConsultationBilling()}
              >
                {savingBilling ? "Saving..." : "Save Fee / Collect"}
              </Button>
              <Link
                href={`/clinic/receipts/${props.consultationId}`}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Print Receipt</span>
              </Link>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-12">
            <div className="space-y-1 sm:col-span-5">
              <Label htmlFor="erx-complaint">Chief Complaint</Label>
              <Input
                id="erx-complaint"
                value={chiefComplaint}
                onChange={(e) => {
                  setChiefComplaint(e.target.value);
                  setBillingDirty(true);
                }}
                placeholder="e.g. Fever & sore throat since 2 days"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="erx-fee">Fee (₹)</Label>
              <Input
                id="erx-fee"
                value={consultationFee}
                onChange={(e) => {
                  setConsultationFee(e.target.value);
                  setBillingDirty(true);
                }}
              />
            </div>

            <div className="space-y-1 sm:col-span-3">
              <Label htmlFor="erx-pay-mode">Payment Mode</Label>
              <select
                id="erx-pay-mode"
                value={paymentMode}
                onChange={(e) => {
                  setPaymentMode(e.target.value as typeof paymentMode);
                  setBillingDirty(true);
                }}
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="SPLIT">Cash + UPI Split</option>
                <option value="CREDIT">Pending / Credit</option>
              </select>
            </div>

            {paymentMode === "SPLIT" && (
              <div className="grid grid-cols-2 gap-2 sm:col-span-2">
                <div className="space-y-1">
                  <Label htmlFor="erx-cash">Cash (₹)</Label>
                  <Input
                    id="erx-cash"
                    value={cashAmount}
                    onChange={(e) => {
                      setCashAmount(e.target.value);
                      setBillingDirty(true);
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="erx-upi">UPI (₹)</Label>
                  <Input
                    id="erx-upi"
                    value={upiAmount}
                    onChange={(e) => {
                      setUpiAmount(e.target.value);
                      setBillingDirty(true);
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Vitals + Diagnosis Templates */}
        <div className="space-y-6 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle>Vitals Entry</CardTitle>
              <CardDescription>
                Recorded directly onto consultation &amp; Rx header.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="v-bps">BP Systolic (mmHg)</Label>
                <Input
                  id="v-bps"
                  type="number"
                  value={vitals.bpSystolic ?? ""}
                  onChange={(e) =>
                    setVitals((v) => ({
                      ...v,
                      bpSystolic: e.target.value
                        ? Number(e.target.value)
                        : undefined,
                    }))
                  }
                  placeholder="120"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="v-bpd">BP Diastolic (mmHg)</Label>
                <Input
                  id="v-bpd"
                  type="number"
                  value={vitals.bpDiastolic ?? ""}
                  onChange={(e) =>
                    setVitals((v) => ({
                      ...v,
                      bpDiastolic: e.target.value
                        ? Number(e.target.value)
                        : undefined,
                    }))
                  }
                  placeholder="80"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="v-pulse">Pulse (bpm)</Label>
                <Input
                  id="v-pulse"
                  type="number"
                  value={vitals.pulseBpm ?? ""}
                  onChange={(e) =>
                    setVitals((v) => ({
                      ...v,
                      pulseBpm: e.target.value
                        ? Number(e.target.value)
                        : undefined,
                    }))
                  }
                  placeholder="78"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="v-temp">Temp (°F)</Label>
                <Input
                  id="v-temp"
                  type="number"
                  step="0.1"
                  value={vitals.tempF ?? ""}
                  onChange={(e) =>
                    setVitals((v) => ({
                      ...v,
                      tempF: e.target.value
                        ? Number(e.target.value)
                        : undefined,
                    }))
                  }
                  placeholder="98.6"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="v-spo2">SpO₂ (%)</Label>
                <Input
                  id="v-spo2"
                  type="number"
                  value={vitals.spo2 ?? ""}
                  onChange={(e) =>
                    setVitals((v) => ({
                      ...v,
                      spo2: e.target.value ? Number(e.target.value) : undefined,
                    }))
                  }
                  placeholder="99"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="v-weight">Weight (kg)</Label>
                <Input
                  id="v-weight"
                  type="number"
                  step="0.1"
                  value={vitals.weightKg ?? ""}
                  onChange={(e) =>
                    setVitals((v) => ({
                      ...v,
                      weightKg: e.target.value
                        ? Number(e.target.value)
                        : undefined,
                    }))
                  }
                  placeholder="68"
                />
              </div>
            </CardContent>
          </Card>

          <Card data-tour="erx-templates">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-teal-700" />
                <CardTitle>Diagnosis &amp; Quick Templates</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {DIAGNOSIS_TEMPLATES.map((tpl) => (
                  <Button
                    key={tpl.id}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => applyTemplate(tpl.id)}
                  >
                    {tpl.label}
                  </Button>
                ))}
              </div>

              <div className="space-y-1">
                <Label htmlFor="erx-diagnosis">Clinical Diagnosis</Label>
                <Input
                  id="erx-diagnosis"
                  required
                  value={diagnosis}
                  onChange={(e) => setDiagnosis(e.target.value)}
                  placeholder="e.g. Acute Upper Respiratory Tract Infection"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="erx-notes">Advice / Clinical Notes</Label>
                <textarea
                  id="erx-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Hydration, warm saline gargles, warning signs..."
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="erx-followup">Follow-up Date</Label>
                <Input
                  id="erx-followup"
                  type="date"
                  value={followUpDate}
                  onChange={(e) => setFollowUpDate(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: Multilingual Rx Item Builder */}
        <div className="space-y-6 lg:col-span-7">
          <Card data-tour="erx-medicines">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Medicines &amp; Dosage Instructions</CardTitle>
                  <CardDescription>
                    Auto-translates dosage into English, Marathi (मराठी), and
                    Hindi (हिन्दी).
                  </CardDescription>
                </div>
                <div className="flex gap-1">
                  {(
                    [
                      { code: "EN", label: "English" },
                      { code: "MR", label: "मराठी" },
                      { code: "HI", label: "हिन्दी" },
                    ] as const
                  ).map((l) => (
                    <Button
                      key={l.code}
                      type="button"
                      size="sm"
                      variant={lang === l.code ? "default" : "outline"}
                      onClick={() => setLang(l.code)}
                    >
                      {l.label}
                    </Button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2 space-y-1">
                    <Label htmlFor="med-search">Search Medicine Catalog</Label>
                    <Input
                      id="med-search"
                      value={medQuery}
                      onChange={(e) => searchMedicines(e.target.value)}
                      placeholder="Type brand or generic (e.g. Dolo, Pan 40, Taxim-O)"
                    />
                    {medResults.length > 0 && (
                      <div className="max-h-44 overflow-y-auto rounded-md border border-slate-200 bg-white shadow-sm">
                        {medResults.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setSelectedMed(m);
                              setMedQuery(`${m.brandName} (${m.genericName})`);
                              setMedResults([]);
                              selectDosageFormPreset(normalizeDosageForm(m.dosageForm));
                            }}
                            className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-teal-50"
                          >
                            <span>
                              <strong className="text-slate-900">
                                {m.brandName}
                              </strong>{" "}
                              · {m.genericName} ({m.packLabel})
                            </span>
                            <div className="flex items-center gap-1">
                              <Badge variant="secondary" className="text-[10px]">
                                {m.dosageForm}
                              </Badge>
                              <Badge
                                variant={
                                  m.scheduleType === "H1"
                                    ? "destructive"
                                    : "outline"
                                }
                              >
                                {m.scheduleType}
                              </Badge>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {!selectedMed && (
                    <div className="sm:col-span-2 space-y-1">
                      <Label htmlFor="custom-med">
                        Or Custom Medicine Name
                      </Label>
                      <Input
                        id="custom-med"
                        value={customMedName}
                        onChange={(e) => setCustomMedName(e.target.value)}
                        placeholder="Optional if not selected above"
                      />
                    </div>
                  )}

                  <div className="space-y-1">
                    <Label htmlFor="rx-form">Medicine Form</Label>
                    <select
                      id="rx-form"
                      value={dosageForm}
                      onChange={(e) =>
                        selectDosageFormPreset(e.target.value as ErxDosageForm)
                      }
                      className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                    >
                      {DOSAGE_FORM_LIST.map((preset) => (
                        <option key={preset.form} value={preset.form}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="rx-dose">Dose per Intake</Label>
                    <select
                      id="rx-dose"
                      value={doseAmount}
                      onChange={(e) => setDoseAmount(e.target.value)}
                      className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                    >
                      {activeFormPreset.doseOptions.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="rx-pattern">Frequency Pattern</Label>
                    <select
                      id="rx-pattern"
                      value={pattern}
                      onChange={(e) => {
                        const next = e.target.value as DosagePattern;
                        setPattern(next);
                        setQtyUnits(
                          estimateDefaultQtyUnits(next, durationDays, dosageForm),
                        );
                      }}
                      className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                    >
                      <option value="1-0-0">1-0-0 (Morning)</option>
                      <option value="0-0-1">0-0-1 (Night)</option>
                      <option value="1-0-1">1-0-1 (Morning &amp; Night)</option>
                      <option value="1-1-1">1-1-1 (TDS)</option>
                      <option value="1-1-1-1">1-1-1-1 (QID)</option>
                      <option value="SOS">SOS (When needed)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="rx-meal">
                      {dosageForm === "DROPS" ||
                      dosageForm === "CREAM" ||
                      dosageForm === "OINTMENT" ||
                      dosageForm === "GEL" ||
                      dosageForm === "SPRAY"
                        ? "Site / Application Timing"
                        : "Meal Timing"}
                    </Label>
                    <select
                      id="rx-meal"
                      value={mealTiming}
                      onChange={(e) =>
                        setMealTiming(e.target.value as MealTiming)
                      }
                      className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                    >
                      {activeFormPreset.timingOptions.map((t) => (
                        <option key={t} value={t}>
                          {TIMING_DISPLAY_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="rx-days">Duration (Days)</Label>
                    <Input
                      id="rx-days"
                      type="number"
                      min={1}
                      max={180}
                      value={durationDays}
                      onChange={(e) => {
                        const d = Math.max(1, Number(e.target.value) || 1);
                        setDurationDays(d);
                        setQtyUnits(
                          estimateDefaultQtyUnits(pattern, d, dosageForm),
                        );
                      }}
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="rx-qty">{activeFormPreset.qtyLabel}</Label>
                    <Input
                      id="rx-qty"
                      type="number"
                      min={1}
                      value={qtyUnits}
                      onChange={(e) =>
                        setQtyUnits(Math.max(1, Number(e.target.value) || 1))
                      }
                    />
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <Label htmlFor="rx-note">Extra Line Note</Label>
                    <Input
                      id="rx-note"
                      value={customNote}
                      onChange={(e) => setCustomNote(e.target.value)}
                      placeholder="e.g. Take with lukewarm water"
                    />
                  </div>
                </div>

                <div className="rounded border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                  <span className="font-semibold text-teal-800">
                    Preview ({lang}):{" "}
                  </span>
                  {previewInstructions[lang]}
                </div>

                <Button type="button" size="sm" onClick={addLineItem}>
                  <Plus className="h-4 w-4" />
                  <span>Add Medicine to Rx</span>
                </Button>
              </div>

              {/* Rx Items Table */}
              <div className="space-y-2">
                {items.map((item, index) => {
                  const displayInstruction =
                    lang === "MR"
                      ? item.instructionMr
                      : lang === "HI"
                        ? item.instructionHi
                        : item.instructionEn;
                  return (
                    <div
                      key={`${item.medicineName}-${index}`}
                      className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-slate-400">
                            {index + 1}.
                          </span>
                          <span className="font-semibold text-slate-900">
                            {item.medicineName}
                          </span>
                          {item.genericName && (
                            <span className="text-xs text-slate-500">
                              ({item.genericName})
                            </span>
                          )}
                          {item.dosageForm && (
                            <Badge variant="secondary" className="text-[10px]">
                              {item.dosageForm}
                            </Badge>
                          )}
                          <Badge
                            variant="outline"
                            className="font-mono text-[11px]"
                          >
                            Qty: {item.qtyUnits}{" "}
                            {getDosePresetConfig(item.dosageForm).unitSummaryEn}
                          </Badge>
                        </div>
                        <p className="text-sm text-teal-800">
                          {displayInstruction}
                        </p>
                        {item.customNote && (
                          <p className="text-xs text-slate-500">
                            Note: {item.customNote}
                          </p>
                        )}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label={`Remove ${item.medicineName}`}
                        onClick={() =>
                          setItems((prev) =>
                            prev.filter((_, idx) => idx !== index),
                          )
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-600" />
                      </Button>
                    </div>
                  );
                })}

                {items.length === 0 && (
                  <p className="py-6 text-center text-sm text-slate-500">
                    No medicines added yet. Pick a diagnosis template or search
                    above.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
