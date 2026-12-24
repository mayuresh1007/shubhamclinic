# Role-Based User Playbooks & Use-Case Gap Monitor

> **Maintained Document:** Use this alongside [USER_GUIDE.md](./USER_GUIDE.md) and [TECHNICAL_ARCHITECTURE.md](./TECHNICAL_ARCHITECTURE.md) to train staff by role and monitor which real-world use cases are **Implemented**, **Partial**, or **Not Built Yet** as development progresses.

---

## Status Legend (For Development Monitoring)

- **Implemented**: UI workflow, API validation (`Zod`), RBAC permission, tenant scoping, and domain rules/audit logging are live.
- **Partial**: Database schema and/or API endpoint exists, or UI handles the happy path while an edge workflow is still missing.
- **Not Built Yet**: Designed in Prisma schema / RBAC permissions or expected in clinic operations, but UI screen and/or API handler is not implemented yet.

---

## 1. Doctor (`DOCTOR`) — Consultation & Smart e-Rx Playbook

**Account:** `shubham@shivalay.in` / `shivalay@123` (`Dr. Shubham`, `BAMS`, Reg: `8855420665`) → lands on `/clinic`

### How to Use (Daily Flow — Single-Doctor Mode, No Receptionist Needed)
1. **Direct Start (`/clinic`):**
   - **Returning patient:** Search by 10-digit mobile / UHID / name and click **`Consult Now`** — opens `/clinic/erx/[consultationId]` directly (`IN_CONSULTATION`, default doctor `Dr. Shubham`, default fee `₹100.00` marked `Fee Pending`).
   - **New patient:** Click **`Register Patient`**, fill details + DPDP consent (+ optional Chief Complaint), and click **`Register & Start Consult`** (or **`Save Patient Only`** for family profiles).
   - **Today’s Visits:** Filter (`All`, `WAITING`, `IN CONSULTATION`, `COMPLETED`); the classic **Manual Token / Advance Receipt** form stays collapsed unless needed.
2. **Collect Fee & Edit Complaint (Inside e-Rx Builder):** Update **Chief Complaint**, **Fee (₹)**, and **Payment Mode** (`Cash`, `UPI`, `Cash + UPI Split`, `Pending / Credit`), click **`Save Fee / Collect`** (auto-saved on Draft/Send too), and click **`Print Receipt`** (`/clinic/receipts/[id]`).
3. **Safety Check:** Inspect **red Allergy badges** and **amber Chronic Condition badges** in the top patient banner before prescribing.
4. **Record Vitals & Diagnosis:** Enter BP, Pulse, Temp (°F), SpO₂ (%), Weight (kg). Pick one of the **4 Quick Templates** (_Acute Viral Fever / URTI_, _Acute Bacterial Pharyngitis_, _Acid Peptic Disease / Gastritis_, _Type 2 DM + Hypertension Follow-up_) or enter a custom diagnosis, clinical advice, and follow-up date.
5. **Add Medicines (`EN` / `MR` / `HI`):** Pick instruction language (`English`, `मराठी`, `हिन्दी`), search medicines by brand/salt/SKU, select dosage pattern (`1-0-0`, `0-0-1`, `1-0-1`, `1-1-1`, `1-1-1-1`, `SOS`), meal timing, days, integer `qtyUnits`, and optional custom notes.
6. **Print & Hand Off:** Click **Save Draft e-Rx**, print **A4 / A5** (`/clinic/erx/[consultationId]/print`), and click **Send to Pharmacy** (sets `pharmacyHandoffStatus = 'PENDING'` and marks visit `COMPLETED`).
7. **Compliance Check:** Open **H1 Audit** (`/clinic/h1-audit`) anytime to review Schedule H1 drugs dispensed under your registration number (**My Prescriptions Only** filter available).

### Doctor Use-Case Coverage & Gap Monitor

| ID | Use Case | Trigger & System Flow | Status | Dev Monitoring Notes / Gaps |
| :--- | :--- | :--- | :---: | :--- |
| `UC-DOC-01` | View & filter daily OPD token queue | Open `/clinic` → `GET /api/clinic/queue` (`consultations:write`) | **Implemented** | Scoped to current UTC date (`?date=YYYY-MM-DD` supported in API; UI currently shows today only). |
| `UC-DOC-02` | Transition consultation status | Click **Start Consult** / **Complete** → `PATCH /api/clinic/queue/[id]` | **Implemented** | Sending e-Rx to pharmacy also auto-completes consultation (`COMPLETED`). |
| `UC-DOC-03` | Inspect allergies & chronic conditions | Banner on `/clinic` patient cards & `/clinic/erx/[consultationId]` | **Implemented** | **Gap:** Visual alert banner only — selecting a conflicting medicine does not pop a drug-allergy block modal yet. |
| `UC-DOC-04` | Record vitals (BP, Pulse, Temp, SpO₂, Weight) | Save e-Rx → writes `vitalsJson` on `Consultation` & `Prescription` | **Implemented** | **Gap:** `heightCm` exists in TypeScript `VitalsState`, no Height/BMI input in the e-Rx UI yet. |
| `UC-DOC-05` | Use quick diagnosis templates or custom Rx | 4 templates in `src/lib/domain/erx-templates.ts` | **Implemented** | **Gap:** Doctor cannot create/edit/save custom doctor-specific templates in DB yet. |
| `UC-DOC-06` | Generate trilingual (`EN` / `MR` / `HI`) Rx lines | Search `/api/clinic/medicines` & `buildAllLanguageInstructions` | **Implemented** | **Gap:** Doctor cannot see real-time pharmacy stock (`availableUnits` / Out of Stock badge) while prescribing. |
| `UC-DOC-07` | Save Draft e-Rx & Print A4/A5 prescription | `POST /api/clinic/prescriptions`, `/clinic/erx/[id]/print` | **Implemented** | Includes clinic header, doctor qualification/reg no., vitals, allergies, and localized instructions. |
| `UC-DOC-08` | One-click Send to Pharmacy | Click **Send to Pharmacy** → `POST /api/clinic/prescriptions/[id]/send-to-pharmacy` | **Implemented** | Writes audit log `PRESCRIPTION_CREATED`, sets `PENDING`, updates queue `COMPLETED`. |
| `UC-DOC-09` | Audit Schedule H1 prescriptions dispensed | Open `/clinic/h1-audit` (`h1_register:read`) | **Implemented** | Read-only Clinic-isolated ledger with **All Clinic** / **My Prescriptions Only** toggle. |
| `UC-DOC-10` | Longitudinal patient visit & past e-Rx history | Open a patient's historical visits/Rx across previous months | **Not Built Yet** | `Patient._count.consultations` is returned in search, but there is no Patient History drawer/timeline page yet. |

---

## 2. Pharmacist (`PHARMACIST`) — Counter POS, FEFO & Rule 65 Playbook

**Account:** `pharmacist@aarogyacare.example` / `ChangeMe@2026!` → lands on `/pharmacy`

### How to Use (Daily Flow)
1. **Keyboard-First Counter:** Press **`F2`** to focus `#pos-search-input`, scan USB barcode or type brand/salt/SKU, use **`ArrowDown`/`ArrowUp`**, press **`Enter`** to add FEFO batch, and **`F10`** to Save & Print.
2. **Pull Clinic e-Rx (Synced):** Check **Pending Clinic e-Rx** on the right (auto-polls every `20 minutes`; click header/arrow anytime for manual spin refresh). Click **Pull to Cart** to auto-bind FEFO batches, patient details, allergies, and doctor credentials.
3. **Check Batch Rules & Loose Tablets:**
   - System auto-selects earliest valid expiry (`[FEFO]`) and hard-blocks `[EXPIRED BLOCKED]` (`expiryDate <= today`) and `[SAMPLE]` batches.
   - Enter exact base units (e.g., `3`, `4`, `7` tablets) or click `+<unitsPerStrip>`. Unit MRP is floored (`floor(stripMrp / unitsPerStrip)`).
4. **Apply GST & Checkout (`F10`):** Choose Payment Mode (`Cash`, `UPI`, `Card`, `Split`, `Credit`), optional **Customer GSTIN** (B2B), and **Inter-State Supply (`IGST`)**.
5. **Schedule H1 Modal (Automatic):** If any `H1` item is in cart, checkout pauses for **Patient Name, Age, Address**, **Doctor Name, Qualification, Reg. No.**, and optional **Rx Image URL** before atomic checkout.
6. **Print Rule 65 Invoice:** Switch between **80mm Thermal** and **A5 GST Tax Invoice** on `/pharmacy/invoices/[id]/print`.
7. **Check Low Stock:** Watch **Low Stock** / **Out of Stock** badges on POS search rows and the navbar **Stock Alerts** count (`/pharmacy/alerts`).

### Pharmacist Use-Case Coverage & Gap Monitor

| ID | Use Case | Trigger & System Flow | Status | Dev Monitoring Notes / Gaps |
| :--- | :--- | :--- | :---: | :--- |
| `UC-PHM-01` | Keyboard-first POS + USB barcode scanning | `F2` / `Enter` / `F10`, exact lookup via `/api/pharmacy/catalog?barcode=...` | **Implemented** | Supports barcode scanner keyboard-wedge (`Enter` suffix). |
| `UC-PHM-02` | Pull Clinic `PENDING` e-Rx (`20m` poll + manual refresh) | Click **Pull to Cart** on `/pharmacy` (`GET /api/pharmacy/pending-prescriptions`) | **Implemented** | **Gap:** If an item is missing and pharmacist sells a partial Rx, checkout sets `DISPENSED` (not `PARTIAL` with backorder queue). |
| `UC-PHM-03` | FEFO auto-batch selection + expired & sample hard blocks | `selectFefoBatch` / `resolveBatchForSale` (UI + `POST /api/pharmacy/invoices`) | **Implemented** | Tested by unit tests (`fefo-and-expiry.test.ts`); server rejects expired/sample/insufficient batches cleanly. |
| `UC-PHM-04` | Loose-tablet dispensing with integer unit MRP floor | `computeLooseUnitLine` (`BigInt` paise floor) + `isLoose` flag | **Implemented** | Prevents billing loose tablets above pro-rata strip MRP (`loose-tablet-gst.test.ts`). |
| `UC-PHM-05` | Line discounts, intra-state CGST+SGST, inter-state IGST, round-off | `buildPosInvoiceCalculation` + optional `customerGstin` & `isInterState` | **Implemented** | Purchase rates/margins never exposed (`catalog` omits cost fields). |
| `UC-PHM-06` | Schedule H1 checkout gate + append-only register | `ScheduleH1Modal` + `validateScheduleH1ForCheckout` → `/pharmacy/h1-register` | **Implemented** | Creates `ScheduleH1Record` + `H1_RECORD_CREATED` audit row atomically. |
| `UC-PHM-07` | Print Rule 65 `80mm Thermal` & `A5 GST Tax Invoice` | Auto-redirect to `/pharmacy/invoices/[id]/print` | **Implemented** | Shows GSTIN, DL `20`/`20B`/`21`/`21B`, HSN, Batch, Expiry, MRP, tax split. |
| `UC-PHM-08` | Multi-mode payment (`Cash`, `UPI`, `Card`, `Split`, `Credit`) | Payment selector in `/pharmacy` cart footer | **Partial** | **Gap:** `SPLIT` on POS saves `paymentMode = 'SPLIT'` without separate `cashAmount` / `upiAmount` columns on `SalesInvoice` (unlike OPD `Consultation`). |
| `UC-PHM-09` | Schedule X / Narcotic register enforcement | Drugs marked `ScheduleType.X` | **Partial** | **Gap:** `ScheduleType.X` exists in schema and seed/search, but dedicated double-lock / 2-year physical Rx retention register UI is not separated from H1 yet. |
| `UC-PHM-10` | Sales Return / Customer Credit Note | Return full or partial strip/loose units against original invoice | **Not Built Yet** | `InvoiceType.RETURN`, `originalInvoiceId`, `AuditAction.INVOICE_RETURNED`, and `pos:return` RBAC permission exist in schema/RBAC, but UI & API route do not exist yet. |
| `UC-PHM-11` | Hold / Park Bill & File Upload for H1 Rx Scan | Hold busy customer cart / upload camera photo of outside Rx | **Not Built Yet** | Single active cart only; H1 modal accepts `prescriptionImageUrl` text URL rather than file upload. |

---

## 3. Inventory Manager (`INVENTORY_MANAGER`) — GRN, Schemes & Alerts Playbook

**Account:** `inventory@aarogyacare.example` / `ChangeMe@2026!` → lands on `/pharmacy/grn`

### How to Use (Daily Flow)
1. **Monitor Shortages & Expiries (`/pharmacy/alerts` or GRN Panel):**
   - Check the live **Stock Alerts** navbar badge (red = Out of Stock / Expired; amber = Low Stock / Near Expiry).
   - Switch expiry window (`30`, `60`, `90`, `180` days) and click **Restock in GRN** (`/pharmacy/grn?restock=...`) to pre-stage suggested strips automatically.
2. **Manage Distributors (`/pharmacy/grn`):**
   - Select an active distributor (auto-sets `CGST+SGST` vs `IGST` using 2-digit GST State Code).
   - Click **`+ Add Distributor`** to add new agencies or **`Edit`** beside the selected supplier to update details / **Deactivate** (toggle **Show inactive** to restore).
3. **Enter Purchase GRN (`/pharmacy/grn`):**
   - Enter **Supplier Invoice No.**, **Invoice Date**, and **Payment Status** (`Pending (Credit)` / `Paid`).
   - Search and add medicines, then fill **Batch No.**, future **Expiry Date**, **Paid Units**, **Free Units (10+1 scheme)**, **Invoice Cost (₹)**, **MRP/Strip**, **GST %**, and **Rack Location**.
   - Check **Doctor Sample Batch** if it is a free sample (`₹0.00` cost, excluded from retail POS and ITC).
4. **Post GRN:** Click **Post GRN & Update Batch Stock** (`GRN/YY-YY/xxxxx`) — increments integer batch units and clears low-stock badges.
5. **Privacy Boundary:** Wholesale **Invoice Cost**, **Landed Unit Cost**, and **Grand Total** in **Recent Purchase GRNs** are hidden (`OWNER` only sees them).

### Inventory Manager Use-Case Coverage & Gap Monitor

| ID | Use Case | Trigger & System Flow | Status | Dev Monitoring Notes / Gaps |
| :--- | :--- | :--- | :---: | :--- |
| `UC-INV-01` | Select distributor with auto Intra/Inter-state GST detection | `distributor.stateCode !== tenant.stateCode` on `/pharmacy/grn` | **Implemented** | Prevents manual state-tax mistakes. |
| `UC-INV-02` | Add, Edit, Deactivate/Reactivate Distributor | **`+ Add Distributor`** / **`Edit`** modals (`POST /api/pharmacy/distributors`, `PATCH .../[id]`) | **Implemented** | Logs `DISTRIBUTOR_CREATED` and `DISTRIBUTOR_UPDATED` in `audit_logs`. |
| `UC-INV-03` | Post Purchase GRN with `10+1` free scheme & rack location | `POST /api/pharmacy/grn` + `buildGrnInvoiceCalculation` | **Implemented** | Computes `landedUnitCost = totalCost / (paid + free)` and upserts `InventoryBatch`. |
| `UC-INV-04` | Track Doctor Samples separately (`isSample = true`) | Checkbox locks cost to `₹0.00`, excluded from POS & sellable alerts | **Implemented** | Preserves clean GSTR-2B ITC separation. |
| `UC-INV-05` | Mask wholesale purchase rates & margins from non-Owners | `GET /api/pharmacy/grn` filters cost fields unless `purchase_rates:read` | **Implemented** | Verified in `pharmacy-rbac.test.ts`. |
| `UC-INV-06` | Live Low-Stock & Expiry Alerts + 1-click Restock | `/pharmacy/alerts`, `/api/pharmacy/alerts`, live navbar badge, GRN Restock | **Implemented** | Excludes expired & sample batches from sellable counts so shortages cannot hide. |
| `UC-INV-07` | Add / Edit Medicine Master (SKU, Barcode, HSN, Reorder Level) | Create new drug/SKU or adjust `reorderLevelUnits` from UI | **Not Built Yet** | Currently seeded via `prisma/seed-data/medicines.ts` only; no `/pharmacy/medicines` CRUD UI/API yet. |
| `UC-INV-08` | Manual Stock Adjustment / Damaged / Expired Quarantine Write-off | Mark broken strips, write off expired batch to `0`, audit reason | **Not Built Yet** | RBAC permission `inventory:adjust` & `AuditAction.STOCK_ADJUSTED` exist, no UI/API yet. |
| `UC-INV-09` | Purchase Return / Expiry Return Debit Note to Distributor | Return expired/unsold stock to distributor & settle credit | **Not Built Yet** | No purchase-return schema table or UI yet. |

---

## 4. Front Desk / Staff (`RECEPTIONIST`, `ACCOUNTANT`) & Owner (`OWNER`) Playbooks

### A. Receptionist (`RECEPTIONIST` — Front Desk Staff)
**Account:** `reception@aarogyacare.example` / `ChangeMe@2026!` → lands on `/clinic`

#### How to Use
1. **Family Lookup (`/clinic`):** Search by **10-digit mobile**, **UHID**, or **name**. Multiple family members under the same phone number (`Self`, `Spouse`, `Child`) appear together.
2. **Register New Patient:** Click **Register Patient**, enter Name, Age, Gender, 10-digit Phone, Address, Relation, Allergies, Chronic Conditions, and keep **DPDP Consent** checked (`POST /api/patients`).
3. **Issue Token & Collect Consultation Fee:** Select **Consulting Doctor** (defaults to **Dr. Shubham**), **Visit Type** (`Walk-in` / `Appointment`), **Chief Complaint**, **Consultation Fee** (defaults to **`₹100.00`**, GST-exempt Entry 74), and **Payment Mode** (`Cash`, `UPI`, `Cash + UPI Split` e.g. `50.00 + 50.00`, or `Pending / Credit`). Click **Issue OPD Token & Receipt**.
4. **Print Receipt & Update Queue:** Click **Receipt** (`/clinic/receipts/[id]`) for A4/A5 `SAC 999312 · GST Exempt (Entry 74)` printout, and **Start Consult** when sending patient into doctor's room.
5. **Boundaries:** Blocked (`403`) from e-Rx Builder, Pharmacy POS, Purchase GRN, Stock Alerts, and H1 Register.

### B. Accountant (`ACCOUNTANT` — Accounts & Statutory Audit Staff)
**Account:** `accountant@aarogyacare.example` / `ChangeMe@2026!` → lands on `/pharmacy/h1-register`

#### How to Use
1. **Audit Schedule H1 Register (`/pharmacy/h1-register`):** Verify chronological entries (Patient Name/Age/Address, Doctor Qualification/Reg No., Medicine, Batch, Units, Staff actor) and click invoice numbers (`INV/26-27/xxxxx`) to inspect Rule 65 copies.
2. **Monitor Stock Risk (`/pharmacy/alerts`):** Check expired quarantine / dead-stock value exposure (`Stock Alerts` tab).
3. **Check GST & GRN Data (API):** Authorized for `GET /api/pharmacy/invoices` and `GET /api/pharmacy/grn` (invoice/GRN tax breakdowns with wholesale margins omitted unless `OWNER`), plus `GET /api/pharmacy/alerts`.

### C. Clinic & Pharmacy Owner (`OWNER`)
**Account:** `mayuresh@shivalay.in` / `shivalay@123` (`Mayuresh`, default on `/login`) → lands on `/clinic`

#### How to Use
1. **Full Operational Coverage:** Holds all `14` RBAC permissions across **Clinic OPD**, **e-Rx Builder**, **Pharmacy POS**, **Purchase GRN**, **Stock Alerts**, and **H1 Register** — can cover any counter if staff are unavailable.
2. **Exclusive Wholesale Margins (`purchase_rates:read`):** Open `/pharmacy/grn` → **Recent Purchase GRNs** to inspect supplier **Invoice Cost**, **10+1 Landed Unit Cost**, **Taxable Value**, **CGST/SGST/IGST**, and **GRN Grand Total**.

### Staff & Owner Use-Case Coverage & Gap Monitor

| ID | Role | Use Case | Status | Dev Monitoring Notes / Gaps |
| :--- | :--- | :--- | :---: | :--- |
| `UC-STF-01` | Receptionist | Mobile family search & multi-member grouping | **Implemented** | Scoped to tenant; shows DPDP date, allergies, chronic conditions. |
| `UC-STF-02` | Receptionist | Patient registration + DPDP consent timestamp + masked phone audit | **Implemented** | Logs `PATIENT_CREATED` with `maskPhone()`. |
| `UC-STF-03` | Receptionist | OPD token + Entry 74 receipt billing (`₹100.00` default, `Dr. Shubham` default, `SPLIT` support) & A4/A5 print | **Implemented** | Strictly separates 0% GST consultation receipt from taxable pharmacy sales. |
| `UC-STF-04` | Doctor / Staff | Settle `CREDIT` / pending OPD payment later or switch payment mode | **Implemented** | Handled inside `/clinic/erx/[consultationId]` (`Save Fee / Collect` via `PATCH /api/clinic/queue/[id]`); `/clinic` shows **`Fee Pending`** badge on unpaid visits. |
| `UC-STF-05` | Receptionist | Cancel OPD Token / Mark No-Show (`CANCELLED`) | **Partial** | `QueueStatus.CANCELLED` supported in schema/API, **Gap:** Queue card UI has `Start Consult` & `Mark Completed`, no `Cancel` button yet. |
| `UC-STF-06` | Accountant | Inspect Schedule H1 Register & linked Rule 65 invoices | **Implemented** | Append-only ledger (`/pharmacy/h1-register` + `/pharmacy/invoices/[id]/print`). |
| `UC-STF-07` | Accountant | Download GSTR-1 / GSTR-2B / HSN Summary (CSV/JSON) & View `audit_logs` UI | **Not Built Yet** | `reports:gst` and `audit_logs:read` RBAC permissions exist; no `/reports` or `/audit-logs` UI pages yet. |
| `UC-STF-08` | Owner | Exclusive purchase rate / landed cost / GRN GST visibility | **Implemented** | Enforced via `purchase_rates:read` check in `/api/pharmacy/grn`. |
| `UC-STF-09` | Owner | Staff User Management UI (Add/Edit Staff, Role, Reset Password, Session Revoke) | **Not Built Yet** | `users:manage` permission and `tokenVersion` revocation exist; currently managed via `prisma/seed.ts` / DB. |
| `UC-STF-10` | Owner | Clinic & Store Profile Settings UI (GSTIN, DL Numbers, Prefixes, Default Fee/Doctor) | **Not Built Yet** | `tenant:manage` permission exists; currently configured via `prisma/seed-data/medicines.ts` & code defaults. |
| `UC-STF-11` | All Roles | First-visit Interactive Step-by-Step Guided Tour | **Implemented** | `src/components/onboarding/guided-tour.tsx` across all 6 main workspaces. |

---

## 5. Priority Development Backlog (From Missed / Partial Use Cases)

Track this list before full commercial rollout so zero operational gaps remain:

1. **P1 — Clinic & Store Admin Settings + Master CRUD (`tenant:manage`, `users:manage`, Medicine Master):**
   - `/admin/settings`: Edit Clinic Name, GSTIN, Drug License Numbers (`20`/`20B`/`21`/`21B`), default OPD consultation fee, and default doctor without code edits.
   - `/admin/staff`: Add/deactivate staff, set passwords, change roles, revoke active sessions (`tokenVersion++`).
   - `/pharmacy/medicines`: Add/edit SKUs, barcodes, HSN, GST %, schedule type, and `reorderLevelUnits` directly from the browser.
2. **P1 — Sales Return / Credit Note & Stock Adjustment (`pos:return`, `inventory:adjust`):**
   - POS Return flow against `SalesInvoice` (`InvoiceType.RETURN`, returning stock to exact original batch with `INVOICE_RETURNED` audit log).
   - Stock Adjustment / Expired Batch Write-off UI (`/pharmacy/alerts` → Quarantine / Adjust stock with `STOCK_ADJUSTED` audit log).
3. **P2 — Accountant Reports & Audit Trail UI (`reports:gst`, `audit_logs:read`):**
   - `/pharmacy/reports`: Date-range **GSTR-1** (outward sales by HSN/rate), **GSTR-2B** (GRN ITC excluding `isSample`), **OPD Collection Summary** (Cash vs UPI), and **Audit Logs** viewer.
4. **P2 — Clinic & Counter Quality-of-Life Enhancements:**
   - Patient longitudinal visit/e-Rx history drawer on `/clinic` + stock availability indicator inside Doctor's e-Rx medicine search (`/api/clinic/medicines`).
   - Receptionist **Cancel Token** & **Collect Pending Credit Payment** actions on `/clinic` queue cards.
   - Pharmacist **Hold/Park Bill**, **Cash+UPI Split breakdown** on `SalesInvoice`, and **Partial Rx Dispense** (`PARTIAL` status tracking).
