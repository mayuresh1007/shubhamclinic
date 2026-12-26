# Clinic & Medical Store Management Software

A multi-tenant **Clinic OPD, e-Prescription, Pharmacy POS, and Purchase GRN** web application built with **Next.js (App Router)**, **TypeScript**, **PostgreSQL**, and **Prisma ORM**, tailored for **Indian healthcare and pharmacy compliance** (Drugs & Cosmetics Rules **Rule 65**, **Schedule H / H1**, **GST 0%/5%/12%/18%**, **Entry 74** GST-exempt OPD receipts, and **DPDP** patient consent).

---

## Who Can Use This App?

This application is built for **combined Outpatient Clinics + Retail Medical Stores / Pharmacies** in India, as well as **independent OPD clinics** or **retail pharmacies** needing strict batch, tax, and prescription compliance.

It supports **6 role-based staff accounts (RBAC)** enforced at both the Next.js Edge middleware and server API boundary:

| Role | Who Uses It | Primary Workspace & Capabilities |
| :--- | :--- | :--- |
| **`DOCTOR`** | Consulting Physicians (`MBBS`, `MD`, etc.) | Manage OPD consultation queue, review allergy/chronic alerts, record vitals, apply diagnosis templates, build English/Marathi/Hindi e-Prescriptions, print A4/A5 Rx, send Rx directly to Pharmacy (`PENDING`), and audit Schedule H1 dispensations inside the Clinic workspace (`/clinic`, `/clinic/erx/[consultationId]`, `/clinic/h1-audit`). |
| **`RECEPTIONIST`** | Front-Desk & Billing Staff | Search patient/family profiles by 10-digit mobile number, register new patients with mandatory DPDP consent timestamps, issue walk-in/appointment tokens, collect GST-exempt Entry 74 consultation fees (`CASH`, `UPI`, `SPLIT`, `CREDIT`), and print A4/A5 OPD receipts (`/clinic`). |
| **`PHARMACIST`** | Counter Pharmacists | High-speed keyboard-first POS (`F2` search/barcode, `Enter` add, `F10` save & print), USB barcode scanning, live pull of pending Clinic OPD e-Rx, FEFO batch auto-selection, hard blocks on expired stock, loose-tablet pro-rata MRP billing, Schedule H1 checkout capture modal, and Rule 65 80mm thermal + A5 GST invoices (`/pharmacy`). |
| **`INVENTORY_MANAGER`** | Stock & Store Keepers | Enter distributor Purchase GRNs, log `10+1` free-scheme units, separate doctor samples (`isSample`) from GSTR-2B ITC, assign rack locations, and top up base-unit FEFO batch stock—with wholesale purchase costs/margins hidden (`/pharmacy/grn`). |
| **`ACCOUNTANT`** | Auditors & Finance Staff | Inspect the append-only statutory Schedule H1 Register (`/pharmacy/h1-register`), review GST splits (`CGST`/`SGST` vs. `IGST`) and round-offs, and verify audit logs without modifying finalized legal records. |
| **`OWNER`** | Clinic / Medical Store Owners | Full access across Clinic OPD, e-Rx, Pharmacy POS, GRN stock intake, H1 Register, and exclusive access to wholesale purchase rates and landed unit costs (`purchase_rates:read`). |

---

## Core Features

- **Multi-Tenant Isolation:** Every tenant-scoped database table and query scopes by `tenantId` from the verified HTTP-only HMAC session (`cm_session`).
- **Single-Store Setup, Dynamic Branding & Admin Controls:** Guided 4-step `/setup` wizard (`GSTIN`, DL `20`/`20B`/`21`/`21B`, prefixes, print format, UPI VPA, alert thresholds), single-source-of-truth branding (`src/lib/domain/store-brand.ts` + DB `Tenant.name` override), `/admin/staff` RBAC/session revocation (`tokenVersion++`), and `/admin/audit-logs` IST-timestamped viewer.
- **Indian Medicine Master & Global Catalog:** `/pharmacy/medicines` full CRUD (barcodes, HSN, configurable GST `0/5/12/18%`, `OTC`/`H`/`H1`/`X`, Min/Max, rack default, chronic refill flags, normalized salt keys) plus 100-item pre-loaded Indian reference catalog import (including Schedule X examples).
- **IST (`Asia/Kolkata`) Date Accuracy:** FEFO expiry blocking, OPD queue day bounds, FY rollover (April 1 `00:00 IST`), and audit logs all use `src/lib/domain/ist-date.ts`.
- **Opening Stock, Rack Audits & Expiry Radar:** `/pharmacy/opening-stock` (quick grid + CSV template/upload), `/pharmacy/stock-audit` (rack-by-rack counting sessions + append-only `stock_adjustments` ledger), and upgraded `/pharmacy/alerts` (live MRP vs. `OWNER`-only Purchase Cost valuation + 4-bucket `Expired`/`0–30d`/`31–60d`/`61–90d` radar + inline Quarantine/Write-Off).
- **Clinic OPD & Family Profiles:** Mobile-number family search, DPDP consent logging, sequential `UHID` & `OPD/YY-YY/xxxxx` Entry 74 GST-exempt receipts with exact-paisa Cash/UPI splits.
- **Smart e-Rx & Handoff:** Vitals capture, 4 one-click clinical diagnosis templates, trilingual (`EN` / `MR` / `HI`) dosage instructions, branded A4/A5 print view, and one-click **Send to Pharmacy**.
- **Keyboard-First Pharmacy POS:** `F2` / barcode scan / brand & salt search, live Clinic e-Rx pull (20-minute background polling + spinning manual refresh), FEFO auto-batch selection, hard block when `expiryDate <= today`, floored loose-tablet MRP caps, low-stock warnings, and `F10` checkout.
- **Purchase GRN, Suppliers & Stock Alerts:** Integer base-unit stock tracking, `10+1` free-scheme landed unit cost calculation, doctor sample ITC exclusion, intra/inter-state GST detection, in-app **+ Add Distributor / Edit** supplier management, and real-time **Stock Alerts** (`/pharmacy/alerts`) with navbar badges and 1-click GRN restock.
- **Interactive Guided Tour:** Role- and screen-aware `Step 1 → Next → Finish` onboarding walkthrough built into the top navbar.
- **Rule 65 & Schedule H1 Compliance:** Mandatory H1 patient & prescriber capture modal, append-only `schedule_h1_register` and `audit_logs`, and **80mm Thermal** + **A5 GST Tax Invoice** print views with DL Forms `20`, `20B`, `21`, `21B`.
- **Zero Float Math:** Stock stored as integer base units (`Int`); money computed in `BigInt` paise and stored as `Decimal(12, 2)`.

---

## Tech Stack

- **Framework:** Next.js 15 (`App Router`), React 19, TypeScript (strict mode)
- **Styling & Data:** Tailwind CSS v4, Shadcn-style UI primitives (`src/components/ui`), TanStack React Query, Lucide icons
- **Database:** PostgreSQL (works seamlessly with **Neon Postgres**) + Prisma 6
- **Validation & Testing:** Zod, Vitest

---

## Local Setup Guide

### 1. Prerequisites
- **Node.js 20+ (LTS)** and `npm`
- **PostgreSQL 15+** (recommended free cloud option: [Neon Postgres](https://neon.com))

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
```

Edit `.env`:
```env
# PostgreSQL connection string (Neon / local Postgres)
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/neondb?sslmode=require"

# Secret used to sign HMAC-SHA256 session cookies (minimum 32 random characters)
SESSION_SECRET="replace-with-a-cryptographically-random-32-plus-char-secret"

# Public URL of the app
APP_URL="http://localhost:3000"

# Optional: override default demo user password used by prisma/seed.ts
# SEED_DEMO_PASSWORD=""

# Optional: isolate Clinic and Medical Store onto separate hostnames/subdomains
# Leave unset to keep combined single-host mode (default: http://localhost:3000)
# CLINIC_HOSTS="clinic.yourdomain.in,clinic.localhost:3000"
# PHARMACY_HOSTS="medical.yourdomain.in,medical.localhost:3000"
```

To generate a secure random `SESSION_SECRET`:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 4. Set Up & Seed the Database
```bash
npm run db:generate
npm run db:migrate:deploy
npm run db:seed
```

The seed script creates:
- 1 demo tenant (**Bramhanath Care Clinic & Medicals** with Store GSTIN & DL Forms `20`/`20B`/`21`/`21B`)
- 6 RBAC staff accounts (1 per role)
- 2 distributors (intra-state Maharashtra & inter-state Gujarat)
- 50 realistic Indian medicines (OTC, Schedule H, Schedule H1; `0%`/`5%`/`12%`/`18%` GST; FEFO, expired, and doctor-sample batches)
- Sample patients, OPD consultations, prescriptions, a sample GRN, and a Rule 65 invoice

### 5. Run the App
```bash
# Development server (includes dev-only demo quick-fill login buttons)
npm run dev

# Or production build & start
npm run build
npm run start
```

Open **`http://localhost:3000/login`** in your browser.

---

## Staff Logins (Seeded)

`mayuresh@shivalay.in` and `shubham@shivalay.in` use password **`shivalay@123`** (other demo accounts default to `ChangeMe@2026!`).

| Role | Email | Default Workspace |
| :--- | :--- | :--- |
| `OWNER` *(default on `/login`)* | `mayuresh@shivalay.in` | `/clinic` |
| `DOCTOR` | `shubham@shivalay.in` | `/clinic` |
| `RECEPTIONIST` *(optional; hidden from `/login` quick-fill for single-doctor mode)* | `reception@aarogyacare.example` | `/clinic` |
| `PHARMACIST` | `pharmacist@aarogyacare.example` | `/pharmacy` |
| `INVENTORY_MANAGER` | `inventory@aarogyacare.example` | `/pharmacy/grn` |
| `ACCOUNTANT` | `accountant@aarogyacare.example` | `/pharmacy/h1-register` |

---

## Verification Commands

Run all three checks after making code changes:
```bash
npm run typecheck   # TypeScript strict check (tsc --noEmit)
npm test            # Vitest unit & RBAC test suite
npm run build       # Next.js production build
```

---

## Free MVP Deployment Options

- **Clinic PC / LAN + Neon Postgres (₹0):** Run `npm run build && npm run start` on the clinic counter PC pointed at Neon Postgres for zero cold starts and direct USB barcode scanner + 80mm thermal printer access.
- **GitHub + Vercel Hobby + Neon (Free Testing):** Push to a private GitHub repo and connect to Vercel Hobby with `DATABASE_URL`, `SESSION_SECRET`, and `APP_URL`. `vercel.json` automatically runs `npx prisma generate && npm run build` (and `package.json` includes `postinstall: prisma generate`). *(Note: Vercel Hobby is restricted to non-commercial/personal testing; use Netlify Free, Render Free + Neon, or a paid tier for commercial clinic rollouts.)*

---

## Further Documentation

- **[End-to-End Overview & Clinic Setup Guide](docs/SETUP_AND_OVERVIEW.md)**
- **[User Manual (Role-by-Role Workflows)](docs/USER_GUIDE.md)**
- **[Role Playbooks & Use-Case Gap Monitor](docs/ROLE_USE_CASES.md)**
- **[Technical Architecture & API Reference](docs/TECHNICAL_ARCHITECTURE.md)**
- **[Project Engineering Rules](AGENTS.md)**
