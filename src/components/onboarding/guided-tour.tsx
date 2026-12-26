"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, HelpCircle, Sparkles, X } from "lucide-react";
import type { UserRole } from "@prisma/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LEGACY_TOUR_STORAGE_PREFIX } from "@/lib/domain/store-brand";

export interface TourStep {
  id: string;
  target: string;
  title: string;
  description: string;
  tryHint?: string;
}

function getSectionKey(pathname: string): string {
  if (pathname.startsWith("/clinic/h1-audit")) return "clinic-h1";
  if (pathname.startsWith("/clinic/erx/")) return "clinic-erx";
  if (pathname.startsWith("/clinic")) return "clinic-opd";
  if (pathname.startsWith("/pharmacy/grn")) return "pharmacy-grn";
  if (pathname.startsWith("/pharmacy/alerts")) return "pharmacy-alerts";
  if (pathname.startsWith("/pharmacy/h1-register")) return "pharmacy-h1";
  if (pathname.startsWith("/pharmacy") && !pathname.includes("/print")) return "pharmacy-pos";
  return "other";
}

function getTourSteps(section: string, role: UserRole): TourStep[] {
  if (section === "clinic-opd") {
    const base: TourStep[] = [
      {
        id: "opd-search",
        target: "opd-search",
        title: "Step 1: Search Patient or Family by Mobile",
        description:
          "Enter a 10-digit mobile number, UHID, or patient name. All family members sharing one mobile number load together with Allergy & Chronic condition badges.",
        tryHint: "Try typing 9820111222 to see Aarav Mehta & Kavya Mehta's linked family profile.",
      },
      {
        id: "opd-register",
        target: "opd-register",
        title: "Step 2: Quick Register & Start Consult (DPDP Consent)",
        description:
          role === "DOCTOR" || role === "OWNER"
            ? "Click 'Register Patient', fill patient details with DPDP consent, and click 'Register & Start Consult' to jump straight into the e-Rx Builder — or click 'Consult Now' on any returning patient card."
            : "Click 'Register Patient' to add a new patient or family member, capture allergies/chronic conditions, and record mandatory DPDP consent timestamp.",
        tryHint: "Mobile numbers are masked automatically in compliance audit logs.",
      },
      {
        id: "opd-token-form",
        target: "opd-token-form",
        title:
          role === "DOCTOR" || role === "OWNER"
            ? "Step 3: Optional Manual Token / Advance Receipt"
            : "Step 3: Issue OPD Token & Entry 74 Receipt",
        description:
          role === "DOCTOR" || role === "OWNER"
            ? "In single-doctor mode this card stays collapsed — fees (default ₹100.00) and Entry 74 receipts are handled right inside the e-Rx Builder. Expand only if issuing an advance token."
            : "Select a patient on the left, pick Consulting Doctor, Visit Type, Chief Complaint, and collect the GST-exempt (Entry 74) consultation fee via Cash, UPI, or Split.",
        tryHint: "For Cash + UPI Split, Cash + UPI must equal the exact consultation fee.",
      },
      {
        id: "opd-queue",
        target: "opd-queue",
        title:
          role === "DOCTOR" || role === "OWNER"
            ? "Step 4: Call Patient & Open Smart e-Rx"
            : "Step 4: Track Live Queue & Print OPD Receipt",
        description:
          role === "DOCTOR" || role === "OWNER"
            ? "Filter tokens by status, click 'Start Consult', print the Entry 74 receipt, or click 'e-Rx Builder' to write a multilingual prescription and send it to the Pharmacy."
            : "Filter Waiting / In Consultation / Completed tokens, update queue status as patients visit the doctor, and click 'Receipt' to print in A4 or A5.",
        tryHint:
          role === "DOCTOR" || role === "OWNER"
            ? "Click 'e-Rx Builder' on any token to continue the Doctor tour."
            : "Click 'Receipt' on any token to preview the GST-exempt Entry 74 receipt.",
      },
    ];
    return base;
  }

  if (section === "clinic-erx") {
    return [
      {
        id: "erx-allergies",
        target: "erx-allergies",
        title: "Step 1: Verify Patient Allergy & Chronic Alerts",
        description:
          "Red Allergy badges and amber Chronic Condition tags stay pinned at the top so drug allergies are checked before prescribing.",
        tryHint: "Review patient age, UHID, and allergies before selecting medicines.",
      },
      {
        id: "erx-templates",
        target: "erx-templates",
        title: "Step 2: Record Vitals & Apply One-Click Templates",
        description:
          "Enter BP, Pulse, Temp, SpO₂, and Weight above, then click any clinical template (like Acute Viral Fever / URTI) to auto-fill Diagnosis, Advice, and medicines.",
        tryHint: "Try clicking 'Acute Viral Fever / URTI' to populate a sample prescription.",
      },
      {
        id: "erx-medicines",
        target: "erx-medicines",
        title: "Step 3: Customize Dosage in English, Marathi, or Hindi",
        description:
          "Search the medicine catalog, pick Pattern (e.g. 1-0-1), Meal Timing, Days, and Base Units. Patient instructions auto-translate into EN, मराठी, and हिन्दी.",
        tryHint: "Switch between English / मराठी / हिन्दी buttons to preview localized patient guidance.",
      },
      {
        id: "erx-actions",
        target: "erx-actions",
        title: "Step 4: Save, Print A4/A5, or Send to Pharmacy",
        description:
          "Click 'Send to Pharmacy' to save the e-Rx, mark the OPD token Completed, and push pharmacyHandoffStatus = 'PENDING' live to the Pharmacy POS counter.",
        tryHint: "Pharmacists can then pull this exact e-Rx with one click on /pharmacy.",
      },
    ];
  }

  if (section === "pharmacy-pos") {
    return [
      {
        id: "pos-pending-rx",
        target: "pos-pending-rx",
        title: "Step 1: Pull Live Clinic OPD Prescriptions",
        description:
          "Any e-Rx sent by a Doctor appears here with status PENDING. Click 'Pull to Cart' to load prescribed quantities with FEFO batches and patient/doctor details pre-filled.",
        tryHint: "Patient allergies also appear right inside the pending Rx card.",
      },
      {
        id: "pos-search",
        target: "pos-search",
        title: "Step 2: Keyboard-First Search & Barcode Scan (F2)",
        description:
          "Press F2 anytime to jump here. Scan a USB barcode or type brand/generic salt/SKU, then press ArrowUp/ArrowDown + Enter to add the item automatically using FEFO.",
        tryHint: "Try barcode 8901117000011 (Dolo 650) or 8901117000448 (Alprax 0.5 H1).",
      },
      {
        id: "pos-cart",
        target: "pos-cart",
        title: "Step 3: FEFO Batch Guard & Loose-Tablet Billing",
        description:
          "The earliest valid batch ([FEFO]) is selected automatically while expired batches ([EXPIRED BLOCKED]) are blocked. Enter exact integer base units (e.g., 3 or 4 loose tablets).",
        tryHint: "Loose tablet prices are strictly floored to stripMrp / unitsPerStrip.",
      },
      {
        id: "pos-checkout",
        target: "pos-checkout",
        title: "Step 4: Save & Print (F10) + Schedule H1 Modal",
        description:
          "Choose Payment Mode (Cash/UPI/Card/Split) and press F10. If your cart includes an H1 medicine, a mandatory Schedule H1 modal appears before opening the 80mm/A5 Rule 65 print bill.",
        tryHint: "Try adding Alprax 0.5 and pressing F10 to see the statutory H1 gate.",
      },
    ];
  }

  if (section === "pharmacy-grn") {
    return [
      {
        id: "grn-catalog",
        target: "grn-catalog",
        title: "Step 1: Pick Medicines for Stock Intake",
        description:
          "Search medicines by brand, generic salt, or SKU on the left and click 'Add' to stage received batches.",
        tryHint: "Each added line defaults to a 10+1 free scheme (10 paid strips + 1 free strip).",
      },
      {
        id: "grn-header",
        target: "grn-header",
        title: "Step 2: Choose Distributor & Invoice Details",
        description:
          "Pick the distributor and enter Supplier Invoice No. Inter-state IGST toggles automatically when the distributor state differs from the clinic's state.",
        tryHint: "Compare MedLine Pharma (State 27) vs Gujarat Healthcare (State 24).",
      },
      {
        id: "grn-lines",
        target: "grn-lines",
        title: "Step 3: Verify 10+1 Landed Cost, Samples & Post GRN",
        description:
          "Enter Batch No., future Expiry Date, Paid Units, Free Units, Cost, and MRP. Check 'Doctor Sample' to exclude physician samples from GSTR-2B ITC, then click 'Post GRN'.",
        tryHint:
          role === "OWNER"
            ? "As Owner, you also see full GRN costs and landed unit rates below."
            : "Wholesale purchase costs remain hidden from non-Owner roles in Recent GRNs.",
      },
    ];
  }

  if (section === "pharmacy-alerts") {
    return [
      {
        id: "alerts-low-stock",
        target: "alerts-low-stock",
        title: "Step 1: Monitor Low & Out-of-Stock Medicines",
        description:
          "Sellable stock excludes expired batches and doctor samples so dead stock never hides a shortage. Use 'Restock in GRN' to pre-stage suggested strips immediately.",
        tryHint: "Adjust Expiry Window above to inspect batches expiring within 30–180 days.",
      },
      {
        id: "alerts-expiry",
        target: "alerts-expiry",
        title: "Step 2: Pull Expired Quarantine & Near-Expiry Batches",
        description:
          "Review expired stock still sitting on shelves and near-expiry batches with exact rack locations.",
        tryHint: "Expired batches are hard-blocked at POS checkout automatically.",
      },
    ];
  }

  if (section === "clinic-h1") {
    return [
      {
        id: "clinic-h1-table",
        target: "clinic-h1-table",
        title: "Step 1: Audit Schedule H1 Dispensations",
        description:
          "Read-only ledger showing every Schedule H1 medicine dispensed under your clinic tenant, including patient snapshots, prescriber registration number, batch, and units dispensed.",
        tryHint: "Use 'My Prescriptions Only' to filter strictly to your medical council registration number.",
      },
    ];
  }

  if (section === "pharmacy-h1") {
    return [
      {
        id: "h1-table",
        target: "h1-table",
        title: "Step 1: Inspect Statutory Schedule H1 Register",
        description:
          "Every Schedule H1 dispensation is permanently logged here with immutable snapshots of patient details, doctor qualification & council reg. no., batch, and units dispensed.",
        tryHint: "Click any Invoice Number (INV/...) to audit its Rule 65 80mm/A5 tax invoice.",
      },
    ];
  }

  return [];
}

export function GuidedTour({
  pathname,
  role,
}: {
  pathname: string;
  role: UserRole;
}) {
  const section = getSectionKey(pathname);
  const steps = useMemo(() => getTourSteps(section, role), [section, role]);
  const storageKey = `${LEGACY_TOUR_STORAGE_PREFIX}:${role}:${section}`;

  const [isOpen, setIsOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [highlightRect, setHighlightRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);

  // Auto-open once for a first-time user on each workspace section
  useEffect(() => {
    setStepIndex(0);
    if (steps.length === 0) {
      setIsOpen(false);
      return;
    }
    try {
      const seen = window.localStorage.getItem(storageKey);
      if (!seen) {
        const timer = setTimeout(() => setIsOpen(true), 350);
        return () => clearTimeout(timer);
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
    setIsOpen(false);
  }, [storageKey, steps.length]);

  const currentStep = steps[stepIndex] ?? null;

  const updateHighlight = useCallback(() => {
    if (!isOpen || !currentStep) {
      setHighlightRect(null);
      return;
    }
    const el = document.querySelector(`[data-tour="${currentStep.target}"]`);
    if (!el) {
      setHighlightRect(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    setHighlightRect({
      top: rect.top - 4,
      left: rect.left - 4,
      width: rect.width + 8,
      height: rect.height + 8,
    });
  }, [isOpen, currentStep]);

  useEffect(() => {
    if (!isOpen || !currentStep) {
      setHighlightRect(null);
      return;
    }

    const el = document.querySelector(`[data-tour="${currentStep.target}"]`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    const rafTimer = setTimeout(updateHighlight, 220);
    window.addEventListener("scroll", updateHighlight, true);
    window.addEventListener("resize", updateHighlight);
    return () => {
      clearTimeout(rafTimer);
      window.removeEventListener("scroll", updateHighlight, true);
      window.removeEventListener("resize", updateHighlight);
    };
  }, [isOpen, currentStep, updateHighlight]);

  const dismissTour = useCallback(() => {
    setIsOpen(false);
    setHighlightRect(null);
    try {
      window.localStorage.setItem(storageKey, "done");
    } catch {
      // Ignore storage errors
    }
  }, [storageKey]);

  const handleOpenTour = () => {
    setStepIndex(0);
    setIsOpen(true);
  };

  if (steps.length === 0) {
    return null;
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleOpenTour}
        title="Launch step-by-step interactive walkthrough for this screen"
      >
        <HelpCircle className="h-3.5 w-3.5 text-teal-700" />
        <span>Guided Tour</span>
      </Button>

      {isOpen && currentStep && (
        <>
          {/* Non-blocking spotlight ring around the active UI section */}
          {highlightRect && (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed z-40 rounded-xl border-2 border-teal-600 ring-4 ring-teal-400/35 transition-all duration-200"
              style={{
                top: `${Math.max(4, highlightRect.top)}px`,
                left: `${Math.max(4, highlightRect.left)}px`,
                width: `${highlightRect.width}px`,
                height: `${highlightRect.height}px`,
              }}
            />
          )}

          {/* Floating Step-by-Step Tour Card */}
          <aside
            role="dialog"
            aria-label="Interactive Guided Tour"
            className="print:hidden fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-md rounded-xl border border-teal-200 bg-white p-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="gap-1">
                  <Sparkles className="h-3 w-3" />
                  <span>
                    Step {stepIndex + 1} of {steps.length}
                  </span>
                </Badge>
                <Badge variant="outline" className="text-[10px]">
                  {role}
                </Badge>
              </div>
              <button
                type="button"
                onClick={dismissTour}
                aria-label="Close Guided Tour"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Step Progress Bar */}
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-teal-700 transition-all duration-200"
                style={{ width: `${((stepIndex + 1) / steps.length) * 100}%` }}
              />
            </div>

            <h3 className="mt-3 text-sm font-bold text-slate-900">{currentStep.title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {currentStep.description}
            </p>

            {currentStep.tryHint && (
              <div className="mt-2.5 rounded-md border border-teal-100 bg-teal-50/70 px-3 py-2 text-xs text-teal-900">
                <strong className="font-semibold">Demo tip: </strong>
                {currentStep.tryHint}
              </div>
            )}

            <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={dismissTour}
                className="text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                Skip tour
              </button>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={stepIndex === 0}
                  onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </Button>

                {stepIndex < steps.length - 1 ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
                  >
                    <span>Next</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                ) : (
                  <Button type="button" size="sm" onClick={dismissTour}>
                    <span>Finish Tour</span>
                  </Button>
                )}
              </div>
            </div>
          </aside>
        </>
      )}
    </>
  );
}
