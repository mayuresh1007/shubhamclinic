# Stage 1 Complete User Manual — All New Updates & Daily Store Guide

> **Who this manual is for:** Solo first-time medical store owners, pharmacists, inventory managers, and accountants using **Bramhanath Care Medicals** (or any store name configured in `/setup`).
> Covers **all Stage 1 updates (Sprints 1–6)**: Store Setup Wizard, Dynamic Branding, 100-item Indian Medicine Master, Opening Stock & CSV Import, Rack-by-Rack Stock Audit, Expiry Radar & Live Valuation, GRN Keyboard Grid + Discounts + Rate Alerts + Doctor Samples, Upgraded POS (Rack Locator, Salt Substitutes, Hold Bill, Split & Dynamic UPI QR, Partial e-Rx), Schedule H1/X Statutory Registers + Rx Photo Upload, 80mm / A5 / A4 GST Tax Invoices with HSN Summary, Bill-Linked Customer Returns & Credit Notes, and 2-Minute "Close Shop" Daily Dashboard.

---

## Quick Navigation & Daily Cheat Sheet

| Screen | URL | Nav Label | Who Uses It | When to Use |
| :--- | :--- | :--- | :--- | :--- |
| **Store Setup Wizard** | `/setup` | `Setup` | `OWNER` | Day 1 setup, UPI ID, print default, alert limits |
| **Medicine Master & Catalog** | `/pharmacy/medicines` | `Medicines` | `OWNER`, `INVENTORY_MANAGER` | Add SKUs or import 100 pre-loaded Indian medicines |
| **Opening Stock** | `/pharmacy/opening-stock` | `Opening` | `OWNER`, `INVENTORY_MANAGER` | Load existing shelf stock on Day 1 (grid or CSV) |
| **Purchase GRN & Samples** | `/pharmacy/grn` | `GRN` | `OWNER`, `INVENTORY_MANAGER` | Enter distributor bills, `10+1` schemes, doctor samples |
| **Rack-by-Rack Stock Audit** | `/pharmacy/stock-audit` | `Audit` | `OWNER`, `INVENTORY_MANAGER` | Physical shelf counting & adjustment history |
| **Expiry Radar & Alerts** | `/pharmacy/alerts` | `Alerts` | `OWNER`, `PHARMACIST`, `INVENTORY_MANAGER`, `ACCOUNTANT` | Daily check for expired, 0–30/31–60/61–90d, low stock |
| **Pharmacy POS Counter** | `/pharmacy` | `Pharmacy POS` | `OWNER`, `PHARMACIST` | Fast customer billing & Clinic e-Rx handoff |
| **Returns & Credit Notes** | `/pharmacy/returns` | `Returns` | `OWNER`, `PHARMACIST` | Bill-linked customer returns & batch stock restore |
| **Schedule H1 & X Registers** | `/pharmacy/h1-register` | `H1/X` | `OWNER`, `PHARMACIST`, `INVENTORY_MANAGER`, `ACCOUNTANT` | Search, Rx preview, and CSV export (3-yr IST window) |
| **Close Shop (Daily Summary)** | `/pharmacy/close-shop` | `Close` | `OWNER`, `PHARMACIST`, `ACCOUNTANT` | 2-minute nightly cash drawer & profit check |
| **Staff & Roles** | `/admin/staff` | `Staff` | `OWNER` | Add staff, change roles, force sign-out |
| **Audit Logs** | `/admin/audit-logs` | `Logs` | `OWNER`, `ACCOUNTANT` | Inspect immutable IST-timestamped actions |

### Keyboard Shortcuts (Memorize These 6 Keys!)

| Key | Screen | What It Does |
| :--- | :--- | :--- |
| **`F2`** | Pharmacy POS | Jumps straight to the medicine / USB barcode search box |
| **`ArrowUp` / `ArrowDown` + `Enter`** | Pharmacy POS | Highlights a search result and adds its earliest valid (`FEFO`) batch |
| **`Alt+S`** | Pharmacy POS | Opens **Instant Salt / Substitute Finder** for the highlighted or cart item |
| **`F6`** | Pharmacy POS | **Holds / Parks** the current bill so you can serve the next customer |
| **`F10`** | Pharmacy POS | **Save & Print Invoice** (auto-opens H1/X compliance popup if required) |
| **`Alt+A`** / **`Enter`** | Purchase GRN | `Alt+A` focuses medicine search; `Enter` moves to the next spreadsheet cell |

---

## 1. Day-1 Store Setup Wizard (`/setup` — `OWNER` Only)

Change your store details once here and they update automatically across every header, invoice, receipt, and browser title.

1. Click **`Setup`** in the top navigation bar (runs in **4 simple steps**):
   - **Step 1 — Store & Licenses:** Enter your **Store Name** (e.g., *Bramhanath Care Medicals*), Legal Name, **15-char GSTIN**, **2-digit State Code** (e.g., `27` for Maharashtra), **Drug License Numbers (`Form 20`, `20B`, `21`, `21B`)**, full address, city, pincode, phone, and email.
   - **Step 2 — Print & UPI QR:** Pick your **Default Invoice Print Format** (`THERMAL_80MM`, `A5`, or `A4`), enter your **Store UPI ID (`VPA`)** (e.g., `yourstore@upi`) and **UPI Payee Name** so dynamic payment QR codes appear automatically on the POS counter, and set your **Default OPD Consultation Fee** (₹).
   - **Step 3 — Prefixes & Alerts:** Configure sequential document prefixes (`INV`, `OPD`, `DN`, `CN`, `PO`) for the Indian Financial Year (auto-rolls over **April 1 00:00 IST**), plus thresholds for:
     - **Low-Margin Alert %** (default `10%`)
     - **Rate-Hike Alert %** (default `5%`)
     - **Near-Expiry Alert Days** (default `90`, configurable e.g. `60`)
   - **Step 4 — Medicine Catalog:** Shows live counts of your pre-loaded Indian catalog (100 items), active store medicines, and distributors, with direct links to import medicines or load opening stock.
2. Save your settings. Every new Rule 65 invoice and OPD receipt immediately picks up your updated name, licenses, UPI ID, and default print format.

> **Tip:** All dates and day boundaries across the entire app use **IST (`Asia/Kolkata`)** — so midnight-to-5:30 AM sales, expiry blocking, and daily closing never shift to the wrong day.

---

## 2. Indian Medicine Master & 100-Item Catalog Import (`/pharmacy/medicines`)

Used by **`OWNER`** and **`INVENTORY_MANAGER`** to manage every product your store carries.

### Option A — Import from the Pre-Loaded 100-Item Indian Catalog
1. Open **`Medicines`** → click **`Import Indian Catalog`** tab.
2. Filter by brand/salt search or **Schedule** (`OTC`, `H`, `H1`, `X`). *(Includes 3 Schedule X examples and 21 chronic medicines.)*
3. Check the items you want (already-imported items are marked clearly) and click **`Import Selected (...)`**.
4. Imported medicines immediately appear in POS search, GRN, Opening Stock, and Salt Substitute lookup.

### Option B — Add or Edit a Single Medicine
1. Stay on the Store Medicines tab and click **`Add Medicine`** (or **`Edit`** beside any existing item).
2. Fill in:
   - **SKU Code** and optional **Barcode** (USB scanner value)
   - **Brand Name**, **Generic Name / Salt**, **Composition**, and **Manufacturer** *(the system auto-builds `normalizedSaltKey` so exact-salt substitutes work instantaneously)*
   - **HSN Code**, **GST Rate** (`0%`, `5%`, `12%`, or `18%`), and **Schedule Type** (`OTC`, `H`, `H1`, `X`)
   - **Dosage Form**, **Pack Label**, and integer **Units per Strip** (e.g., `10`, `15`, `1` for bottles/tubes)
   - **Reorder Level (Units)**, optional **Max Stock Level**, and **Default Rack Location** (e.g., `A-01`, `FRIDGE-1`)
   - Optional **Chronic Medicine** checkbox + **Default Refill Days** (e.g., `30`) for future chronic refill tracking.
3. Click Save. You can also toggle a medicine active/inactive instead of deleting historical records.

---

## 3. Opening Stock Quick-Entry & CSV Import (`/pharmacy/opening-stock`)

Use this on **Day 1** when entering existing medicines already sitting on your shelves (no distributor invoice needed).

### Option A — Fast On-Screen Entry Grid
1. Open **`Opening`** (`/pharmacy/opening-stock`).
2. Click **`Add Row`**, pick the **Medicine**, enter **Batch Number**, **Future Expiry Date** (`YYYY-MM-DD`), integer **Qty in Base Units** (tablets/capsules/bottles — never decimal strips), **MRP / Strip**, **Purchase Rate / Strip**, **Rack Location**, optional **Source Distributor**, and **Sample?** checkbox if applicable.
3. Add optional notes (e.g., *"Day-1 physical shelf opening"*) and submit. Each row creates a batch and writes an append-only `OPENING_STOCK` entry in `stock_adjustments`.

### Option B — Bulk CSV Upload
1. Click **`CSV Template`** to download `opening-stock-template.csv`.
2. Fill rows in Excel / Google Sheets using exact headers:
   `skuCode,batchNumber,expiryDate,qtyUnits,mrpPerStrip,purchaseRatePerStrip,rackLocation,isSample`
   *(You can also supply `qtyStrips` instead of `qtyUnits`, and use either `skuCode` or `barcode`.)*
3. Click **`Upload CSV`**. The app validates every row in IST:
   - Rejects decimal/negative quantities.
   - Rejects expired dates (`expiryDate <= today IST`).
   - Shows exact row-numbered errors so you can fix typos before committing.
4. Review the loaded rows and submit to add all valid batches in one transaction.

---

## 4. Purchase GRN Keyboard Grid, Discounts, Rate Alerts & Doctor Samples (`/pharmacy/grn`)

Used by **`OWNER`** and **`INVENTORY_MANAGER`** when distributor bills arrive.

### Step-by-Step GRN Entry (`GRN Entry` Tab)
1. **Supplier & Header:**
   - Select the **Distributor**. The app compares the distributor's 2-digit GST state code with yours and **auto-sets `Inter-State (IGST)` vs. Intra-State (`CGST + SGST`)**.
   - Click **`Add`** to add a new distributor inline, or **`Edit`** beside a selected supplier (check **`Show inactive`** to restore deactivated suppliers).
   - Enter **Supplier Invoice No.**, **Invoice Date**, **Payment Status** (`Pending (Credit)` or `Paid`), optional **Credit Due Date**, and optional header **Cash Discount (₹)**.
2. **Add Medicines Quickly:**
   - Press **`Alt+A`** (or click the search box), type brand/salt/SKU, and click a pill to add a line to the spreadsheet grid.
3. **Move Across Cells with `Enter`:**
   - Press **`Enter`** after each field to jump forward automatically:
     - **Batch No.** & **Expiry Date** (past/today dates rejected)
     - **Paid Units** (integer base units) & **Free Units** (e.g., `10+1` scheme)
     - **Gross Cost (₹)** & **Trade Disc %** (applied before GST)
     - **MRP / Strip**, **GST %** (`0/5/12/18%`), and **Rack Location**
     - **`Smp` checkbox:** Check for **Doctor Samples** (`₹0.00` cost, excluded from retail POS and GSTR-2B ITC!).
4. **Live `OWNER`-Only Smart Checks:**
   - **Effective Landed Unit Cost:** Automatically calculated as `discountedCost / (paidUnits + freeUnits)`. Re-receiving into an existing batch computes a **weighted-average landed cost** instead of overwriting history.
   - **Margin % & Rate-Hike Alert Badges:** Highlights low-margin items (below your `/setup` threshold) and supplier rate hikes (`+%` vs. last GRN landed cost).
   - Non-`OWNER` roles never see purchase costs, margins, or totals (`purchase_rates:read` is strictly `OWNER`-only).
5. **Post GRN:** Click save/post to generate sequential **`GRN/YY-YY/xxxxx`**, update batch stock atomically, clear low-stock alerts, and write `GRN_POSTED` to `audit_logs`.

### Checking Physician Samples (`Doctor Samples` Tab)
- Switch to **`Doctor Samples`** on `/pharmacy/grn` to inspect all live `isSample = true` batches and historical sample GRN receipts. Samples can **never** be accidentally billed on the retail POS and are kept out of GST ITC reports.

---

## 5. Rack-by-Rack Physical Stock Audit & Adjustment Ledger (`/pharmacy/stock-audit`)

Used by **`OWNER`** and **`INVENTORY_MANAGER`** to verify physical shelves and audit every manual stock change.

### Running a Physical Count (`Audit` Tab)
1. Open **`Audit`** (`/pharmacy/stock-audit`).
2. Choose a **Rack** from the dropdown (or `ALL`) and optionally enter session notes (e.g., *"Sunday Rack A count"*).
3. Click **`Start Counting`** — snapshots the current `systemUnits` for every active batch on that rack.
4. Walk shelf-by-shelf and enter the actual **Counted Units** (exact integer tablets/capsules/bottles).
   - The system computes **Variance** (`counted - system`) automatically.
   - Whenever variance is non-zero, choose a mandatory **Reason Code** (`AUDIT_SURPLUS`, `AUDIT_SHORTAGE`, `DAMAGE`, `BREAKAGE`, `EXPIRED_WRITEOFF`, `SAMPLE_ISSUE`, `RECALL_QUARANTINE`, `RETURN_TO_DISTRIBUTOR`).
5. Save draft counts anytime if interrupted, then click **`Complete`** when finished. Completing applies all variances atomically to `inventory_batches` and records one append-only row per adjusted batch.

### Reviewing Adjustment History (`Adjustment Ledger` Tab)
- Switch to **`Adjustment Ledger`** to view the immutable log of every `OPENING_STOCK`, rack audit adjustment, damage/breakage write-off, and quarantine action (showing `before → after`, delta units, reason code, staff name, and IST timestamp).

---

## 6. 4-Bucket Expiry Radar, Live Valuation & Quarantine (`/pharmacy/alerts`)

Open **`Alerts`** anytime — watch the live count badge in the top nav bar (**red** = out of stock or expired, **amber** = low stock or near-expiry).

1. **Live Stock Valuation Cards:**
   - **Everyone** authorized sees **Total MRP Value** of live stock.
   - **`OWNER` only** also sees **Total Purchase Cost Value** and **Estimated Margin Value / %**.
2. **4-Bucket Colour-Coded Expiry Radar:**
   - Click any bucket card to filter the table:
     - **Expired** (red — hard-blocked from POS sale)
     - **0–30 Days** (orange — urgent clearance / distributor return prep)
     - **31–60 Days** (amber)
     - **61–90 Days** (yellow)
3. **Inline Quarantine / Write-Off:**
   - Click **`Adjust`** on any batch row to:
     - **Quarantine** the batch (`QUARANTINE` — immediately blocks it from POS billing even before expiry) or **Release** it back to active stock.
     - Enter a **Delta Units** write-off (e.g., `-30` for expired write-off), select a mandatory **Reason Code** (`EXPIRED_WRITEOFF`, `DAMAGE`, `BREAKAGE`, `RECALL_QUARANTINE`, etc.), and add notes.
4. **Low-Stock & Out-of-Stock List:**
   - Click **`Restock`** beside any low/out-of-stock medicine to jump straight to `/pharmacy/grn?restock=...` pre-staged for ordering.

---

## 7. Upgraded Pharmacy POS Counter (`/pharmacy`)

Built for fast single-hand or barcode-scanner operation by **`OWNER`** and **`PHARMACIST`**.

### Fast Counter Billing Step-by-Step
1. **Search & Rack Locator (`F2`):**
   - Press **`F2`**, scan a USB barcode or type brand/salt/SKU.
   - Every search result and cart row displays its **Rack / Shelf badge** (e.g., `A-01`), **GST %**, **units/strip**, **schedule badge** (`H1`, `X`), and stock status (`Low`, `Out`).
   - Press **`Enter`** to add the earliest non-expired, non-quarantined, non-sample batch (`[FEFO]`).
2. **Instant Salt / Substitute Finder (`Alt+S`):**
   - If a brand is out of stock (or customer asks for a cheaper alternative), press **`Alt+S`** or click the swap icon (`⇄`) on any search row, cart row, or missing Clinic e-Rx line.
   - Shows **in-stock medicines with the exact same salt (`normalizedSaltKey`)**, their **rack location**, **available units**, **MRP/unit** (and **`OWNER`-only Margin %**).
   - Click to **Add** or **Swap** directly into the cart with its FEFO batch.
3. **Hold / Park a Bill (`F6`):**
   - Customer forgot cash or stepped aside? Press **`F6`** (or click **`Hold (F6)`**) to park the active cart in the amber **Held Bills** strip at the top (preserved across refreshes in the same browser session).
   - Serve the next customer immediately, then click the parked bill pill to resume where you left off.
4. **Live Clinic e-Rx Sync & Partial Dispensing:**
   - The **Clinic e-Rx Queue** panel auto-polls every **30 seconds** (pauses automatically when tab is hidden; click the header or refresh button anytime for instant sync).
   - Click **`Pull to Cart`** to load patient details, doctor credentials, and FEFO batches.
   - If you only have partial stock (e.g., 5 of 10 tablets), bill what you have — the e-Rx stays in queue tagged **`PARTIAL`** showing exact remaining units until fully dispensed.
5. **Loose Tablets, MRP Cap & Line Discount:**
   - Enter exact whole units (e.g., `4` tablets) or click **`+<unitsPerStrip>`** to add a full strip. Loose lines show a **`Loose (4/15)`** badge and **unit MRP is floored** so you never overcharge past strip MRP.
   - Enter an optional **Line Discount (`₹`)** — automatically clamped so discounted total never goes negative or exceeds MRP.
6. **Split Payments & Dynamic UPI QR:**
   - Choose **Payment Mode**: `Cash`, `UPI (Dynamic QR)`, `Card`, **`Split (Cash/UPI/Card/Credit)`**, or `Credit (Udhaar)`.
   - Picking **`Split`** opens exact inputs for **Cash (₹)**, **UPI (₹)**, **Card (₹)**, and **Credit / Due (₹)** (must sum exactly to the Grand Total).
   - Picking **`UPI`** or **`Split` with UPI > ₹0** displays a **locally generated scannable UPI QR code** for the exact amount using your `/setup` Store UPI ID (no third-party gateway fees).
7. **Complete Sale (`F10`):**
   - Press **`F10`** (or click **`Save & Print Invoice (F10)`**). Expired, quarantined, and sample batches are hard-blocked on both screen and server.

---

## 8. Schedule H1 & Schedule X Compliance Gate + Rx Photo Upload

Whenever a cart contains any **`H1 Mandatory`** or **`X Mandatory`** item, pressing **`F10`** automatically pauses checkout and opens the statutory capture modal:

1. **Patient & Prescriber Details (Mandatory for H1 & X):**
   - Patient **Full Name**, **Age (yrs)**, and **Full Address**.
   - Prescribing Doctor **Name**, **Qualification** (e.g., `MBBS`, `MD`, `BAMS`), and **Council Reg. No.**.
2. **Extra Fields for Schedule X (Red Section — Separate Statutory Register):**
   - **Patient ID Proof Type** (`Aadhaar Card`, `PAN Card`, `Voter ID`, `Driving License`, `Passport`).
   - **Last 4 Characters Only** *(DPDP privacy hygiene — never store full Aadhaar/PAN numbers!)*.
   - Mandatory confirmation checkbox that the **duplicate signed Schedule X prescription** copy is physically retained for **at least 2 years**.
3. **Upload Prescription Photo / PDF (Optional, max 5 MB):**
   - Pick a photo/PDF (`JPEG`, `PNG`, `WEBP`, or `PDF`) from your phone/scanner — uploads privately to Neon Object Storage (or `.local-uploads/` in local dev) and links securely via authenticated API. (External URL fallback is also supported.)
4. Click **`Confirm H1 / Schedule X & Complete Sale`** — atomically writes the invoice, logs separate H1 / X rows, updates audit logs, and opens the print screen.

### Searching & Exporting Digital H1 / X Registers (`/pharmacy/h1-register`)
1. Open **`H1/X`** in the top nav bar.
2. Toggle between **`Schedule H1 Register`** and **`Schedule X Register`**.
3. Default date window covers the **last 3 years in IST**; adjust **`From Date (IST)`** / **`To Date (IST)`** or search by patient, doctor, council reg no., medicine, batch, or invoice number.
4. Click **`View Rx`** on any row with an uploaded scan, click any invoice number to reprint its Rule 65 copy, or click **`Export CSV`** to download a formula-injection-safe Excel-friendly CSV file.

> **Legal Protection:** PostgreSQL database-level triggers prevent anyone (even direct SQL tools) from `UPDATE`-ing or `DELETE`-ing rows in `audit_logs`, `schedule_h1_register`, or `schedule_x_register`, or `DELETE`-ing finalized `sales_invoices`.

---

## 9. Printing 80mm Thermal, A5 & A4 GST Invoices (`/pharmacy/invoices/[id]/print`)

Every finalized bill or credit note opens automatically to the **default format set in `/setup`**.

- **`80mm Thermal`:** Store header, GSTIN, DL Forms `20`, `20B`, `21`, `21B`, patient & doctor details, per-line **HSN, Batch, Expiry (`MM/YY`), and GST `%`**, **separate `CGST` and `SGST` rows** (or `IGST` for inter-state), round-off, grand total, split breakdown (if split/credit), and H1/X statutory note.
- **`A5 Tax Invoice` & `A4 Tax Invoice`:** Full Rule 65 layout with line-item table, **HSN Tax Summary table** (grouped by `HSN + GST%` in exact paise), payment breakdown, and Pharmacist Signatory footer.
- **Returns (`Credit Note`):** Automatically displays **`GST Credit Note (Sales Return)`**, references the original invoice number, shows the return reason, and prints refund totals.

---

## 10. Bill-Linked Customer Returns & GST Credit Notes (`/pharmacy/returns`)

Used by **`OWNER`** and **`PHARMACIST`** (`pos:return` permission).

1. Open **`Returns`** (`/pharmacy/returns`).
2. Search the original bill by **Invoice Number** (e.g., `INV/26-27/00014`), **patient name**, or **phone number** and click it.
3. For each medicine line, check **Sold**, **Returned**, and **Max** returnable units, then enter exact integer **Return Qty (u)** (cannot exceed `sold - already returned`).
4. Pick **Refund Mode** (`Cash Refund`, `UPI Refund`, `Card Refund`, or `Store Credit Adjustment`) and type a brief **Return Reason** (required).
5. Check the live **Taxable / CGST / SGST / Credit Note Total** preview (computed pro-rata in exact paise).
6. Click **`Issue Credit Note & Restore Stock`**:
   - Generates sequential **`CN/YY-YY/xxxxx`**.
   - Atomically increments `availableUnits` on the **exact original batch**.
   - Writes `INVOICE_RETURNED` to `audit_logs` and never deletes the original bill.
7. Click **`Print Credit Note`** anytime from the banner or the **Recent GST Credit Notes** table below.

---

## 11. "Close Shop" — 2-Minute Daily Dashboard (`/pharmacy/close-shop`)

Run this every night before locking the shutter (`OWNER`, `PHARMACIST`, `ACCOUNTANT`).

1. Open **`Close`** (`/pharmacy/close-shop`). It automatically loads **today in IST (`00:00–23:59 IST`)** — use the **`IST Date`** picker to check past days.
2. Review the 4 summary cards:
   - **Sales & Returns** (bill counts + net of Credit Notes)
   - **Expected Cash in Drawer** (net of cash refunds; automatically falls back to `paymentMode` for older pre-split invoices)
   - **UPI / Card / Credit Collected**
   - **Gross Profit & COGS** — visible strictly to **`OWNER`** (shows *"Owner Only"* lock for other roles)
3. Count your cash drawer and enter:
   - **Actual Cash Counted (₹)** → shows live **Drawer Cash Variance** (`Actual − Expected`: green when `₹0.00`, red when short, amber when excess)
   - Optional **Petty Cash / Daily Expenses (₹)** & **Expense Note** (e.g., tea, carry bags, courier) → updates **`OWNER` Estimated Net Profit** live (`Gross Profit − Expenses`)
   - Optional **Closing Notes**
4. Review **Tomorrow's Action Checklist** on the right (clickable links straight to `/pharmacy/alerts`):
   - **Expired Batches (Blocked)**
   - **Near-Expiry (`<window> days`)**
   - **Low / Out-of-Stock Items**
5. Click **`Close Shop for <date>`** to save the immutable day-end snapshot (`DAILY_CLOSING_SUBMITTED` audit log; duplicate closing for the same IST date is blocked with `409`).
6. Scroll down to view the **Recent Daily Closings (Last 14 Days)** table (Net Profit column visible to `OWNER` only).

---

## 12. Admin Staff Accounts & Audit Logs (`/admin/staff`, `/admin/audit-logs`)

- **Staff Management (`/admin/staff` — `OWNER` only):** Click **`Add Staff Member`** to create accounts for `DOCTOR`, `RECEPTIONIST`, `PHARMACIST`, `INVENTORY_MANAGER`, or `ACCOUNTANT` (doctors include Qualification & Council Reg. No.). Edit roles, deactivate accounts, reset passwords, or click **`Revoke`** to immediately sign out a lost/shared device (`tokenVersion++`).
- **Audit Logs (`/admin/audit-logs` — `OWNER` & `ACCOUNTANT`):** Filter the append-only compliance log by **Action** (`INVOICE_CREATED`, `INVOICE_RETURNED`, `SCHEDULE_X_RECORD_CREATED`, `DAILY_CLOSING_SUBMITTED`, `STOCK_ADJUSTED`, `GRN_POSTED`, etc.) and **From / To Date (IST)**. Patient mobile numbers remain masked for DPDP privacy.

---

## 13. Quick Troubleshooting & FAQ

| Issue | What to Check / Do |
| :--- | :--- |
| **"Blocked: Batch is expired / quarantined"** | Open **`Alerts`** (`/pharmacy/alerts`) to confirm expiry date or quarantine status. Pick a valid batch or use **`Alt+S`** for a same-salt substitute. |
| **UPI QR code does not appear on POS** | Go to **`Setup` → Step 2** and save a valid **Store UPI ID (`VPA`)** (e.g., `storename@upi`). |
| **Cannot see purchase rates / profit** | By compliance design (`purchase_rates:read`), wholesale rates, GRN costs, and Close Shop COGS/Profit are strictly visible only to **`OWNER`**. Sign in with your Owner account. |
| **Cannot upload Rx photo in H1/X modal** | Ensure file is `JPEG`, `PNG`, `WEBP`, or `PDF` and **under 5 MB**. |
| **"Daily closing already submitted (409)"** | Each IST date can only be closed once to protect cash reconciliation history. Change the **`IST Date`** picker to view another day. |
| **Return qty rejected as too high** | Return quantities are strictly capped at `sold − alreadyReturned` per line across all prior Credit Notes on that bill. |
| **Want to rename the store later?** | Just update **Store Name** in **`Setup` → Step 1** — all headers, navigation bars, browser titles, and new invoices update automatically. |
