"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Barcode,
  ClipboardList,
  Keyboard,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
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
import {
  calculateInvoiceTotals,
  paiseToRupees,
  rupeesToPaise,
  type GstRatePercent,
} from "@/lib/domain/billing-math";
import { computeLooseUnitLine } from "@/lib/pharmacy/pos-domain";
import {
  ScheduleH1Modal,
  type ScheduleH1CapturedValues,
  type ScheduleH1CartRequirement,
} from "./schedule-h1-modal";

export interface PosBatchOption {
  id: string;
  batchNumber: string;
  expiryDate: string;
  mrpPerStrip: string;
  unitMrp: string;
  availableUnits: number;
  isSample: boolean;
  isQuarantined?: boolean;
  rackLocation: string | null;
  isActive: boolean;
  isExpired: boolean;
}

export interface PosMedicineItem {
  id: string;
  skuCode: string;
  barcode: string | null;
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
  reorderLevelUnits?: number;
  stockStatus?: "OUT_OF_STOCK" | "LOW_STOCK" | "OK";
  recommendedBatchId: string | null;
  totalAvailableUnits: number;
  batches: PosBatchOption[];
}

interface PendingPrescriptionItem {
  medicineId?: string;
  skuCode?: string;
  medicineName: string;
  qtyUnits: number;
  matchedMedicine: PosMedicineItem | null;
}

interface PendingPrescription {
  id: string;
  prescriptionNumber: string;
  consultationId: string | null;
  diagnosis: string | null;
  sentToPharmacyAt: string;
  patient: {
    id: string;
    uhid: string;
    fullName: string;
    age: number;
    gender: string;
    phone: string | null;
    address: string;
    allergies: string[];
  };
  doctor: {
    id: string;
    fullName: string;
    doctorQualification: string | null;
    medicalCouncilRegNo: string | null;
  };
  items: PendingPrescriptionItem[];
}

interface RecentInvoiceSummary {
  id: string;
  invoiceNumber: string;
  paymentMode: string;
  grandTotal: string;
  snapshotPatientName: string | null;
  createdAt: string;
  _count: { scheduleH1Records: number };
}

interface CartLine {
  lineKey: string;
  medicine: PosMedicineItem;
  batchId: string;
  qtyUnits: number;
  discountRupees: string;
}

export function PosWorkspace() {
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const didMountSearchRef = useRef(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [catalog, setCatalog] = useState<PosMedicineItem[]>([]);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [pendingRxList, setPendingRxList] = useState<PendingPrescription[]>([]);
  const [recentInvoices, setRecentInvoices] = useState<RecentInvoiceSummary[]>(
    [],
  );

  const [cart, setCart] = useState<CartLine[]>([]);
  const [linkedRxId, setLinkedRxId] = useState<string | null>(null);
  const [linkedConsultationId, setLinkedConsultationId] = useState<
    string | null
  >(null);
  const [linkedPatientId, setLinkedPatientId] = useState<string | null>(null);

  const [customerName, setCustomerName] = useState("Walk-In Customer");
  const [customerAge, setCustomerAge] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [doctorQualification, setDoctorQualification] = useState("");
  const [doctorRegNo, setDoctorRegNo] = useState("");

  const [paymentMode, setPaymentMode] = useState<
    "CASH" | "UPI" | "CARD" | "SPLIT" | "CREDIT"
  >("CASH");
  const [isInterState, setIsInterState] = useState(false);
  const [customerGstin, setCustomerGstin] = useState("");

  const [h1ModalOpen, setH1ModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [refreshingPendingRx, setRefreshingPendingRx] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadCatalog = useCallback(async (q: string) => {
    const res = await fetch(
      `/api/pharmacy/catalog?q=${encodeURIComponent(q)}&limit=15`,
    );
    if (res.ok) {
      const data = (await res.json()) as { medicines: PosMedicineItem[] };
      setCatalog(data.medicines);
      setHighlightedIdx(0);
    }
  }, []);

  const loadPendingPrescriptions = useCallback(
    async (showSpinFeedback = false) => {
      setRefreshingPendingRx(true);
      try {
        const [res] = await Promise.all([
          fetch("/api/pharmacy/pending-prescriptions"),
          showSpinFeedback
            ? new Promise((resolve) => setTimeout(resolve, 450))
            : Promise.resolve(),
        ]);
        if (res.ok) {
          const data = (await res.json()) as {
            prescriptions: PendingPrescription[];
          };
          setPendingRxList(data.prescriptions);
        }
      } finally {
        setRefreshingPendingRx(false);
      }
    },
    [],
  );

  const loadRecentInvoices = useCallback(async () => {
    const res = await fetch("/api/pharmacy/invoices?limit=10");
    if (res.ok) {
      const data = (await res.json()) as { invoices: RecentInvoiceSummary[] };
      setRecentInvoices(data.invoices);
    }
  }, []);

  useEffect(() => {
    void loadCatalog("");
    void loadPendingPrescriptions();
    void loadRecentInvoices();
    searchInputRef.current?.focus();

    const POLL_INTERVAL_MS = 20 * 60 * 1000; // 20 minutes
    const timer = setInterval(() => {
      void loadPendingPrescriptions();
    }, POLL_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [loadCatalog, loadPendingPrescriptions, loadRecentInvoices]);
  useEffect(() => {
    if (!didMountSearchRef.current) {
      didMountSearchRef.current = true;
      return;
    }
    const handle = setTimeout(() => {
      void loadCatalog(searchQuery);
    }, 120);
    return () => clearTimeout(handle);
  }, [searchQuery, loadCatalog]);

  const addMedicineToCart = useCallback(
    (med: PosMedicineItem, requestedQty = 1) => {
      setErrorMessage(null);
      setStatusMessage(null);

      const fefoBatchId = med.recommendedBatchId;
      if (!fefoBatchId) {
        const hasExpiredOnly = med.batches.some(
          (b) => b.isExpired && b.availableUnits > 0,
        );
        setErrorMessage(
          hasExpiredOnly
            ? `Blocked: ${med.brandName} only has expired batches in stock.`
            : `No active non-expired stock available for ${med.brandName}.`,
        );
        return;
      }

      const fefoBatch = med.batches.find((b) => b.id === fefoBatchId);
      if (!fefoBatch) return;

      setCart((prev) => {
        const existingIndex = prev.findIndex(
          (line) => line.medicine.id === med.id && line.batchId === fefoBatchId,
        );
        if (existingIndex >= 0) {
          const updated = [...prev];
          const existing = updated[existingIndex]!;
          const nextQty = Math.min(
            existing.qtyUnits + requestedQty,
            fefoBatch.availableUnits,
          );
          updated[existingIndex] = { ...existing, qtyUnits: nextQty };
          return updated;
        }
        return [
          ...prev,
          {
            lineKey: `${med.id}-${fefoBatchId}-${Date.now()}`,
            medicine: med,
            batchId: fefoBatchId,
            qtyUnits: Math.min(requestedQty, fefoBatch.availableUnits),
            discountRupees: "0",
          },
        ];
      });
    },
    [],
  );

  // Compute live exact-paisa lines and totals
  const computedCart = useMemo(() => {
    const lines = cart.map((line) => {
      const batch =
        line.medicine.batches.find((b) => b.id === line.batchId) ??
        line.medicine.batches[0];
      if (!batch) {
        return null;
      }
      const stripMrpPaise = rupeesToPaise(batch.mrpPerStrip);
      const maxAllowedPaise =
        (stripMrpPaise / BigInt(line.medicine.unitsPerStrip)) *
        BigInt(line.qtyUnits);

      let discountPaise = 0n;
      try {
        discountPaise = line.discountRupees.trim()
          ? rupeesToPaise(line.discountRupees)
          : 0n;
      } catch {
        discountPaise = 0n;
      }
      const clampedDiscountPaise =
        discountPaise < 0n
          ? 0n
          : discountPaise > maxAllowedPaise
            ? maxAllowedPaise
            : discountPaise;

      const calc = computeLooseUnitLine({
        stripMrpPaise,
        unitsPerStrip: line.medicine.unitsPerStrip,
        qtyUnits: line.qtyUnits,
        gstRatePercent: line.medicine.gstRate as GstRatePercent,
        isInterState,
        billedLineGrossPaise: maxAllowedPaise - clampedDiscountPaise,
      });

      return {
        line,
        batch,
        calc,
      };
    });

    const validComputed = lines.filter(
      (item): item is NonNullable<typeof item> => item !== null,
    );
    const totals = calculateInvoiceTotals(
      validComputed.map((item) => item.calc),
    );
    return { items: validComputed, totals };
  }, [cart, isInterState]);

  const h1Requirements = useMemo<ScheduleH1CartRequirement[]>(() => {
    return computedCart.items
      .filter((item) => item.line.medicine.scheduleType === "H1")
      .map((item) => ({
        medicineId: item.line.medicine.id,
        medicineName: item.line.medicine.brandName,
        batchNumber: item.batch.batchNumber,
        qtyUnits: item.line.qtyUnits,
      }));
  }, [computedCart]);

  const submitCheckout = useCallback(
    async (scheduleH1Entries?: ScheduleH1CapturedValues[]) => {
      if (computedCart.items.length === 0) {
        setErrorMessage(
          "Cart is empty. Scan a barcode or search medicine (F2).",
        );
        return;
      }

      // Client-side hard block on expired batches
      const expiredItem = computedCart.items.find((i) => i.batch.isExpired);
      if (expiredItem) {
        setErrorMessage(
          `Blocked: Batch ${expiredItem.batch.batchNumber} of ${expiredItem.line.medicine.brandName} is expired.`,
        );
        return;
      }

      setSubmitting(true);
      setErrorMessage(null);
      setStatusMessage(null);

      try {
        const res = await fetch("/api/pharmacy/invoices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prescriptionId: linkedRxId ?? undefined,
            consultationId: linkedConsultationId ?? undefined,
            patientId: linkedPatientId ?? undefined,
            customerName: customerName.trim() || "Walk-In Customer",
            customerAge: customerAge ? Number(customerAge) : undefined,
            customerAddress: customerAddress.trim() || undefined,
            doctorName: doctorName.trim() || undefined,
            doctorQualification: doctorQualification.trim() || undefined,
            doctorRegNo: doctorRegNo.trim() || undefined,
            paymentMode,
            isInterState,
            customerGstin: customerGstin.trim() || undefined,
            items: computedCart.items.map((item) => ({
              medicineId: item.line.medicine.id,
              batchId: item.batch.id,
              qtyUnits: item.line.qtyUnits,
              discountAmount: paiseToRupees(item.calc.discountPaise),
            })),
            scheduleH1Entries,
          }),
        });

        const data = (await res.json()) as {
          error?: string;
          invoice?: { id: string; invoiceNumber: string };
        };

        if (!res.ok || !data.invoice) {
          setErrorMessage(data.error ?? "Failed to finalize invoice.");
          return;
        }

        setH1ModalOpen(false);
        setStatusMessage(
          `Invoice ${data.invoice.invoiceNumber} saved. Opening print view...`,
        );
        setCart([]);
        setLinkedRxId(null);
        setLinkedConsultationId(null);
        setLinkedPatientId(null);
        await Promise.all([
          loadCatalog(searchQuery),
          loadPendingPrescriptions(),
          loadRecentInvoices(),
        ]);
        window.dispatchEvent(new CustomEvent("pharmacy-inventory-updated"));
        router.push(`/pharmacy/invoices/${data.invoice.id}/print`);
      } catch {
        setErrorMessage("Network error while saving invoice.");
      } finally {
        setSubmitting(false);
      }
    },
    [
      computedCart.items,
      customerAddress,
      customerAge,
      customerGstin,
      customerName,
      doctorName,
      doctorQualification,
      doctorRegNo,
      isInterState,
      linkedConsultationId,
      linkedPatientId,
      linkedRxId,
      loadCatalog,
      loadPendingPrescriptions,
      loadRecentInvoices,
      paymentMode,
      router,
      searchQuery,
    ],
  );

  const handleSaveAndPrint = useCallback(() => {
    if (computedCart.items.length === 0) {
      setErrorMessage(
        "Add at least one medicine before checkout (F2 to search).",
      );
      return;
    }
    if (h1Requirements.length > 0) {
      setH1ModalOpen(true);
      return;
    }
    void submitCheckout();
  }, [computedCart.items.length, h1Requirements.length, submitCheckout]);

  // Global keyboard-first shortcuts: F2 (search/barcode), F10 (save & print)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "F2") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === "F10") {
        e.preventDefault();
        if (!h1ModalOpen && !submitting) {
          handleSaveAndPrint();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSaveAndPrint, h1ModalOpen, submitting]);

  async function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIdx((prev) =>
        catalog.length === 0 ? 0 : (prev + 1) % catalog.length,
      );
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIdx((prev) =>
        catalog.length === 0 ? 0 : (prev - 1 + catalog.length) % catalog.length,
      );
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const query = searchQuery.trim();
      if (!query) return;

      // First try exact barcode match for USB barcode scanner
      const exactBarcode = catalog.find(
        (m) =>
          m.barcode === query ||
          m.skuCode.toLowerCase() === query.toLowerCase(),
      );
      if (exactBarcode) {
        addMedicineToCart(exactBarcode, 1);
        setSearchQuery("");
        return;
      }

      // Check backend exact barcode lookup if not in current slice
      const barcodeRes = await fetch(
        `/api/pharmacy/catalog?barcode=${encodeURIComponent(query)}`,
      );
      if (barcodeRes.ok) {
        const barcodeData = (await barcodeRes.json()) as {
          medicines: PosMedicineItem[];
        };
        if (barcodeData.medicines[0]) {
          addMedicineToCart(barcodeData.medicines[0], 1);
          setSearchQuery("");
          return;
        }
      }

      const selected = catalog[highlightedIdx] ?? catalog[0];
      if (selected) {
        addMedicineToCart(selected, 1);
        setSearchQuery("");
      }
    }
  }

  function pullPrescriptionToCart(rx: PendingPrescription) {
    setErrorMessage(null);
    const pulledLines: CartLine[] = [];
    const missingNames: string[] = [];

    for (const item of rx.items) {
      const med = item.matchedMedicine;
      if (!med || !med.recommendedBatchId) {
        missingNames.push(item.medicineName);
        continue;
      }
      const fefoBatch = med.batches.find(
        (b) => b.id === med.recommendedBatchId,
      );
      if (!fefoBatch) {
        missingNames.push(item.medicineName);
        continue;
      }
      pulledLines.push({
        lineKey: `rx-${rx.id}-${med.id}-${fefoBatch.id}`,
        medicine: med,
        batchId: fefoBatch.id,
        qtyUnits: Math.max(
          1,
          Math.min(item.qtyUnits, fefoBatch.availableUnits),
        ),
        discountRupees: "0",
      });
    }

    if (pulledLines.length === 0) {
      setErrorMessage(
        `Could not load medicines from ${rx.prescriptionNumber} — check active stock.`,
      );
      return;
    }

    setCart(pulledLines);
    setLinkedRxId(rx.id);
    setLinkedConsultationId(rx.consultationId);
    setLinkedPatientId(rx.patient.id);
    setCustomerName(rx.patient.fullName);
    setCustomerAge(String(rx.patient.age));
    setCustomerAddress(rx.patient.address);
    setDoctorName(rx.doctor.fullName);
    setDoctorQualification(rx.doctor.doctorQualification ?? "MBBS");
    setDoctorRegNo(rx.doctor.medicalCouncilRegNo ?? "");

    setStatusMessage(
      missingNames.length > 0
        ? `Pulled ${rx.prescriptionNumber} (${pulledLines.length} loaded; unavailable: ${missingNames.join(", ")}).`
        : `Pulled ${rx.prescriptionNumber} for ${rx.patient.fullName} with FEFO auto-selected batches.`,
    );
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      {/* Top Shortcuts Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            Pharmacy POS Billing Counter
          </h1>
          <p className="text-xs text-slate-600">
            FEFO auto-batch · Pro-rata loose-tablet MRP · Rule 65 &amp; Schedule
            H1 enforced
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant="outline" className="gap-1 font-mono">
            <Keyboard className="h-3 w-3" />
            F2: Search / Barcode
          </Badge>
          <Badge variant="outline" className="gap-1 font-mono">
            Enter: Add Item
          </Badge>
          <Badge variant="secondary" className="gap-1 font-mono">
            F10: Save &amp; Print
          </Badge>
        </div>
      </div>

      {errorMessage && (
        <div
          className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
          role="alert"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {statusMessage && (
        <div
          className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm font-medium text-teal-900"
          role="status"
        >
          {statusMessage}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left/Center: Barcode/Search + Cart */}
        <div className="space-y-6 lg:col-span-8">
          {/* Search & USB Barcode Input */}
          <Card data-tour="pos-search">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Barcode className="h-4 w-4 text-teal-700" />
                <span>Scan Barcode or Search Brand / Salt / SKU (F2)</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  ref={searchInputRef}
                  id="pos-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  className="pl-9"
                  placeholder="Scan barcode (e.g. 8901234560011) or search Dolo, Paracetamol, Alprax..."
                  autoComplete="off"
                />
              </div>

              <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {catalog.length === 0 ? (
                  <p className="px-3 py-4 text-center text-xs text-slate-500">
                    No matching medicines found.
                  </p>
                ) : (
                  catalog.map((med, idx) => {
                    const fefoBatch = med.batches.find(
                      (b) => b.id === med.recommendedBatchId,
                    );
                    return (
                      <div
                        key={med.id}
                        className={`flex items-center justify-between gap-3 px-3 py-2 text-sm transition-colors ${
                          idx === highlightedIdx
                            ? "bg-teal-50/70"
                            : "bg-white hover:bg-slate-50"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-slate-900">
                              {med.brandName}
                            </span>
                            {med.scheduleType === "H1" && (
                              <Badge variant="warning" className="text-[10px]">
                                H1
                              </Badge>
                            )}
                            {med.scheduleType === "H" && (
                              <Badge variant="outline" className="text-[10px]">
                                H
                              </Badge>
                            )}
                            {med.stockStatus === "OUT_OF_STOCK" && (
                              <Badge variant="destructive" className="text-[10px]">
                                Out of Stock
                              </Badge>
                            )}
                            {med.stockStatus === "LOW_STOCK" && (
                              <Badge variant="warning" className="text-[10px]">
                                Low Stock ({med.totalAvailableUnits}u)
                              </Badge>
                            )}
                            <span className="font-mono text-[11px] text-slate-500">
                              GST {med.gstRate}% · {med.unitsPerStrip}/strip
                            </span>
                          </div>
                          <p className="truncate text-xs text-slate-500">
                            {med.genericName} · SKU {med.skuCode}
                            {med.barcode ? ` · ${med.barcode}` : ""}
                          </p>
                        </div>

                        <div className="flex items-center gap-3">
                          {fefoBatch ? (
                            <div className="text-right text-xs">
                              <div className="font-mono font-semibold text-slate-900">
                                ₹{fefoBatch.unitMrp}/u (₹{fefoBatch.mrpPerStrip}
                                /strip)
                              </div>
                              <div className="text-slate-500">
                                FEFO {fefoBatch.batchNumber} ·{" "}
                                {med.totalAvailableUnits} avail
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs font-semibold text-red-600">
                              Out / Expired
                            </span>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!fefoBatch}
                            onClick={() => addMedicineToCart(med, 1)}
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Add</span>
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </CardContent>
          </Card>

          {/* Active Cart Table */}
          <Card data-tour="pos-cart">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    Billing Cart ({computedCart.items.length} items)
                  </CardTitle>
                  <CardDescription>
                    Adjust integer base units (loose tablets supported with
                    pro-rata MRP cap).
                  </CardDescription>
                </div>
                {linkedRxId && (
                  <Badge variant="secondary">Linked to Clinic Rx</Badge>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {computedCart.items.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500">
                  Press{" "}
                  <kbd className="rounded border px-1.5 py-0.5 font-mono text-xs">
                    F2
                  </kbd>{" "}
                  to scan a barcode or pull a pending Clinic OPD prescription
                  from the right panel.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                        <th className="py-2 pr-2">
                          Medicine &amp; Batch (FEFO)
                        </th>
                        <th className="py-2 px-2">Qty (Units)</th>
                        <th className="py-2 px-2 text-right">Unit MRP</th>
                        <th className="py-2 px-2 text-right">GST</th>
                        <th className="py-2 px-2 text-right">Line Total</th>
                        <th className="py-2 pl-2"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {computedCart.items.map(({ line, batch, calc }) => (
                        <tr key={line.lineKey} className="align-top">
                          <td className="py-3 pr-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-slate-900">
                                {line.medicine.brandName}
                              </span>
                              {line.medicine.scheduleType === "H1" && (
                                <Badge
                                  variant="warning"
                                  className="text-[10px]"
                                >
                                  H1 Mandatory
                                </Badge>
                              )}
                              {calc.isLoose && (
                                <Badge
                                  variant="secondary"
                                  className="text-[10px]"
                                >
                                  Loose ({line.qtyUnits}/
                                  {line.medicine.unitsPerStrip})
                                </Badge>
                              )}
                            </div>
                            <div className="mt-1">
                              <select
                                aria-label={`Batch for ${line.medicine.brandName}`}
                                value={line.batchId}
                                onChange={(e) => {
                                  const nextBatchId = e.target.value;
                                  const nextBatch = line.medicine.batches.find(
                                    (b) => b.id === nextBatchId,
                                  );
                                  setCart((prev) =>
                                    prev.map((item) =>
                                      item.lineKey === line.lineKey
                                        ? {
                                            ...item,
                                            batchId: nextBatchId,
                                            qtyUnits: Math.min(
                                              item.qtyUnits,
                                              Math.max(
                                                1,
                                                nextBatch?.availableUnits ?? 1,
                                              ),
                                            ),
                                          }
                                        : item,
                                    ),
                                  );
                                }}
                                className="h-8 rounded border border-slate-300 bg-white px-2 text-xs"
                              >
                                {line.medicine.batches.map((b) => {
                                  const isFefo =
                                    b.id === line.medicine.recommendedBatchId;
                                  const disabled =
                                    b.isExpired ||
                                    b.isSample ||
                                    Boolean(b.isQuarantined) ||
                                    b.availableUnits <= 0;
                                  const expLabel = new Date(
                                    b.expiryDate,
                                  ).toLocaleDateString("en-IN", {
                                    month: "2-digit",
                                    year: "2-digit",
                                  });
                                  return (
                                    <option
                                      key={b.id}
                                      value={b.id}
                                      disabled={disabled}
                                    >
                                      {isFefo ? "[FEFO] " : ""}
                                      {b.batchNumber} · Exp {expLabel} ·{" "}
                                      {b.availableUnits}u · ₹{b.mrpPerStrip}
                                      {b.isExpired ? " [EXPIRED BLOCKED]" : ""}
                                      {b.isQuarantined ? " [QUARANTINED]" : ""}
                                      {b.isSample ? " [SAMPLE]" : ""}
                                    </option>
                                  );
                                })}
                              </select>
                            </div>
                          </td>
                          <td className="py-3 px-2">
                            <div className="flex items-center gap-1">
                              <Input
                                type="number"
                                min={1}
                                max={batch.availableUnits}
                                step={1}
                                aria-label={`Quantity units for ${line.medicine.brandName}`}
                                value={line.qtyUnits}
                                onChange={(e) => {
                                  const val = Math.max(
                                    1,
                                    Math.min(
                                      batch.availableUnits,
                                      Math.floor(Number(e.target.value) || 1),
                                    ),
                                  );
                                  setCart((prev) =>
                                    prev.map((item) =>
                                      item.lineKey === line.lineKey
                                        ? { ...item, qtyUnits: val }
                                        : item,
                                    ),
                                  );
                                }}
                                className="h-8 w-16 font-mono text-xs"
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 px-2 text-xs"
                                title={`Add 1 full strip (${line.medicine.unitsPerStrip} units)`}
                                onClick={() =>
                                  setCart((prev) =>
                                    prev.map((item) =>
                                      item.lineKey === line.lineKey
                                        ? {
                                            ...item,
                                            qtyUnits: Math.min(
                                              batch.availableUnits,
                                              item.qtyUnits +
                                                line.medicine.unitsPerStrip,
                                            ),
                                          }
                                        : item,
                                    ),
                                  )
                                }
                              >
                                +{line.medicine.unitsPerStrip}
                              </Button>
                            </div>
                            <span className="mt-1 block text-[11px] text-slate-500">
                              Avail: {batch.availableUnits}
                            </span>
                            {line.medicine.reorderLevelUnits !== undefined &&
                              line.medicine.totalAvailableUnits - line.qtyUnits <=
                                line.medicine.reorderLevelUnits && (
                                <span className="block text-[10px] font-semibold text-amber-700">
                                  Low stock after sale
                                </span>
                              )}
                          </td>
                          <td className="py-3 px-2 text-right font-mono text-xs">
                            ₹{paiseToRupees(calc.unitMrpPaise)}
                          </td>
                          <td className="py-3 px-2 text-right font-mono text-xs">
                            <div>{line.medicine.gstRate}%</div>
                            <div className="text-[11px] text-slate-500">
                              {isInterState
                                ? `IGST ₹${paiseToRupees(calc.igstPaise)}`
                                : `C+S ₹${paiseToRupees(calc.cgstPaise + calc.sgstPaise)}`}
                            </div>
                          </td>
                          <td className="py-3 px-2 text-right font-mono font-semibold text-slate-900">
                            ₹{paiseToRupees(calc.billedLineGrossPaise)}
                          </td>
                          <td className="py-3 pl-2 text-right">
                            <button
                              type="button"
                              aria-label={`Remove ${line.medicine.brandName}`}
                              onClick={() =>
                                setCart((prev) =>
                                  prev.filter(
                                    (item) => item.lineKey !== line.lineKey,
                                  ),
                                )
                              }
                              className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Recent POS Invoices */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">
                Recent Rule 65 Pharmacy Invoices
              </CardTitle>
            </CardHeader>
            <CardContent>
              {recentInvoices.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No invoices billed yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {recentInvoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                    >
                      <div>
                        <span className="font-mono font-semibold text-slate-900">
                          {inv.invoiceNumber}
                        </span>
                        <span className="ml-2 text-xs text-slate-600">
                          {inv.snapshotPatientName ?? "Walk-In"} ·{" "}
                          {inv.paymentMode}
                        </span>
                        {inv._count.scheduleH1Records > 0 && (
                          <Badge variant="warning" className="ml-2 text-[10px]">
                            H1 Logged
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-semibold">
                          ₹{inv.grandTotal}
                        </span>
                        <Link
                          href={`/pharmacy/invoices/${inv.id}/print`}
                          className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Printer className="h-3 w-3" />
                          <span>80mm / A5</span>
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Pending Clinic Rx Pull + Totals & Checkout */}
        <div className="space-y-6 lg:col-span-4">
          {/* Live Pending Rx Handoffs */}
          <Card data-tour="pos-pending-rx">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void loadPendingPrescriptions(true)}
                  disabled={refreshingPendingRx}
                  className="flex items-center gap-2 text-left transition-opacity hover:opacity-80 disabled:opacity-70"
                  title="Click to refresh pending Clinic e-Rx queue"
                >
                  <ClipboardList className="h-4 w-4 text-teal-700" />
                  <span className="text-base font-semibold leading-none tracking-tight">
                    Pending Clinic e-Rx ({pendingRxList.length})
                  </span>
                </button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={refreshingPendingRx}
                  aria-busy={refreshingPendingRx}
                  onClick={() => void loadPendingPrescriptions(true)}
                  aria-label="Refresh pending prescriptions"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${refreshingPendingRx ? "animate-spin text-teal-700" : ""}`}
                  />
                </Button>
              </div>
              <CardDescription>
                {refreshingPendingRx
                  ? "Refreshing Clinic OPD queue..."
                  : "Prescriptions sent from Clinic OPD with status "}
                {!refreshingPendingRx && <code>PENDING</code>}
                {!refreshingPendingRx && "."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {pendingRxList.length === 0 ? (
                <p className="rounded-md bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                  No pending OPD prescriptions in queue.
                </p>
              ) : (
                pendingRxList.map((rx) => (
                  <div
                    key={rx.id}
                    className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-bold text-teal-800">
                          {rx.prescriptionNumber}
                        </p>
                        <p className="text-sm font-semibold text-slate-900">
                          {rx.patient.fullName}{" "}
                          <span className="font-normal text-xs text-slate-500">
                            ({rx.patient.uhid})
                          </span>
                        </p>
                        <p className="text-xs text-slate-600">
                          {rx.doctor.fullName}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => pullPrescriptionToCart(rx)}
                      >
                        Pull to Cart
                      </Button>
                    </div>
                    {rx.patient.allergies.length > 0 && (
                      <p className="text-[11px] font-semibold text-red-700">
                        Allergies: {rx.patient.allergies.join(", ")}
                      </p>
                    )}
                    <ul className="space-y-0.5 text-xs text-slate-700">
                      {rx.items.map((item, idx) => (
                        <li
                          key={`${rx.id}-${idx}`}
                          className="flex justify-between"
                        >
                          <span className="truncate">{item.medicineName}</span>
                          <span className="font-mono">{item.qtyUnits}u</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Checkout & GST Summary */}
          <Card data-tour="pos-checkout">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Checkout &amp; Rule 65 Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="pos-customer-name">
                  Patient / Customer Name
                </Label>
                <Input
                  id="pos-customer-name"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="pos-payment-mode">Payment Mode</Label>
                  <select
                    id="pos-payment-mode"
                    value={paymentMode}
                    onChange={(e) =>
                      setPaymentMode(
                        e.target.value as
                          | "CASH"
                          | "UPI"
                          | "CARD"
                          | "SPLIT"
                          | "CREDIT",
                      )
                    }
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                  >
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="CARD">Card</option>
                    <option value="SPLIT">Split</option>
                    <option value="CREDIT">Credit</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="pos-customer-gstin">
                    Customer GSTIN (B2B)
                  </Label>
                  <Input
                    id="pos-customer-gstin"
                    value={customerGstin}
                    onChange={(e) => setCustomerGstin(e.target.value)}
                    placeholder="Optional 15-char"
                    maxLength={15}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={isInterState}
                  onChange={(e) => setIsInterState(e.target.checked)}
                />
                <span>
                  Inter-State Supply (Bill IGST instead of CGST + SGST)
                </span>
              </label>

              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Taxable Value</span>
                  <span className="font-mono">
                    ₹{paiseToRupees(computedCart.totals.taxablePaise)}
                  </span>
                </div>
                {isInterState ? (
                  <div className="flex justify-between text-slate-600">
                    <span>IGST</span>
                    <span className="font-mono">
                      ₹{paiseToRupees(computedCart.totals.igstPaise)}
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between text-slate-600">
                      <span>CGST</span>
                      <span className="font-mono">
                        ₹{paiseToRupees(computedCart.totals.cgstPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>SGST</span>
                      <span className="font-mono">
                        ₹{paiseToRupees(computedCart.totals.sgstPaise)}
                      </span>
                    </div>
                  </>
                )}
                <div className="flex justify-between text-xs text-slate-500">
                  <span>Round Off</span>
                  <span className="font-mono">
                    ₹{paiseToRupees(computedCart.totals.roundOffPaise)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-300 pt-2 text-base font-bold text-slate-900">
                  <span>Grand Total</span>
                  <span className="font-mono">
                    ₹{paiseToRupees(computedCart.totals.grandTotalPaise)}
                  </span>
                </div>
              </div>

              {h1Requirements.length > 0 && (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                  Schedule H1 check active: modal will verify patient &amp;
                  prescriber details before checkout.
                </div>
              )}

              <Button
                type="button"
                className="w-full"
                size="lg"
                disabled={submitting || computedCart.items.length === 0}
                onClick={handleSaveAndPrint}
              >
                <Printer className="h-4 w-4" />
                <span>
                  {submitting ? "Finalizing..." : "Save & Print Invoice (F10)"}
                </span>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      <ScheduleH1Modal
        key={`${customerName}-${customerAge}-${doctorName}-${h1Requirements.length}-${h1ModalOpen}`}
        open={h1ModalOpen}
        h1Items={h1Requirements}
        initialPatient={{
          name: customerName === "Walk-In Customer" ? "" : customerName,
          age: customerAge,
          address: customerAddress,
        }}
        initialDoctor={{
          name: doctorName,
          qualification: doctorQualification,
          regNo: doctorRegNo,
        }}
        onCancel={() => setH1ModalOpen(false)}
        onConfirm={(entries) => void submitCheckout(entries)}
        submitting={submitting}
      />
    </main>
  );
}
