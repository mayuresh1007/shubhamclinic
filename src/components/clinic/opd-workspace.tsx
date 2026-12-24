"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  FileText,
  IndianRupee,
  Search,
  Stethoscope,
  UserPlus,
  Users,
} from "lucide-react";
import type { UserRole } from "@prisma/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface PatientRecord {
  id: string;
  uhid: string;
  fullName: string;
  age: number;
  gender: "MALE" | "FEMALE" | "OTHER";
  phone: string | null;
  address: string;
  familyGroupId?: string | null;
  relationLabel: string | null;
  allergies: string[];
  chronicConditions: string[];
  consentGivenAt: string;
  _count?: { consultations: number };
}

const FAMILY_RELATION_OPTIONS = [
  "Self",
  "Spouse",
  "Son",
  "Daughter",
  "Father",
  "Mother",
  "Sibling",
  "Grandparent",
  "Grandchild",
  "Relative",
  "Other",
] as const;

interface QueueItem {
  id: string;
  receiptNumber: string;
  tokenNumber: number;
  visitDate: string;
  queueType: "WALK_IN" | "APPOINTMENT";
  queueStatus: "WAITING" | "IN_CONSULTATION" | "COMPLETED" | "CANCELLED";
  chiefComplaint: string;
  consultationFee: string;
  cashAmount: string;
  upiAmount: string;
  balanceDue?: string;
  paymentMode: string;
  paymentStatus: string;
  patient: PatientRecord;
  doctor: {
    id: string;
    fullName: string;
    doctorQualification: string | null;
  };
  prescription: {
    id: string;
    prescriptionNumber: string;
    pharmacyHandoffStatus: string;
    status: string;
  } | null;
}

interface UnpaidSummary {
  count: number;
  totalPendingRupees: string;
}

interface DoctorOption {
  id: string;
  fullName: string;
  doctorQualification: string | null;
}

function parseTagList(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function OpdWorkspace({ role }: { role: UserRole }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const canAuthorErx = role === "DOCTOR" || role === "OWNER";

  const [searchTerm, setSearchTerm] = useState("");
  const [selectedPatient, setSelectedPatient] = useState<PatientRecord | null>(null);
  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [showManualTokenForm, setShowManualTokenForm] = useState(!canAuthorErx);
  const [statusFilter, setStatusFilter] = useState<"ALL" | QueueItem["queueStatus"]>("ALL");
  const [showUnpaidPanel, setShowUnpaidPanel] = useState(false);
  const [unpaidSearch, setUnpaidSearch] = useState("");
  const [unpaidError, setUnpaidError] = useState<string | null>(null);

  // Registration form state
  const [regName, setRegName] = useState("");
  const [regAge, setRegAge] = useState("30");
  const [regGender, setRegGender] = useState<"MALE" | "FEMALE" | "OTHER">("MALE");
  const [regNoPhone, setRegNoPhone] = useState(false);
  const [regPhone, setRegPhone] = useState("");
  const [regAddress, setRegAddress] = useState("");
  const [regRelation, setRegRelation] = useState("Self");
  const [familyAnchor, setFamilyAnchor] = useState<PatientRecord | null>(null);
  const [familyFilterId, setFamilyFilterId] = useState<string | null>(null);
  const [regAllergies, setRegAllergies] = useState("");
  const [regChronic, setRegChronic] = useState("");
  const [regChiefComplaint, setRegChiefComplaint] = useState("");
  const [regConsent, setRegConsent] = useState(true);
  const [regError, setRegError] = useState<string | null>(null);
  const [quickStartError, setQuickStartError] = useState<string | null>(null);

  function openNewPatientForm() {
    setFamilyAnchor(null);
    setRegName("");
    setRegAge("30");
    setRegGender("MALE");
    setRegNoPhone(false);
    setRegPhone("");
    setRegAddress("");
    setRegRelation("Self");
    setRegAllergies("");
    setRegChronic("");
    setRegChiefComplaint("");
    setRegError(null);
    setShowRegisterForm(true);
  }

  function openAddFamilyMemberForm(anchor: PatientRecord) {
    setFamilyAnchor(anchor);
    setRegName("");
    setRegAge("28");
    setRegGender(anchor.gender === "MALE" ? "FEMALE" : anchor.gender === "FEMALE" ? "MALE" : "OTHER");
    setRegNoPhone(!anchor.phone);
    setRegPhone(anchor.phone ?? "");
    setRegAddress(anchor.address);
    setRegRelation(anchor.relationLabel?.toLowerCase() === "spouse" ? "Child" : "Spouse");
    setRegAllergies("");
    setRegChronic("");
    setRegChiefComplaint("");
    setRegError(null);
    setShowRegisterForm(true);
  }

  // Queue + Entry 74 Billing state
  const [doctorId, setDoctorId] = useState("");
  const [queueType, setQueueType] = useState<"WALK_IN" | "APPOINTMENT">("WALK_IN");
  const [chiefComplaint, setChiefComplaint] = useState("");
  const [consultationFee, setConsultationFee] = useState("100.00");
  const [paymentMode, setPaymentMode] = useState<"CASH" | "UPI" | "SPLIT" | "CREDIT">("CASH");
  const [cashAmount, setCashAmount] = useState("50.00");
  const [upiAmount, setUpiAmount] = useState("50.00");
  const [queueError, setQueueError] = useState<string | null>(null);

  const patientsQuery = useQuery<{ patients: PatientRecord[] }>({
    queryKey: ["patients-search", searchTerm, familyFilterId],
    queryFn: async () => {
      const url = familyFilterId
        ? `/api/patients/search?familyOf=${encodeURIComponent(familyFilterId)}`
        : `/api/patients/search?q=${encodeURIComponent(searchTerm)}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Failed to search patients");
      return res.json();
    },
  });

  const queueQuery = useQuery<{
    consultations: QueueItem[];
    doctors: DoctorOption[];
    unpaidSummary?: UnpaidSummary;
  }>({
    queryKey: ["clinic-queue"],
    queryFn: async () => {
      const res = await fetch("/api/clinic/queue");
      if (!res.ok) throw new Error("Failed to load queue");
      return res.json();
    },
  });

  const unpaidQuery = useQuery<{
    consultations: QueueItem[];
    unpaidSummary: UnpaidSummary;
  }>({
    queryKey: ["clinic-unpaid"],
    enabled: showUnpaidPanel,
    queryFn: async () => {
      const res = await fetch("/api/clinic/queue?unpaidOnly=true");
      if (!res.ok) throw new Error("Failed to load unpaid patients");
      return res.json();
    },
  });

  const doctors = queueQuery.data?.doctors ?? [];
  const isSingleDoctorClinic = doctors.length === 1;
  const defaultDoctor =
    doctors.find((doc) => doc.fullName.toLowerCase().includes("shubham")) ??
    doctors[0];
  const effectiveDoctorId = doctorId || defaultDoctor?.id || "";

  async function startDirectConsultation(patientId: string, complaint?: string) {
    if (!effectiveDoctorId) {
      throw new Error("No active doctor available.");
    }
    const trimmedComplaint = complaint?.trim();
    const res = await fetch("/api/clinic/queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        patientId,
        doctorId: effectiveDoctorId,
        queueType: "WALK_IN",
        queueStatus: "IN_CONSULTATION",
        chiefComplaint:
          trimmedComplaint && trimmedComplaint.length >= 2
            ? trimmedComplaint
            : "OPD Consultation",
        consultationFee: "100.00",
        paymentMode: "CREDIT",
      }),
    });
    const data = (await res.json()) as {
      consultation?: { id: string };
      error?: string;
      issues?: Array<{ message: string }>;
    };
    if (!res.ok || !data.consultation) {
      throw new Error(
        data.issues?.[0]?.message ?? data.error ?? "Failed to start consultation.",
      );
    }
    return data.consultation;
  }

  const quickConsultMutation = useMutation({
    mutationFn: async (patientId: string) => {
      setQuickStartError(null);
      return startDirectConsultation(patientId);
    },
    onSuccess: (consultation) => {
      void queryClient.invalidateQueries({ queryKey: ["clinic-queue"] });
      void queryClient.invalidateQueries({ queryKey: ["clinic-unpaid"] });
      router.push(`/clinic/erx/${consultation.id}`);
    },
    onError: (err) => {
      setQuickStartError(err instanceof Error ? err.message : "Failed to start consultation.");
    },
  });

  const registerMutation = useMutation({
    mutationFn: async ({ startConsult }: { startConsult: boolean }) => {
      setRegError(null);
      const res = await fetch("/api/patients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: regName,
          age: Number(regAge),
          gender: regGender,
          noPhone: regNoPhone,
          phone: regNoPhone ? null : regPhone.trim(),
          address: regAddress,
          relationLabel: regRelation,
          ...(familyAnchor ? { familyOfPatientId: familyAnchor.id } : {}),
          allergies: parseTagList(regAllergies),
          chronicConditions: parseTagList(regChronic),
          dpdpConsentAccepted: regConsent,
        }),
      });
      const data = (await res.json()) as { patient?: PatientRecord; error?: string; issues?: Array<{ message: string }> };
      if (!res.ok || !data.patient) {
        throw new Error(data.issues?.[0]?.message ?? data.error ?? "Registration failed.");
      }

      if (startConsult && canAuthorErx) {
        const consultation = await startDirectConsultation(
          data.patient.id,
          regChiefComplaint,
        );
        return { patient: data.patient, consultationId: consultation.id };
      }

      return { patient: data.patient, consultationId: null };
    },
    onSuccess: ({ patient, consultationId }) => {
      setSelectedPatient(patient);
      setShowRegisterForm(false);
      if (patient.familyGroupId) {
        setFamilyFilterId(patient.id);
        setSearchTerm("");
      } else {
        setFamilyFilterId(null);
        setSearchTerm(patient.phone ?? patient.uhid);
      }
      setFamilyAnchor(null);
      setRegNoPhone(false);
      setRegPhone("");
      setRegAddress("");
      setRegRelation("Self");
      setRegName("");
      setRegAllergies("");
      setRegChronic("");
      setRegChiefComplaint("");
      void queryClient.invalidateQueries({ queryKey: ["patients-search"] });
      if (consultationId) {
        void queryClient.invalidateQueries({ queryKey: ["clinic-queue"] });
        void queryClient.invalidateQueries({ queryKey: ["clinic-unpaid"] });
        router.push(`/clinic/erx/${consultationId}`);
      }
    },
    onError: (err) => {
      setRegError(err instanceof Error ? err.message : "Failed to register patient.");
    },
  });

  const createTokenMutation = useMutation({
    mutationFn: async () => {
      setQueueError(null);
      if (!selectedPatient) throw new Error("Select or register a patient first.");
      if (!effectiveDoctorId) throw new Error("No active doctor available.");

      const res = await fetch("/api/clinic/queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: selectedPatient.id,
          doctorId: effectiveDoctorId,
          queueType,
          chiefComplaint,
          consultationFee,
          paymentMode,
          ...(paymentMode === "SPLIT" ? { cashAmount, upiAmount } : {}),
        }),
      });
      const data = (await res.json()) as { error?: string; issues?: Array<{ message: string }> };
      if (!res.ok) {
        throw new Error(data.issues?.[0]?.message ?? data.error ?? "Failed to issue token.");
      }
      return data;
    },
    onSuccess: () => {
      setChiefComplaint("");
      void queryClient.invalidateQueries({ queryKey: ["clinic-queue"] });
      void queryClient.invalidateQueries({ queryKey: ["clinic-unpaid"] });
    },
    onError: (err) => {
      setQueueError(err instanceof Error ? err.message : "Failed to issue OPD token.");
    },
  });

  const statusMutation = useMutation({
    mutationFn: async ({ id, queueStatus }: { id: string; queueStatus: QueueItem["queueStatus"] }) => {
      const res = await fetch(`/api/clinic/queue/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ queueStatus }),
      });
      if (!res.ok) throw new Error("Failed to update token status");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["clinic-queue"] });
      void queryClient.invalidateQueries({ queryKey: ["clinic-unpaid"] });
    },
  });

  const collectPaymentMutation = useMutation({
    mutationFn: async ({
      id,
      consultationFee: fee,
      paymentMode: mode,
    }: {
      id: string;
      consultationFee: string;
      paymentMode: "CASH" | "UPI";
    }) => {
      setUnpaidError(null);
      const res = await fetch(`/api/clinic/queue/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consultationFee: fee,
          paymentMode: mode,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to mark fee as paid.");
      }
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["clinic-queue"] });
      void queryClient.invalidateQueries({ queryKey: ["clinic-unpaid"] });
    },
    onError: (err) => {
      setUnpaidError(err instanceof Error ? err.message : "Failed to collect payment.");
    },
  });

  function handleRegisterSubmit(e: FormEvent) {
    e.preventDefault();
    registerMutation.mutate({ startConsult: canAuthorErx });
  }

  function handleTokenSubmit(e: FormEvent) {
    e.preventDefault();
    createTokenMutation.mutate();
  }

  const patients = patientsQuery.data?.patients ?? [];
  const allConsultations = queueQuery.data?.consultations ?? [];
  const filteredConsultations =
    statusFilter === "ALL"
      ? allConsultations
      : allConsultations.filter((c) => c.queueStatus === statusFilter);
  const unpaidSummary = unpaidQuery.data?.unpaidSummary ??
    queueQuery.data?.unpaidSummary ?? { count: 0, totalPendingRupees: "0.00" };
  const unpaidQueryLower = unpaidSearch.trim().toLowerCase();
  const unpaidList = (unpaidQuery.data?.consultations ?? []).filter((item) => {
    if (!unpaidQueryLower) return true;
    return (
      item.patient.fullName.toLowerCase().includes(unpaidQueryLower) ||
      (item.patient.phone ?? "").includes(unpaidQueryLower) ||
      item.patient.uhid.toLowerCase().includes(unpaidQueryLower) ||
      item.receiptNumber.toLowerCase().includes(unpaidQueryLower)
    );
  });

  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
      {/* Left Column: Family Profile Mobile Search & DPDP Registration */}
      <div className="space-y-6 lg:col-span-5">
        <Card data-tour="opd-search">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-teal-700" />
                <CardTitle>Patient &amp; Family Search</CardTitle>
              </div>
              <Button
                data-tour="opd-register"
                type="button"
                size="sm"
                variant={showRegisterForm ? "secondary" : "default"}
                onClick={() => {
                  if (showRegisterForm) {
                    setShowRegisterForm(false);
                    setFamilyAnchor(null);
                  } else {
                    openNewPatientForm();
                  }
                }}
              >
                <UserPlus className="h-4 w-4" />
                <span>{showRegisterForm ? "Close Form" : "Register Patient"}</span>
              </Button>
            </div>
            <CardDescription>
              Search by mobile, UHID, or name. Linked family members (with or without a phone)
              appear together automatically.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  value={searchTerm}
                  onChange={(e) => {
                    setFamilyFilterId(null);
                    setSearchTerm(e.target.value);
                  }}
                  placeholder="Search mobile (e.g. 9820111222), UHID, or name"
                  className="pl-9"
                  aria-label="Search patient by mobile, UHID, or name"
                />
              </div>
              {familyFilterId && (
                <div className="flex items-center justify-between rounded-md border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs text-teal-900">
                  <span>Showing linked family group members</span>
                  <button
                    type="button"
                    onClick={() => setFamilyFilterId(null)}
                    className="font-semibold underline hover:text-teal-700"
                  >
                    Show all
                  </button>
                </div>
              )}
            </div>

            {showRegisterForm && (
              <form
                onSubmit={handleRegisterSubmit}
                className="space-y-3 rounded-lg border border-teal-200 bg-teal-50/40 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-900">
                    {familyAnchor
                      ? "Add Family Member (DPDP Compliant)"
                      : "New Patient Registration (DPDP Compliant)"}
                  </h4>
                  {familyAnchor && (
                    <button
                      type="button"
                      onClick={() => setFamilyAnchor(null)}
                      className="text-xs font-medium text-slate-600 underline hover:text-slate-900"
                    >
                      Unlink
                    </button>
                  )}
                </div>

                {familyAnchor && (
                  <div className="rounded-md border border-teal-300 bg-white px-3 py-2 text-xs text-teal-900">
                    Linking to <strong>{familyAnchor.fullName}</strong> ({familyAnchor.uhid})
                    {familyAnchor.phone ? ` · +91 ${familyAnchor.phone}` : " · No mobile number"}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2 space-y-1">
                    <Label htmlFor="reg-name">Full Name</Label>
                    <Input
                      id="reg-name"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="e.g. Rohan Deshpande"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="reg-age">Age (Years)</Label>
                    <Input
                      id="reg-age"
                      type="number"
                      min={0}
                      max={130}
                      required
                      value={regAge}
                      onChange={(e) => setRegAge(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="reg-gender">Gender</Label>
                    <select
                      id="reg-gender"
                      value={regGender}
                      onChange={(e) => setRegGender(e.target.value as typeof regGender)}
                      className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                    >
                      <option value="MALE">Male</option>
                      <option value="FEMALE">Female</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="reg-phone">Mobile (10 digits)</Label>
                    <Input
                      id="reg-phone"
                      required={!regNoPhone}
                      disabled={regNoPhone}
                      value={regNoPhone ? "" : regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder={regNoPhone ? "No mobile number" : "9820111999"}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="reg-relation">Family Relation</Label>
                    <select
                      id="reg-relation"
                      value={regRelation}
                      onChange={(e) => setRegRelation(e.target.value)}
                      className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                    >
                      {FAMILY_RELATION_OPTIONS.map((rel) => (
                        <option key={rel} value={rel}>
                          {rel}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="col-span-2 flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={regNoPhone}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setRegNoPhone(checked);
                        if (checked) {
                          setRegPhone("");
                        }
                      }}
                      className="h-4 w-4 rounded border-slate-300 text-teal-700"
                    />
                    <span>
                      No mobile number (patient can still be searched later by UHID or Name)
                    </span>
                  </label>
                  <div className="col-span-2 space-y-1">
                    <Label htmlFor="reg-address">Address</Label>
                    <Input
                      id="reg-address"
                      required
                      value={regAddress}
                      onChange={(e) => setRegAddress(e.target.value)}
                      placeholder="Flat / Street / City / Pincode"
                    />
                  </div>
                  <div className="col-span-2 space-y-1">
                    <Label htmlFor="reg-allergies">Allergies (comma-separated)</Label>
                    <Input
                      id="reg-allergies"
                      value={regAllergies}
                      onChange={(e) => setRegAllergies(e.target.value)}
                      placeholder="Penicillin, Sulfa Drugs"
                    />
                  </div>
                  <div className="col-span-2 space-y-1">
                    <Label htmlFor="reg-chronic">Chronic Conditions (comma-separated)</Label>
                    <Input
                      id="reg-chronic"
                      value={regChronic}
                      onChange={(e) => setRegChronic(e.target.value)}
                      placeholder="Type 2 Diabetes, Hypertension"
                    />
                  </div>
                  {canAuthorErx && (
                    <div className="col-span-2 space-y-1">
                      <Label htmlFor="reg-complaint">Chief Complaint (optional for quick start)</Label>
                      <Input
                        id="reg-complaint"
                        value={regChiefComplaint}
                        onChange={(e) => setRegChiefComplaint(e.target.value)}
                        placeholder="e.g. Fever & cold since 2 days (editable inside e-Rx)"
                      />
                    </div>
                  )}
                </div>

                <label className="flex items-start gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={regConsent}
                    onChange={(e) => setRegConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700"
                  />
                  <span>
                    Patient consents to clinical record &amp; prescription processing under DPDP Act
                    (consent timestamp recorded on save).
                  </span>
                </label>

                {regError && (
                  <p className="rounded bg-red-50 px-2.5 py-1.5 text-xs text-red-700" role="alert">
                    {regError}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit" size="sm" disabled={registerMutation.isPending}>
                    {canAuthorErx ? (
                      <>
                        <Stethoscope className="h-3.5 w-3.5" />
                        <span>
                          {registerMutation.isPending
                            ? "Starting Consult..."
                            : "Register & Start Consult"}
                        </span>
                      </>
                    ) : (
                      <span>
                        {registerMutation.isPending
                          ? "Registering..."
                          : "Save Patient & Record Consent"}
                      </span>
                    )}
                  </Button>
                  {canAuthorErx && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={registerMutation.isPending}
                      onClick={() => registerMutation.mutate({ startConsult: false })}
                    >
                      Save Patient Only
                    </Button>
                  )}
                </div>
              </form>
            )}

            {quickStartError && (
              <p className="rounded bg-red-50 px-2.5 py-1.5 text-xs text-red-700" role="alert">
                {quickStartError}
              </p>
            )}

            <div className="max-h-[calc(100vh-19rem)] min-h-[260px] space-y-2 overflow-y-auto pr-1">
              {patients.map((patient) => {
                const isSelected = selectedPatient?.id === patient.id;
                return (
                  <div
                    key={patient.id}
                    className={`rounded-lg border p-3 transition-colors ${
                      isSelected ? "border-teal-600 bg-teal-50/60" : "border-slate-200 bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{patient.fullName}</span>
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {patient.uhid}
                          </Badge>
                          {patient.relationLabel && (
                            <Badge variant="secondary">{patient.relationLabel}</Badge>
                          )}
                          {!patient.phone && (
                            <Badge variant="outline" className="text-[10px] text-slate-500">
                              No Mobile
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {patient.age}y / {patient.gender} ·{" "}
                          {patient.phone ? `+91 ${patient.phone}` : "Search by UHID / Name"}
                        </p>
                        <p className="text-[11px] text-emerald-700">
                          DPDP Consent: {new Date(patient.consentGivenAt).toLocaleDateString("en-IN")}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          title={`Add a family member linked to ${patient.fullName}`}
                          onClick={() => openAddFamilyMemberForm(patient)}
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          <span>+ Family</span>
                        </Button>
                        {patient.familyGroupId && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setFamilyFilterId(patient.id);
                              setSearchTerm("");
                            }}
                          >
                            <Users className="h-3.5 w-3.5" />
                            <span>Family</span>
                          </Button>
                        )}
                        {canAuthorErx && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={quickConsultMutation.isPending || !effectiveDoctorId}
                            onClick={() => quickConsultMutation.mutate(patient.id)}
                          >
                            <Stethoscope className="h-3.5 w-3.5" />
                            <span>
                              {quickConsultMutation.isPending ? "Opening..." : "Consult Now"}
                            </span>
                          </Button>
                        )}
                        {(!canAuthorErx || showManualTokenForm) && (
                          <Button
                            type="button"
                            size="sm"
                            variant={isSelected ? "default" : "outline"}
                            onClick={() => setSelectedPatient(patient)}
                          >
                            {isSelected ? "Selected" : "Select"}
                          </Button>
                        )}
                      </div>
                    </div>

                    {(patient.allergies.length > 0 || patient.chronicConditions.length > 0) && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {patient.allergies.map((allergy) => (
                          <Badge key={allergy} variant="destructive">
                            <AlertTriangle className="mr-1 h-3 w-3" />
                            Allergy: {allergy}
                          </Badge>
                        ))}
                        {patient.chronicConditions.map((cond) => (
                          <Badge key={cond} variant="warning">
                            {cond}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {patients.length === 0 && !patientsQuery.isLoading && (
                <p className="py-4 text-center text-sm text-slate-500">
                  No matching family profiles found.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Right Column: Today's Visits & Optional Manual Token / Entry 74 Billing */}
      <div className="space-y-6 lg:col-span-7">
        <Card data-tour="opd-token-form">
          <CardHeader className={showManualTokenForm ? undefined : "pb-4"}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <IndianRupee className="h-5 w-5 text-teal-700" />
                <CardTitle>
                  {canAuthorErx
                    ? "Manual Token / Advance Receipt (Optional)"
                    : "Issue OPD Token & Consultation Receipt"}
                </CardTitle>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="default">GST Exempt · Entry 74</Badge>
                {canAuthorErx && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowManualTokenForm((v) => !v)}
                  >
                    {showManualTokenForm ? "Hide Form" : "Show Form"}
                  </Button>
                )}
              </div>
            </div>
            <CardDescription>
              {showManualTokenForm
                ? selectedPatient
                  ? `Selected Patient: ${selectedPatient.fullName} (${selectedPatient.uhid})`
                  : "Select a patient from the search panel on the left to issue an OPD token."
                : "Single-doctor quick mode active: click 'Consult Now' or 'Register & Start Consult' on the left to jump straight into e-Rx and collect the ₹100.00 fee inside the visit."}
            </CardDescription>
          </CardHeader>
          {showManualTokenForm && (
          <CardContent>
            <form onSubmit={handleTokenSubmit} className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="opd-doctor">Consulting Doctor</Label>
                {isSingleDoctorClinic && defaultDoctor ? (
                  <div
                    id="opd-doctor"
                    className="flex h-10 w-full items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-800"
                  >
                    {defaultDoctor.fullName}{" "}
                    {defaultDoctor.doctorQualification
                      ? `(${defaultDoctor.doctorQualification})`
                      : ""}
                  </div>
                ) : (
                  <select
                    id="opd-doctor"
                    value={effectiveDoctorId}
                    onChange={(e) => setDoctorId(e.target.value)}
                    className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                  >
                    {doctors.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.fullName} {doc.doctorQualification ? `(${doc.doctorQualification})` : ""}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="space-y-1">
                <Label htmlFor="opd-type">Visit Type</Label>
                <select
                  id="opd-type"
                  value={queueType}
                  onChange={(e) => setQueueType(e.target.value as typeof queueType)}
                  className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="WALK_IN">Walk-in Token</option>
                  <option value="APPOINTMENT">Scheduled Appointment</option>
                </select>
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label htmlFor="opd-complaint">Chief Complaint</Label>
                <Input
                  id="opd-complaint"
                  required
                  value={chiefComplaint}
                  onChange={(e) => setChiefComplaint(e.target.value)}
                  placeholder="e.g. Fever & sore throat since 2 days"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="opd-fee">Consultation Fee (₹ · GST Exempt)</Label>
                <Input
                  id="opd-fee"
                  required
                  value={consultationFee}
                  onChange={(e) => setConsultationFee(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="opd-pay-mode">Payment Mode</Label>
                <select
                  id="opd-pay-mode"
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value as typeof paymentMode)}
                  className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="SPLIT">Cash + UPI Split</option>
                  <option value="CREDIT">Pending / Credit</option>
                </select>
              </div>

              {paymentMode === "SPLIT" && (
                <>
                  <div className="space-y-1">
                    <Label htmlFor="opd-cash">Cash Amount (₹)</Label>
                    <Input
                      id="opd-cash"
                      required
                      value={cashAmount}
                      onChange={(e) => setCashAmount(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="opd-upi">UPI Amount (₹)</Label>
                    <Input
                      id="opd-upi"
                      required
                      value={upiAmount}
                      onChange={(e) => setUpiAmount(e.target.value)}
                    />
                  </div>
                </>
              )}

              {queueError && (
                <p
                  className="sm:col-span-2 rounded bg-red-50 px-3 py-2 text-xs text-red-700"
                  role="alert"
                >
                  {queueError}
                </p>
              )}

              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  disabled={!selectedPatient || createTokenMutation.isPending}
                >
                  {createTokenMutation.isPending
                    ? "Issuing Token..."
                    : "Issue Token & Entry 74 Receipt"}
                </Button>
              </div>
            </form>
          </CardContent>
          )}
        </Card>

        <Card data-tour="opd-queue">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <ClipboardList className="h-5 w-5 text-teal-700" />
                <CardTitle>
                  {showUnpaidPanel
                    ? `Unpaid Patients — All Dates (${unpaidSummary.count})`
                    : `Today's Visits (${allConsultations.length})`}
                </CardTitle>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={showUnpaidPanel ? "default" : "outline"}
                  className={
                    showUnpaidPanel
                      ? "bg-amber-600 text-white hover:bg-amber-700"
                      : unpaidSummary.count > 0
                        ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                        : undefined
                  }
                  onClick={() => setShowUnpaidPanel((v) => !v)}
                >
                  <IndianRupee className="h-3.5 w-3.5" />
                  <span>Unpaid Patients</span>
                  <span
                    className={`ml-0.5 inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none ${
                      showUnpaidPanel
                        ? "bg-white text-amber-800"
                        : unpaidSummary.count > 0
                          ? "bg-amber-600 text-white"
                          : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {unpaidSummary.count}
                  </span>
                </Button>

                {!showUnpaidPanel &&
                  (["ALL", "WAITING", "IN_CONSULTATION", "COMPLETED"] as const).map((status) => (
                    <Button
                      key={status}
                      type="button"
                      size="sm"
                      variant={statusFilter === status ? "default" : "outline"}
                      onClick={() => setStatusFilter(status)}
                    >
                      {status === "ALL" ? "All" : status.replace("_", " ")}
                    </Button>
                  ))}
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {showUnpaidPanel ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                  <div>
                    <span className="font-semibold">Total Pending Dues: </span>
                    <span className="font-mono font-bold">₹{unpaidSummary.totalPendingRupees}</span>
                    <span className="ml-2 text-xs text-amber-800">
                      across {unpaidSummary.count} unpaid visit(s)
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowUnpaidPanel(false)}
                  >
                    Back to Today&apos;s Visits
                  </Button>
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <Input
                    value={unpaidSearch}
                    onChange={(e) => setUnpaidSearch(e.target.value)}
                    placeholder="Filter unpaid patients by name, mobile, UHID, or receipt no."
                    className="pl-9"
                  />
                </div>

                {unpaidError && (
                  <p className="rounded bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
                    {unpaidError}
                  </p>
                )}

                {unpaidQuery.isLoading ? (
                  <p className="py-6 text-center text-sm text-slate-500">
                    Loading unpaid patient visits...
                  </p>
                ) : unpaidList.length === 0 ? (
                  <p className="py-6 text-center text-sm text-emerald-700">
                    {unpaidSummary.count === 0
                      ? "All OPD consultation fees are paid!"
                      : "No unpaid visits match your search."}
                  </p>
                ) : (
                  <div className="max-h-[calc(100vh-22rem)] min-h-[200px] space-y-3 overflow-y-auto pr-1">
                    {unpaidList.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between gap-3 rounded-lg border border-amber-200 bg-white p-4 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {item.patient.fullName}
                          </span>
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {item.patient.uhid}
                          </Badge>
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {item.receiptNumber}
                          </Badge>
                          <Badge variant="warning">
                            Due ₹{item.balanceDue ?? item.consultationFee}
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-600">
                          Visit:{" "}
                          {new Date(item.visitDate).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}{" "}
                          · {item.patient.phone ? `+91 ${item.patient.phone}` : "No mobile"} ·{" "}
                          {item.doctor.fullName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {item.chiefComplaint} · Fee ₹{item.consultationFee} ({item.paymentStatus})
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={collectPaymentMutation.isPending}
                          onClick={() =>
                            collectPaymentMutation.mutate({
                              id: item.id,
                              consultationFee: item.consultationFee,
                              paymentMode: "CASH",
                            })
                          }
                        >
                          Paid Cash
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={collectPaymentMutation.isPending}
                          onClick={() =>
                            collectPaymentMutation.mutate({
                              id: item.id,
                              consultationFee: item.consultationFee,
                              paymentMode: "UPI",
                            })
                          }
                        >
                          Paid UPI
                        </Button>
                        <Link
                          href={`/clinic/receipts/${item.id}`}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>Receipt</span>
                        </Link>
                        {canAuthorErx && (
                          <Link
                            href={`/clinic/erx/${item.id}`}
                            className="inline-flex h-8 items-center gap-1 rounded-md bg-teal-700 px-3 text-xs font-medium text-white hover:bg-teal-800"
                          >
                            <span>Open Visit</span>
                          </Link>
                        )}
                      </div>
                    </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="max-h-[calc(100vh-22rem)] min-h-[200px] space-y-3 overflow-y-auto pr-1">
            {filteredConsultations.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-teal-700 text-xs font-bold text-white">
                      #{item.tokenNumber}
                    </span>
                    <span className="font-semibold text-slate-900">{item.patient.fullName}</span>
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {item.receiptNumber}
                    </Badge>
                    <Badge
                      variant={
                        item.queueStatus === "COMPLETED"
                          ? "default"
                          : item.queueStatus === "IN_CONSULTATION"
                            ? "warning"
                            : "secondary"
                      }
                    >
                      {item.queueStatus.replace("_", " ")}
                    </Badge>
                    <Badge variant="outline">{item.queueType.replace("_", " ")}</Badge>
                    {item.paymentStatus === "PENDING" && (
                      <Badge variant="warning">Fee Pending</Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">
                    {item.chiefComplaint} · {item.doctor.fullName}
                  </p>
                  <p className="text-xs text-slate-500">
                    Fee: ₹{item.consultationFee} ({item.paymentMode} — Cash ₹{item.cashAmount} / UPI ₹
                    {item.upiAmount})
                    {item.prescription && (
                      <span className="ml-2 font-medium text-teal-700">
                        · Rx Handoff: {item.prescription.pharmacyHandoffStatus}
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {item.queueStatus === "WAITING" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        statusMutation.mutate({ id: item.id, queueStatus: "IN_CONSULTATION" })
                      }
                    >
                      Start Consult
                    </Button>
                  )}
                  {item.queueStatus === "IN_CONSULTATION" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        statusMutation.mutate({ id: item.id, queueStatus: "COMPLETED" })
                      }
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Complete</span>
                    </Button>
                  )}
                  <Link
                    href={`/clinic/receipts/${item.id}`}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Receipt</span>
                  </Link>
                  {canAuthorErx && (
                    <Link
                      href={`/clinic/erx/${item.id}`}
                      className="inline-flex h-8 items-center gap-1 rounded-md bg-teal-700 px-3 text-xs font-medium text-white hover:bg-teal-800"
                    >
                      <span>e-Rx Builder</span>
                    </Link>
                  )}
                </div>
              </div>
            ))}

            {filteredConsultations.length === 0 && (
              <p className="py-6 text-center text-sm text-slate-500">
                No consultations in this queue state today.
              </p>
            )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
