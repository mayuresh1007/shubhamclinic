# Clinic & Medical Store Management Software — Role-Based User Manual

> **Maintained Document:** Keep this guide updated whenever user-facing screens, RBAC roles, logins, keyboard shortcuts, print formats, or workflows change (see [AGENTS.md](../AGENTS.md)).
> For concise **role playbooks & the use-case coverage/gap tracker** (`Implemented` vs `Partial` vs `Not Built Yet`), see [ROLE_USE_CASES.md](./ROLE_USE_CASES.md).

---

## 1. Getting Started & Staff Sign-In

### Starting the App & Interactive Guided Tour

- **Development mode:** `npm run dev` (includes one-click demo quick-fill buttons on `/login`)
- **Production mode:** `npm run build` followed by `npm run start`
- **Seed demo store & users:** `npm run db:seed`
- **In-App Guided Tour (Step-by-Step Onboarding):** On your first visit to any screen (`/clinic`, `/clinic/erx/[id]`, `/clinic/h1-audit`, `/pharmacy`, `/pharmacy/grn`, `/pharmacy/alerts`, or `/pharmacy/h1-register`), an interactive **Step 1 → Next → Finish Tour** spotlight guide launches automatically tailored to your role. You can relaunch it anytime from the **Guided Tour** button in the top navigation bar.
- **Separated Clinic & Medical Store Portals (Hardened Modular Monolith):** Clinic and Medical Store now have dedicated navigation shells (`ClinicNav` and `PharmacyNav`), separate portals on `/` and `/login`, and optional subdomain isolation via `CLINIC_HOSTS` / `PHARMACY_HOSTS`. In default single-host mode, only **`OWNER`** sees a subtle workspace switcher button on the far right (`Medical Store →` / `Clinic OPD →`).

### Staff Accounts (`prisma/seed.ts`)

Open `/login` and sign in using the accounts below (note: `mayuresh@shivalay.in` and `shubham@shivalay.in` use password **`shivalay@123`**; other demo accounts use `ChangeMe@2026!`):

| Role                                | Name                              | Email                            | Default Home            | Top Nav Tabs Visible                                        |
| :---------------------------------- | :-------------------------------- | :------------------------------- | :---------------------- | :---------------------------------------------------------- |
| **`OWNER`** *(default on `/login`)* | Mayuresh | `mayuresh@shivalay.in` | `/clinic` | Clinic: `Clinic OPD`, `H1 Audit`, `Setup` (+ `Medical Store →`); Pharmacy: `Pharmacy POS`, `GRN`, `Opening`, `Audit`, `Medicines`, `Alerts`, `H1`, `Staff`, `Logs`, `Setup` (+ `Clinic OPD →`) |
| **`DOCTOR`**                        | Dr. Shubham (`BAMS`, `8855420665`) | `shubham@shivalay.in`            | `/clinic`               | `Clinic OPD`, `H1 Audit` (`/clinic/h1-audit`)                               |
| **`RECEPTIONIST`**                  | Sneha Joshi                       | `reception@aarogyacare.example`  | `/clinic`               | `Clinic OPD`                                                                |
| **`PHARMACIST`**                    | Vikram Patil                      | `pharmacist@aarogyacare.example` | `/pharmacy`             | `Pharmacy POS`, `Stock Alerts`, `H1 Register`                               |
| **`INVENTORY_MANAGER`**             | Mahesh Shinde                     | `inventory@aarogyacare.example`  | `/pharmacy/grn`         | `GRN`, `Opening`, `Audit`, `Medicines`, `Alerts`, `H1`                      |
| **`ACCOUNTANT`**                    | Priya Nair                        | `accountant@aarogyacare.example` | `/pharmacy/h1-register` | `Alerts`, `H1`, `Logs`                                                      |

---

## 2. End-to-End Clinic-to-Pharmacy Handoff Overview

```text
[RECEPTIONIST]                 [DOCTOR]                         [PHARMACIST]
Search / Register Patient  ->  Open Token & e-Rx Builder    ->  Click "Pull to Cart" on PENDING e-Rx
Issue Token + Entry 74         Enter Vitals & Diagnosis         Verify FEFO Batches & Loose Units
Collect Cash / UPI / Split     Click "Send to Pharmacy"         Press F10 -> Complete H1 Modal (if H1)
Print OPD Receipt (A4/A5)      Print A4/A5 e-Rx                 Print Rule 65 Bill (80mm / A5)
```

Meanwhile, **`INVENTORY_MANAGER`** / **`OWNER`** receives distributor stock at `/pharmacy/grn`, and **`ACCOUNTANT`** / **`OWNER`** audits statutory logs and tax/H1 records.

---

## 3. Role-by-Role Detailed Manuals

---

### Role 1: `DOCTOR` — Clinical Consultation & Smart e-Rx Manual

**Sign in as:** `shubham@shivalay.in` (password: `shivalay@123`) → redirects to `/clinic`.

#### What a Doctor Can & Cannot Do

- **Allowed:** Search patients/families, register patients with DPDP consent, issue/manage OPD tokens (`WAITING` → `IN_CONSULTATION` → `COMPLETED`), open **Smart e-Rx Builder** (`/clinic/erx/[consultationId]`), print A4/A5 prescriptions, push prescriptions to Pharmacy (`pharmacyHandoffStatus = 'PENDING'`), and view the read-only **H1 Audit** (`/clinic/h1-audit`, with **All Clinic** / **My Prescriptions Only** filter).
- **Restricted (`403`):** Cannot operate the Pharmacy POS billing counter (`/pharmacy`), cannot post Purchase GRNs (`/pharmacy/grn`), and cannot view distributor purchase rates or store profit margins.

#### Doctor Daily Workflow (Step by Step)

1. **One-Doctor Direct Start (`/clinic` — No Receptionist Required):**
   - **Returning patient:** Search by 10-digit mobile, UHID, or name and click **`Consult Now`** on the patient card — starts the visit directly in `IN_CONSULTATION` (default doctor `Dr. Shubham`, default fee `₹100.00` marked `Fee Pending` until collected) and opens `/clinic/erx/[consultationId]`.
   - **New patient:** Click **`Register Patient`**, fill patient details + optional chief complaint + **DPDP Consent**, and click **`Register & Start Consult`** (or **`Save Patient Only`** to add a family member without opening a visit).
   - The classic **Manual Token / Advance Receipt** card stays collapsed by default for `DOCTOR` / `OWNER` (click **`Show Form`** if ever issuing an advance token).

2. **Collect Fee, View Unpaid Dues & Review Today’s Visits:**
   - Inside **Smart e-Rx Builder**, use the **Consultation Fee & Entry 74 Receipt** card to edit **Chief Complaint**, **Fee (₹)**, and **Payment Mode** (`Cash`, `UPI`, `Cash + UPI Split`, or `Pending / Credit`), click **`Save Fee / Collect`** (also auto-saved when clicking **`Save Draft e-Rx`** / **`Send to Pharmacy`**), and click **`Print Receipt`** (`/clinic/receipts/[id]`).
   - On `/clinic`, **Today’s Visits** shows status filter pills (`All`, `WAITING`, `IN CONSULTATION`, `COMPLETED`), an amber **`Fee Pending`** badge on unpaid visits, and an **`Unpaid Patients`** button with a live cross-date count badge. Click **`Unpaid Patients`** to view **all pending/partial dues across every date**, filter by name/mobile/UHID/receipt, collect via 1-click **`Paid Cash`** / **`Paid UPI`**, or click **`Open Visit`** for split payment.

3. **Check Allergy & Chronic Condition Alerts:**
   - At the top of the **Smart e-Rx Builder**, review the patient banner before prescribing:
     - **Allergy badges** (red alert) — e.g., `Allergy: Penicillin` or `Allergy: Sulfa Drugs`
     - **Chronic condition badges** (amber) — e.g., `Chronic: Type 2 Diabetes`

4. **Record Vitals:**
   - Under **Vitals Entry**, enter any relevant measurements:
     - `BP Systolic (mmHg)`, `BP Diastolic (mmHg)`
     - `Pulse (bpm)`, `Temp (°F)`
     - `SpO₂ (%)`, `Weight (kg)`
   - Vitals save automatically to both the Consultation and the Prescription header.

5. **Set Diagnosis (Manual or Quick Template):**
   - Either click one of the 4 one-click **Quick Templates** to pre-fill **Clinical Diagnosis**, **Advice / Clinical Notes**, and standard medicine lines:
     1. _Acute Viral Fever / URTI_
     2. _Acute Bacterial Pharyngitis_
     3. _Acid Peptic Disease / Gastritis_
     4. _Type 2 DM + Hypertension Follow-up_
   - Or type a custom **Clinical Diagnosis**, **Advice / Clinical Notes**, and **Follow-up Date**.

6. **Build Multilingual Medicines List (Form-Aware for Tablets, Syrups, Drops, Creams & More):**
   - Select the patient’s preferred instruction language at the top-right of **Medicines & Dosage Instructions**: **`English` (`EN`)**, **`मराठी` (`MR`)**, or **`हिन्दी` (`HI`)**.
   - Search medicines by brand or salt (or type a custom name). Selecting a catalog medicine auto-selects its **Medicine Form** (`Tablet`, `Capsule`, `Syrup`, `Suspension`, `Drops`, `Cream`, `Ointment`, `Gel`, `Inhaler`, `Spray`, `Sachet`, `Injection`, etc.), updates **Dose per Intake** (`5 ml`, `10 ml`, `2 drops`, `1 tab`, `2 puffs`, etc.), updates **Site / Application Timing** (`After Food` / `In Both Eyes` / `In Both Nostrils` / `On Affected Area`), and defaults bottle/tube forms to **`1`** pack instead of multiplying by days.
   - Pick **Frequency Pattern** (`1-0-0`, `0-0-1`, `1-0-1`, `1-1-1`, `1-1-1-1`, or `SOS`), **Duration (days)**, **Qty**, and optional **Extra Line Note**. Every line generates synchronized English, Marathi, and Hindi instructions.

7. **Save, Print & Hand Off to Pharmacy:**
   - Click **Save Draft e-Rx** to save `RX/26-27/xxxxx` as `DRAFT` while still examining the patient.
   - Click **A4 / A5 Print** (`/clinic/erx/[consultationId]/print`) to print the branded prescription letterhead containing clinic address, your qualification (`BAMS`) & Council Registration No., vitals strip, allergies, medicines, and localized instructions.
   - Click **Send to Pharmacy** when finished:
     - Saves latest changes
     - Sets `pharmacyHandoffStatus = 'PENDING'`
     - Automatically moves the OPD consultation queue status to `COMPLETED`
     - Makes the prescription appear immediately on the Pharmacist’s `/pharmacy` counter.

8. **Verify Schedule H1 Dispensations (Optional Audit):**
   - Visit **H1 Audit** (`/clinic/h1-audit`) inside the Clinic workspace to inspect which Schedule H1 medicines were dispensed under your registration number (**My Prescriptions Only** toggle available).

---

### Role 2: `RECEPTIONIST` — Front Desk, Family Lookup & OPD Receipt Billing Manual

**Sign in as:** `reception@aarogyacare.example` → redirects to `/clinic`.

#### What a Receptionist Can & Cannot Do

- **Allowed:** Patient lookup & family profile search by mobile number, new patient registration with DPDP consent, issuing walk-in/appointment tokens, collecting GST-exempt Entry 74 consultation fees (`CASH`, `UPI`, `SPLIT`, `CREDIT`), updating queue status (`WAITING` / `IN_CONSULTATION` / `COMPLETED`), and printing OPD Consultation Receipts (`/clinic/receipts/[id]`).
- **Restricted (`403`):** Cannot open **e-Rx Builder** (`e-Rx Builder` button is hidden and `/clinic/erx/*` is blocked), cannot view **H1 Register**, cannot open **Pharmacy POS** (`/pharmacy`), and cannot open **Purchase GRN** (`/pharmacy/grn`).

#### Receptionist Daily Workflow (Step by Step)

1. **Search Existing Patient or Family Group (`/clinic`):**
   - Under **Patient Search & Family Lookup**, enter the patient’s **10-digit mobile number** (e.g., `9820111222`), **UHID** (`UHID-0001`), or **full name**.
   - Multiple family members sharing the same phone number (e.g., `Aarav Mehta — Self` and `Kavya Mehta — Spouse`) appear together so you can pick the right person without creating duplicate mobile profiles.
   - Click the matching patient card to select them.

2. **Register a New Patient (Optional Mobile) or Attach a Family Member:**
   - Click **Register Patient** (or click **`+ Family`** directly on any existing patient card to pre-fill that family's mobile & address and link them via `familyGroupId`!).
   - Fill **Full Name**, **Age**, **Gender** (`MALE`, `FEMALE`, `OTHER`), **Full Address**, and **Family Relation** dropdown (`Self`, `Spouse`, `Son`, `Daughter`, `Father`, `Mother`, `Sibling`, `Grandparent`, `Grandchild`, `Relative`, `Other`).
   - Enter a **10-digit Indian Mobile**, OR check **`No mobile number (patient can still be searched later by UHID or Name)`** if the patient has no phone (works for linked family members too!).
   - Enter any reported **Allergies** and **Chronic Conditions** (comma-separated) so the Doctor sees immediate safety warnings.
   - Confirm the **DPDP Consent** checkbox (`consentGivenAt` timestamp + `DPDP-v1` is required by law and logged to `audit_logs` with a masked phone number or `"NONE"`).
   - Submit to create the sequential **UHID**. Click **`Family`** on any linked patient card to view that entire household together.

3. **Issue Walk-In or Appointment Token + Collect Entry 74 Fee:**
   - Select **Consulting Doctor** (defaults to **Dr. Shubham**), **Visit Type** (`Walk-in Token` or `Scheduled Appointment`), and enter **Chief Complaint**.
   - Enter **Consultation Fee (₹ · GST Exempt)** (defaults to **`100.00`**).
   - Select **Payment Mode**:
     - `Cash` or `UPI` for full payment
     - `Cash + UPI Split` (`SPLIT`): enter **Cash Amount (₹)** and **UPI Amount (₹)** (must equal the exact consultation fee, e.g. `50.00` + `50.00` = `100.00`)
     - `Pending / Credit` for unpaid/deferred fees.
   - Click **Issue Token & Entry 74 Receipt**.

4. **Print OPD Receipt & Track Patient Flow:**
   - On the newly created queue card (e.g., `#5`, `OPD/26-27/00005`), click **Receipt** to open `/clinic/receipts/[id]`.
   - Choose **A4** or **A5** paper format and click **Print**. The receipt explicitly shows `SAC 999312 · GST Exempt (Entry 74)` and the exact Cash/UPI breakdown.
   - When the patient enters the doctor’s cabin, click **Start Consult** (or let the doctor click it).

---

### Role 3: `PHARMACIST` — Keyboard-First POS, FEFO, Loose Tablets & H1 Register Manual

**Sign in as:** `pharmacist@aarogyacare.example` → redirects to `/pharmacy`.

#### What a Pharmacist Can & Cannot Do

- **Allowed:** Operate the **Pharmacy POS Counter** (`/pharmacy`), pull pending Clinic OPD prescriptions, scan barcodes / search catalog, dispense loose tablets & full strips, manage **Schedule H1 Checkout Modal**, print **80mm Thermal / A5 GST Invoices** (`/pharmacy/invoices/[id]/print`), and view **H1 Register** (`/pharmacy/h1-register`).
- **Restricted (`403`):** Cannot access **Clinic OPD** (`/clinic`), cannot author e-Rx, cannot access **Purchase GRN** (`/pharmacy/grn`), and cannot see wholesale `purchaseRatePerStrip` or `landedUnitCost` (owner purchase rates are stripped from POS APIs).

#### Pharmacist Daily Workflow (Step by Step)

1. **Keyboard Shortcuts (Built for High-Speed Counter Billing):**
   - **`F2`**: Focuses and selects the search/barcode box (`#pos-search-input`) from anywhere.
   - **`ArrowDown` / `ArrowUp`**: Moves highlight in search results.
   - **`Enter`**: Adds exact-barcode scanned item (or highlighted result) using its FEFO batch.
   - **`F10`**: Triggers **Save & Print Invoice** (or opens the Schedule H1 modal first if any H1 item is in the cart).

2. **Workflow A — Dispense a Pending Clinic OPD e-Rx:**
   - Check the **Pending Clinic e-Rx** panel on the right (polls automatically every 20 minutes, or click the **`Pending Clinic e-Rx`** header / refresh arrow to sync immediately).
   - Review the prescription card (`RX/26-27/xxxxx`, patient name & UHID, doctor name, **Allergies**, and prescribed medicines/units).
   - Click **Pull to Cart**:
     - All available prescribed medicines populate the cart automatically using **FEFO** (`earliest expiryDate > today` with stock).
     - Patient name, age, address, and prescribing doctor name, qualification, and registration number bind silently to the checkout session so **Rule 65** and **Schedule H1** fields are pre-filled.

3. **Workflow B — Direct Counter / USB Barcode Billing:**
   - Press **`F2`**, scan a barcode (e.g., `8901117000011` for _Dolo 650_ or `8901117000448` for _Alprax 0.5_) and press **`Enter`**, or type brand/salt/SKU (`Paracetamol`, `MED-001`) and press **`Enter`**.
   - Check the **Batch (FEFO)** selector on each cart line:
     - Active earliest-expiry batch is marked **`[FEFO]`** and chosen automatically.
     - Expired batches (`expiryDate <= today`, e.g., `EXP-001-OLD`) are tagged **`[EXPIRED BLOCKED]`** and disabled—neither UI nor API allows billing expired stock.
     - Doctor sample batches (`[SAMPLE]`) are also excluded from retail sales.

4. **Loose-Tablet Billing & GST Verification:**
   - Enter exact integer base units in **Qty (Units)** (e.g., `3`, `4`, or `7` tablets) or click **`+<unitsPerStrip>`** (e.g., `+15`) to add a full strip.
   - Loose quantities show a **`Loose (4/15)`** badge.
   - Unit MRP is floored (`floor(stripMrp / unitsPerStrip)`) so loose tablets never overcharge past pro-rata strip MRP.
   - Verify **Payment Mode** (`Cash`, `UPI`, `Card`, `Split`, `Credit`), optional **Customer GSTIN** (for B2B), and **Inter-State Supply** checkbox (switches `CGST + SGST` to `IGST`).

5. **Schedule H1 Compliance Gate (Automatic on `F10`):**
   - If the cart contains **any `H1` drug** (badged **`H1 Mandatory`**), pressing **`F10`** opens the **Schedule H1 Register Capture Required** modal and blocks invoice creation until completed:
     - **Patient Full Name**, **Age**, **Full Address**
     - **Prescribing Doctor Name**, **Qualification**, **Council Reg. No.**
     - Optional **Prescription Scan URL**
   - Click **Confirm H1 & Complete Sale**.
   - Atomically decrements batch `availableUnits`, creates `SalesInvoice` (`INV/26-27/xxxxx`), inserts `ScheduleH1Record`, marks any linked Clinic `Prescription` as `DISPENSED`, and appends `audit_logs`.

6. **Print 80mm Thermal or A5 GST Tax Invoice (`/pharmacy/invoices/[id]/print`):**
   - Checkout automatically opens `/pharmacy/invoices/[id]/print`.
   - Switch between **`80mm Thermal`** and **`A5 GST Tax Invoice`**, then click **Print**.
   - Both formats display all statutory Rule 65 headers & lines: **Store GSTIN**, **DL Forms `20`, `20B`, `21`, `21B`**, Invoice No., HSN, Batch, Expiry (`MM/YY`), Unit MRP, Loose tag, Taxable Value, CGST/SGST or IGST, Round Off, and Grand Total.

---

### Role 4: `INVENTORY_MANAGER` — Distributor Stock Intake & Purchase GRN Manual

**Sign in as:** `inventory@aarogyacare.example` → redirects to `/pharmacy/grn`.

#### What an Inventory Manager Can & Cannot Do

- **Allowed:** Enter distributor **Purchase GRNs** (`/pharmacy/grn`), receive paid + free-scheme (`10+1`) units, mark doctor sample batches (`isSample`), create/top-up inventory batches with rack locations, and view the **H1 Register** (`/pharmacy/h1-register`).
- **Restricted (`403` / Masked):** Cannot access **Clinic OPD** (`/clinic`), cannot bill on **Pharmacy POS** (`/pharmacy`), and **cannot see wholesale financial costs/totals** in **Recent Purchase GRNs** (`subtotal`, `taxableValue`, `landedUnitCost`, `grandTotal` are omitted because `purchase_rates:read` is strictly `OWNER`-only).

#### Inventory Manager Daily Workflow (Step by Step)

1. **Select or Add Distributor & Invoice Details (`/pharmacy/grn`):**
   - Pick an existing **Distributor** (state code comparison auto-sets **Inter-State Purchase** when distributor `stateCode !== storeStateCode`).
   - Need a new supplier? Click **`+ Add Distributor`** right beside the dropdown to add their **Agency Name**, **15-char GSTIN** (auto-detects 2-digit State Code & CGST/SGST vs. IGST), **Drug License No. (20B/21B)**, **Phone**, optional **Email**, and **Address**.
   - Need to fix or retire a supplier? Click **`Edit`** beside the selected distributor to update details or click **Deactivate / Reactivate** (check **Show inactive** to view deactivated suppliers).
   - Enter the paper invoice’s **Supplier Invoice No.** (e.g., `ML/26-27/2048`), **Invoice Date**, and **Payment Status** (`Pending (Credit)` or `Paid`).

2. **Add Received Medicine Batches:**
   - Search medicines on the left panel by brand, generic salt, or SKU and click **Add**.
   - For each batch line, enter:
     - **Batch No.** (auto-uppercased) and future **Expiry Date** (expired dates are blocked)
     - **Paid Units (Base)** — e.g., `150` tablets (10 strips of 15)
     - **Free Units (Scheme)** — e.g., `15` tablets (1 free strip for a `10+1` scheme)
     - **Invoice Cost (₹)**, **MRP / Strip (₹)**, **GST %** (`0%`, `5%`, `12%`, `18%`), and **Rack Location** (e.g., `A-01`).
   - Check **`Doctor Sample Batch`** if the batch is a free physician sample (`totalInvoiceCost` locks to `₹0.00` and excludes it from GSTR-2B ITC).

3. **Post GRN to Live FEFO Stock:**
   - Click **Post GRN & Update Batch Stock**.
   - Generates sequential `GRN/26-27/xxxxx`, increments or creates `inventory_batches` with `paidUnits + freeUnits`, computes `landedUnitCost` internally, refreshes the **Stock Alerts** count, and records `GRN_POSTED` in `audit_logs`.

4. **Monitor 4-Bucket Expiry Radar, Live Valuation & Adjustments (`/pharmacy/alerts`, `/pharmacy/opening-stock`, `/pharmacy/stock-audit`):**
   - Look at the **`Alerts`** badge in the top navigation bar (red when items are out of stock or expired; amber for low-stock / near-expiry).
   - View **4-bucket Expiry Radar** (`Expired`, `0–30 Days`, `31–60 Days`, `61–90 Days`) with MRP value (and Purchase Cost / Margin strictly for `OWNER`), and click **Adjust** on any batch to **Quarantine** or write off with a mandatory reason code.
   - Load initial stock without a supplier invoice at **`Opening`** (`/pharmacy/opening-stock` — grid + CSV upload), and run rack-by-rack physical counts at **`Audit`** (`/pharmacy/stock-audit`).

---

### Role 5: `ACCOUNTANT` — Statutory Compliance & Register Audit Manual

**Sign in as:** `accountant@aarogyacare.example` → redirects to `/pharmacy/h1-register`.

#### What an Accountant Can & Cannot Do

- **Allowed:** Inspect the append-only **Statutory Schedule H1 Register** (`/pharmacy/h1-register`), view sales invoices & tax splits via GST/audit APIs (`reports:gst`, `audit_logs:read`, `h1_register:read`), and check GRN header/ITC metadata (`GET /api/pharmacy/grn` excludes wholesale purchase margins unless `OWNER`).
- **Restricted (`403`):** Cannot register patients, cannot author prescriptions, cannot create POS bills, cannot post GRNs, and cannot modify/delete finalized invoices or H1 register rows (all legal records are append-only).

#### Accountant Daily Workflow (Step by Step)

1. **Audit Statutory Schedule H1 Register (`/pharmacy/h1-register`):**
   - Review every H1 dispensation row chronologically: timestamp, clickable invoice link (`INV/26-27/xxxxx`), Patient Name/Age/Address, Doctor Name/Qualification/Council Reg. No., Medicine & Batch, Dispensed Units, and staff member who recorded it.
   - Click any Invoice Number to verify its full Rule 65 **A5 GST Tax Invoice** or **80mm Thermal** copy at `/pharmacy/invoices/[id]/print`.
2. **Verify Tax & Audit Compliance (API / Ledger):**
   - Check `GET /api/pharmacy/invoices` for CGST/SGST vs. IGST reconciliation, round-off, and return tracking.
   - Verify `isSample = true` GRN items are excluded from ITC (GSTR-2B).

---

### Role 6: `OWNER` — Full Clinic, Pharmacy, Cost & Margin Oversight Manual

**Sign in as:** `mayuresh@shivalay.in` (password: `shivalay@123`; default on `/login`) → redirects to `/clinic`.

#### What an Owner Can Do

- Holds all 14 RBAC permissions across every workspace: **Clinic OPD**, **Smart e-Rx Builder**, **Pharmacy POS**, **Purchase GRN** (including **+ Add Distributor / Edit**), **Stock Alerts** (`/pharmacy/alerts`), **H1 Register**, plus exclusive **`purchase_rates:read`** access.

#### Owner Key Capabilities & Oversight Workflows

1. **Full Clinical & Counter Backup:** Can step into Reception (`/clinic`), Doctor consultation & e-Rx (`/clinic/erx/[id]`), or Pharmacist POS (`/pharmacy`) anytime.
2. **Single-Store Setup & Dynamic Branding (`/setup`):** Configure Store/Clinic Name (updates all headers, titles, and receipts automatically), GSTIN, Drug Licenses (`20`, `20B`, `21`, `21B`), default print format (`80mm`/`A5`/`A4`), default OPD fee, UPI VPA, document prefixes (`INV`/`OPD`/`DN`/`CN`/`PO`), and alert thresholds.
3. **Medicine Master & Global Catalog Import (`/pharmacy/medicines`):** Add/edit SKUs, barcodes, HSN, GST %, Schedule (`OTC`/`H`/`H1`/`X`), Min/Max, rack default, and chronic refill days, or bulk-import from the 100-item pre-loaded Indian reference catalog (includes Schedule X examples).
4. **Staff Accounts, Session Revocation & Audit Viewer (`/admin/staff`, `/admin/audit-logs`):** Add staff, change roles, deactivate accounts, force sign-out via `tokenVersion++`, and inspect IST-timestamped append-only `audit_logs`.
5. **Purchase Rate & Landed Cost Visibility (`/pharmacy/grn`):**
   - Only `OWNER` sees **Total Invoice Cost**, **Effective Landed Unit Cost (`10+1` scheme savings)**, **Taxable Value**, **CGST/SGST/IGST**, and **Grand Total** in **Recent Purchase GRNs**.
   - Non-Owner roles (`INVENTORY_MANAGER`, `PHARMACIST`, `DOCTOR`, `RECEPTIONIST`, `ACCOUNTANT`) never see store purchase rates or profit margins.
3. **Compliance Verification:** Can audit both Clinic Entry 74 receipts (`/clinic/receipts/[id]`), Pharmacy Rule 65 invoices (`/pharmacy/invoices/[id]/print`), and the Schedule H1 Register (`/pharmacy/h1-register`).

---

## 4. Quick Role Permissions Summary Matrix

| Capability                                          | `OWNER` | `DOCTOR` | `RECEPTIONIST` | `PHARMACIST` | `INVENTORY_MANAGER` | `ACCOUNTANT` |
| :-------------------------------------------------- | :-----: | :------: | :------------: | :----------: | :-----------------: | :----------: |
| Patient Search & DPDP Registration                  |   Yes   |   Yes    |      Yes       |      No      |         No          |      No      |
| OPD Token Queue & Entry 74 Billing                  |   Yes   |   Yes    |      Yes       |      No      |         No          |      No      |
| Smart e-Rx Builder & Send to Pharmacy               |   Yes   |   Yes    |       No       |      No      |         No          |      No      |
| Pharmacy POS Counter & Rule 65 Print                |   Yes   |    No    |       No       |     Yes      |         No          |      No      |
| Schedule H1 Register Capture (`write`)              |   Yes   |    No    |       No       |     Yes      |         No          |      No      |
| Schedule H1 Register Read (`/clinic/h1-audit` / `/pharmacy/h1-register`) |   Yes   |   Yes    |       No       |     Yes      |         Yes         |     Yes      |
| Purchase GRN Stock Intake                           |   Yes   |    No    |       No       |      No      |         Yes         |      No      |
| View Wholesale Purchase Rates / Costs               | **Yes** |    No    |       No       |      No      |         No          |      No      |
| GST Reports & Audit Logs (`API`)                    |   Yes   |    No    |       No       |      No      |         No          |     Yes      |

---

## 5. Compliance Rules Built Into Every Screen

- **DPDP Consent:** Every patient registration captures an explicit consent checkbox and `consentGivenAt` timestamp; mobile numbers are masked (`******2345`) in `audit_logs`.
- **Entry 74 Separation:** OPD consultation fees remain 0% GST-exempt and separate from GST-taxable pharmacy line items.
- **No Expired Stock Billing:** Batches with `expiryDate <= today` are hard-blocked in both UI dropdowns and server checkout APIs.
- **Loose-Tablet MRP Protection:** Pro-rata unit MRP uses integer-paisa flooring (`floor(stripMrp / unitsPerStrip)`) so loose sales never exceed strip MRP.
- **Append-Only Legal Records:** Finalized sales invoices, Schedule H1 entries, and `audit_logs` are never hard-deleted.
