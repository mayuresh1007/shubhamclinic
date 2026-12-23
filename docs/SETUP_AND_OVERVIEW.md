# Clinic & Medical Store Management Software — End-to-End Overview & Setup Guide

> **Reference Document:** Complete end-to-end feature map, role-by-role usage guide, compliance safeguards, and clinic/medical store setup checklist for future reference.
> For detailed click-by-click staff manuals see [USER_GUIDE.md](./USER_GUIDE.md). For database schema, math engine, and API contracts see [TECHNICAL_ARCHITECTURE.md](./TECHNICAL_ARCHITECTURE.md).

---

## 1. End-to-End Flow & Core Features

```text
[Front Desk / Reception]        [Doctor]                       [Pharmacist]
Search family by mobile   ->    Start consultation       ->    Pull PENDING e-Rx to cart
Register (DPDP consent)         Enter vitals & allergies       (or scan USB barcode / F2)
Issue Token + Entry 74          Use template / custom Dx       FEFO auto-batch (no expired)
Cash / UPI / Split fee          EN / MR / HI e-Rx Builder      Loose-tab MRP cap + GST split
Print A4/A5 OPD Receipt         Send to Pharmacy + Print       F10 -> H1 Modal -> 80mm/A5 Bill

[Inventory Manager / Owner]     [Accountant / Owner]
Distributor Purchase GRN  ->    Audit Schedule H1 Register (/pharmacy/h1-register)
10+1 free schemes & samples     Reconcile CGST/SGST/IGST & invoices (API)
Auto rack & FEFO stock top-up   Review append-only audit_logs (API)
```

### Main Modules & Routes

| Module | Route(s) | What It Does |
| :--- | :--- | :--- |
| **Login & Onboarding** | `/login` | HMAC-SHA256 HTTP-only cookie sessions (`cm_session`), database-backed revocation via `tokenVersion`, and automatic role-specific **Guided Tour** (`src/components/onboarding/guided-tour.tsx`). |
| **Clinic OPD & Family Profiles** | `/clinic`, `/clinic/receipts/[id]` | 10-digit mobile family lookup (multiple members under one phone), sequential `UHID`, mandatory DPDP consent (`DPDP-v1`), walk-in/appointment token queue (`WAITING` -> `IN_CONSULTATION` -> `COMPLETED`), GST-exempt **Entry 74** consultation billing (`CASH`, `UPI`, `SPLIT`, `CREDIT`), and A4/A5 printable receipts (`OPD/YY-YY/xxxxx`, `SAC 999312`). |
| **Smart e-Rx Builder & Handoff** | `/clinic/erx/[consultationId]`, `/clinic/erx/[consultationId]/print` | Allergy (red) & chronic-condition (amber) alert banners, vitals entry (BP, pulse, temp, SpO2, weight), 4 one-click diagnosis templates, trilingual instructions (**English / Marathi / Hindi**), A4/A5 letterhead print view, and one-click **Send to Pharmacy** (`DRAFT` -> `PENDING` -> `DISPENSED`). |
| **Keyboard-First Pharmacy POS** | `/pharmacy`, `/pharmacy/invoices/[id]/print` | Shortcuts (`F2` search/barcode, `ArrowUp`/`ArrowDown` navigate, `Enter` add, `F10` save & print), USB barcode scanner support, live **Pending Clinic e-Rx** pull (polls every 20 minutes + spinning manual refresh), **FEFO** auto-batch selection, hard block on expired stock, doctor-sample exclusion, low-stock badges, loose-tablet pro-rata MRP floor cap, automatic **Schedule H1 capture modal**, and **Rule 65** printable **80mm Thermal** + **A5 GST Tax Invoice** (GSTIN, DL Forms `20`/`20B`/`21`/`21B`, HSN, batch, expiry, CGST/SGST or IGST, round-off). |
| **Purchase GRN & Distributors** | `/pharmacy/grn` | Receives distributor invoices with integer **paid + free scheme units** (e.g., `10+1`), auto-detects intra-state (`CGST+SGST`) vs inter-state (`IGST`), separates **doctor samples** (`isSample`, Rs. 0 cost, excluded from GSTR-2B ITC), provides in-app **+ Add Distributor / Edit** modal, assigns rack locations, and computes landed unit cost internally. |
| **Low-Stock & Expiry Alerts** | `/pharmacy/alerts` | Evaluates sellable non-expired non-sample stock against `reorderLevelUnits`, flags expired quarantine & near-expiry batches (`30`–`180` day windows), displays live navbar notification badges, and offers 1-click **Restock in GRN**. |
| **Schedule H1 Register** | `/pharmacy/h1-register` | Append-only chronological statutory register linking directly to each finalized Rule 65 invoice. |

---

## 2. Which Feature Is for Whom (RBAC Matrix)

RBAC is enforced server-side in Edge middleware (`src/middleware.ts`) and API guards (`src/lib/auth/rbac.ts`, `src/lib/auth/api-guard.ts`):

| Feature / Capability | `OWNER` | `DOCTOR` | `RECEPTIONIST` | `PHARMACIST` | `INVENTORY_MANAGER` | `ACCOUNTANT` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Patient Search & DPDP Registration | Yes | Yes | Yes | — | — | — |
| OPD Token Queue & Entry 74 Billing | Yes | Yes | Yes | — | — | — |
| Smart e-Rx Builder & Send to Pharmacy | Yes | Yes | — | — | — | — |
| Pharmacy POS Counter & Rule 65 Print | Yes | — | — | Yes | — | — |
| Schedule H1 Register Write (POS Gate) | Yes | — | — | Yes | — | — |
| Schedule H1 Register Read (`/pharmacy/h1-register`) | Yes | Yes | — | Yes | Yes | Yes |
| Purchase GRN Stock Intake (`/pharmacy/grn`) | Yes | — | — | — | Yes | — |
| View Wholesale Purchase Rates / Landed Costs | **Yes** | — | — | — | — | — |
| GST Reports & Audit Logs (API) | Yes | — | — | — | — | Yes |

---

## 3. Each User & How to Use It

Default demo password in [prisma/seed.ts](../prisma/seed.ts): `ChangeMe@2026!` (override via `SEED_DEMO_PASSWORD` before seeding any real system).

### 1. `RECEPTIONIST` (`reception@aarogyacare.example` -> `/clinic`)
- Search existing patients/families by 10-digit mobile number, UHID, or full name.
- Register new patients or family members with relation label, allergies, chronic conditions, and mandatory **DPDP consent** checkbox.
- Select doctor, visit type (`Walk-in` or `Appointment`), chief complaint, GST-exempt consultation fee, and payment mode (`Cash`, `UPI`, exact `Split`, or `Credit`).
- Issue token and print A4/A5 **Entry 74** receipt (`/clinic/receipts/[id]`).
- *Restricted:* Cannot access e-Rx Builder, H1 Register, Pharmacy POS, or Purchase GRN.

### 2. `DOCTOR` (`shubham@shivalay.in`, password: `shivalay@123` -> `/clinic`)
- Filter today's OPD token queue, click **Start Consult**, then open **e-Rx Builder**.
- Review red allergy and amber chronic-condition alerts; enter patient vitals.
- Apply one of the 4 quick diagnosis templates or enter custom diagnosis, notes, and follow-up date.
- Choose instruction language (`EN` / `MR` / `HI`), add medicines with dosage pattern (`1-0-0`, `0-0-1`, `1-0-1`, `1-1-1`, `1-1-1-1`, `SOS`), meal timing, duration, and exact integer qty units.
- Print A4/A5 letterhead Rx and click **Send to Pharmacy** (marks consultation `COMPLETED` and sets prescription to `PENDING` for the pharmacy counter).
- Can inspect `/pharmacy/h1-register` to verify Schedule H1 dispensations under their registration number.
- *Restricted:* Cannot access Pharmacy POS, Purchase GRN, or wholesale purchase rates.

### 3. `PHARMACIST` (`pharmacist@aarogyacare.example` -> `/pharmacy`)
- **Clinic Rx flow:** Click **Pull to Cart** on a `PENDING` e-Rx card — FEFO batches, patient details, and prescriber credentials bind automatically.
- **Walk-in / barcode flow:** Press `F2`, scan a USB barcode or search brand/salt/SKU, press `Enter`.
- Set exact integer loose tablet units (or click `+<unitsPerStrip>` for a full strip). Expired (`[EXPIRED BLOCKED]`) and doctor sample (`[SAMPLE]`) batches are hard-blocked.
- Select payment mode (`Cash`, `UPI`, `Card`, `Split`, `Credit`), optional B2B Customer GSTIN, and inter-state supply checkbox (toggles `CGST+SGST` vs `IGST`).
- Press `F10`: if any `H1` drug is in the cart, complete the mandatory **Schedule H1 Modal** (patient name/age/address + doctor name/qualification/reg no.) and confirm.
- Print **80mm Thermal** or **A5 GST Tax Invoice** (`/pharmacy/invoices/[id]/print`).
- *Restricted:* Cannot access Clinic OPD, e-Rx authoring, Purchase GRN, or wholesale purchase rates.

### 4. `INVENTORY_MANAGER` (`inventory@aarogyacare.example` -> `/pharmacy/grn`)
- Select distributor (state code comparison auto-detects intra-state vs inter-state GST).
- Enter supplier invoice number, invoice date, and payment status.
- Add medicine lines with batch number, future expiry date, **paid units**, **free scheme units** (e.g., `10+1`), invoice cost, MRP/strip, GST %, and rack location.
- Check **Doctor Sample Batch** for free physician samples (locks cost to Rs. 0 and excludes from GSTR-2B ITC).
- Click **Post GRN & Update Batch Stock** to create/increment live FEFO batches.
- *Restricted:* Cannot access Clinic OPD, Pharmacy POS, or wholesale cost/margin totals in recent GRNs (`purchase_rates:read` is `OWNER`-only).

### 5. `ACCOUNTANT` (`accountant@aarogyacare.example` -> `/pharmacy/h1-register`)
- Review the append-only statutory Schedule H1 Register chronologically and click any invoice link (`INV/26-27/xxxxx`) to inspect the original Rule 65 copy.
- Reconcile GST splits (`CGST`/`SGST`/`IGST`), round-offs, GRN ITC exclusions, and audit logs via API endpoints (`/api/pharmacy/invoices`, `/api/pharmacy/grn`).
- *Restricted:* Cannot register patients, author e-Rx, create POS sales, post GRNs, or modify/delete finalized records.

### 6. `OWNER` (`mayuresh@shivalay.in`, password: `shivalay@123`, default on `/login` -> `/clinic`)
- Full access across all screens and all 14 RBAC permissions (Clinic OPD, e-Rx, Pharmacy POS, Purchase GRN, H1 Register).
- **Exclusive access** to wholesale purchase rates, landed unit costs (`10+1` scheme savings), taxable values, GST totals, and GRN grand totals (`purchase_rates:read`).

---

## 4. Built-In Compliance & Data Safety Invariants

- **Zero Float Money or Stock Math:** Inventory quantities are stored as integer base units (`Int`); money is computed in `BigInt` paise (`src/lib/domain/billing-math.ts`) and stored as `Decimal(12, 2)`.
- **Multi-Tenant Isolation:** Every table and query is scoped by `tenantId` from the verified session — never from request payloads.
- **Append-Only Legal Trail:** Finalized sales invoices, `schedule_h1_register`, and `audit_logs` are never hard-deleted. Mobile numbers in `audit_logs` are masked (`******2345`).
- **Rule 65 & Entry 74 Separation:** OPD consultation fees remain 0% GST-exempt receipts; pharmacy bills store immutable snapshots of store GSTIN, DL Forms (`20`/`20B`/`21`/`21B`), batch, expiry, and MRP.
- **Loose-Tablet MRP Protection:** Unit MRP is floored (`floor(stripMrp / unitsPerStrip)`) so loose sales never overcharge past pro-rata strip MRP.
- **Hard Expiry Enforcement:** Batches with `expiryDate <= today` are blocked in both UI dropdowns and server checkout APIs.

---

## 5. How to Set Up on a Real Clinic & Medical Store System

### Step A: Software & Database Setup
1. **Prerequisites:** Node.js 20+ (LTS), `npm`, and PostgreSQL 15+ (local PostgreSQL or [Neon Postgres](https://neon.com)).
2. **Install dependencies & configure `.env`** (copied from [`.env.example`](../.env.example)):
   ```bash
   npm install
   cp .env.example .env
   ```
   Fill in:
   - `DATABASE_URL` — PostgreSQL connection string
   - `SESSION_SECRET` — random 32+ character secret:
     ```bash
     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     ```
   - `APP_URL` — `http://localhost:3000` (or your LAN IP / HTTPS domain)
   - `SEED_DEMO_PASSWORD` — strong initial password before running the seed
3. **Run schema migrations & seed:**
   ```bash
   npm run db:generate
   npm run db:migrate:deploy
   npm run db:seed
   ```
4. **Start the application:**
   - Development / demo testing (includes one-click quick-fill buttons on `/login`):
     ```bash
     npm run dev
     ```
   - Production / live clinic counter (hides demo quick-fill buttons):
     ```bash
     npm run build
     npm run start
     ```
   Open `http://localhost:3000/login`.

### Step B: Customize Data for Your Clinic & Medical Store
Currently, initial tenant/staff/distributor/catalog setup is done through [prisma/seed.ts](../prisma/seed.ts) and [prisma/seed-data/medicines.ts](../prisma/seed-data/medicines.ts) (rather than Admin Settings UI pages):

1. **Store / Clinic Identity (`DEMO_TENANT_SEED` in `prisma/seed-data/medicines.ts`):**
   - Replace `name`, `legalName`, `gstin`, 2-digit `stateCode`, `drugLicense20`, `drugLicense20B`, `drugLicense21`, `drugLicense21B`, `address`, `city`, `pincode`, `phone`, `email`, `currentFiscalYear`, `invoicePrefix`, and `opdPrefix`.
2. **Staff Accounts (`userSpecs` in `prisma/seed.ts`):**
   - Replace demo emails, full names, phones, roles, and doctors' `doctorQualification` & `medicalCouncilRegNo`.
   - Set a strong `SEED_DEMO_PASSWORD` before first seeding. *(Note: `prisma.user.upsert`'s `update` block does not overwrite `passwordHash` for existing users — update hashes directly if rotating existing seeded passwords.)*
3. **Distributors (`distributors` in `prisma/seed.ts`):**
   - Replace with your real wholesale suppliers (`gstin`, `stateCode` used for intra- vs inter-state GST detection, `drugLicenseNo`).
4. **Medicine Catalog & Opening Stock (`SEED_MEDICINES` in `prisma/seed-data/medicines.ts`):**
   - Load your real SKUs, barcodes, HSN codes, GST rates (`0`, `5`, `12`, `18`), schedule types (`OTC`, `H`, `H1`, `X`), pack sizes (`unitsPerStrip`), and rack locations.
   - Receive live opening batch quantities through `/pharmacy/grn`.
   - Remove the demo expired batch (`EXP-001-OLD`) and demo doctor sample (`SMP-PAN40-01`) before going live.

### Step C: Counter Hardware & Deployment Topology
- **Recommended Clinic Setup (Host PC / LAN + Neon Postgres):**
  - Run `npm run build && npm run start` on the main counter PC connected to Neon Postgres (or local Postgres with regular backups).
  - Connect Reception, Doctor Cabin, and Pharmacy counters over clinic Wi-Fi/LAN to `http://<HOST-PC-IP>:3000` (update `APP_URL` and restrict port `3000` to the local network).
  - **USB Barcode Scanner:** Configure in plug-and-play keyboard-wedge mode with an `Enter` suffix. Press `F2` in `/pharmacy` and scan directly.
  - **80mm Thermal Printer (Pharmacy) & A4/A5 Printer (Clinic):** Print via the browser from `/pharmacy/invoices/[id]/print` (`80mm Thermal` or `A5 GST Tax Invoice`), `/clinic/receipts/[id]`, and `/clinic/erx/[id]/print`. Set browser print margins to **None / Minimum** and turn off headers/footers.
- **Cloud Setup (Optional):**
  - Deploy to a Node.js host (Render, Netlify, or a commercial-tier Vercel plan) connected to Neon Postgres with `DATABASE_URL`, `SESSION_SECRET`, and `APP_URL`.

### Step D: Current Scope Notes Before Go-Live
For the full role-by-role use-case status & gap tracker, see [ROLE_USE_CASES.md](./ROLE_USE_CASES.md). The following capabilities currently exist only at the schema/API/permission layer and do **not** yet have standalone UI pages:
- Tenant settings, Staff User management, and Medicine master CRUD screens *(Distributors can already be created/edited in `/pharmacy/grn`)*
- Sales return / credit note UI (`pos:return` permission is defined) and Stock Adjustment UI (`inventory:adjust`)
- Dedicated GST export (`GSTR-1` / `GSTR-2B`) and `audit_logs` viewer UI
