# Clinic & Medical Store Management Software — Technical Architecture

> **Maintained Document:** Any code change affecting database models, auth/RBAC, domain calculations, API contracts, or routes must update this document alongside [USER_GUIDE.md](./USER_GUIDE.md) and [ROLE_USE_CASES.md](./ROLE_USE_CASES.md) (see [AGENTS.md](../AGENTS.md)).

---

## 1. Tech Stack & Repository Layout

- **Framework:** Next.js 15 (`App Router`, React 19, TypeScript strict mode with `noUncheckedIndexedAccess: true`)
- **Styling / UI:** Tailwind CSS v4 + custom Shadcn-style UI primitives (`src/components/ui/*`), Lucide icons, TanStack React Query (`src/components/providers.tsx`, 2-minute `staleTime` across navigations)
- **Database & ORM:** PostgreSQL (Neon, `ap-southeast-1` Singapore) + Prisma 6 (`prisma/schema.prisma`) + `vercel.json` (`regions: ["sin1"]` co-located with Neon)
- **Validation:** Zod (`src/lib/validation/*`) enforced at every API route boundary
- **Testing:** Vitest (`vitest.config.ts`) — note: `package.json` uses a Rollup WASM override (`"rollup": "npm:@rollup/wasm-node@4.71.1"`) for Windows Application Control compatibility

```text
vercel.json                 # Pins Vercel Serverless Functions to sin1 (Singapore) and runs `npx prisma generate && npm run build`
prisma/
  schema.prisma             # 21 core multi-tenant tables + enums + DB append-only triggers
  seed.ts                   # Demo tenant, 6 RBAC users, 2 distributors, 50 medicines, batches & samples
  seed-data/medicines.ts    # 50 realistic Indian medicines (OTC/H/H1, 0/5/12/18% GST)
  migrations/               # 0001..0010 (Sprint 1..6 additive migrations incl. immutability triggers)
src/
  middleware.ts             # Edge HMAC session gate, host-based surface isolation (CLINIC/PHARMACY/COMBINED) & header injection
  app/
    page.tsx                # Session/surface-aware redirect or clean dual-portal chooser
    icon.svg                # App favicon
    login/page.tsx          # Surface-aware staff authentication UI (Server wrapper + client LoginForm)
    clinic/...              # Clinic OPD, Entry 74 Receipt print, Smart e-Rx & print, read-only H1 Audit (/clinic/h1-audit)
    pharmacy/...            # Pharmacy POS, Purchase GRN, Stock Alerts, H1 Register, 80mm/A5 invoice print
    api/...                 # 20 route handlers grouped under auth/, patients/, clinic/, pharmacy/
  components/
    auth/                   # login-form (surface-filtered branding & dev quick-fill)
    clinic/                 # clinic-nav (Clinic-only), opd-workspace, erx-builder, print-controls
    onboarding/             # guided-tour (role-, surface-, and route-aware walkthrough)
    pharmacy/               # pharmacy-nav (Medical Store-only + React Query alert badge), pos-workspace, returns-workspace, close-shop-workspace, compliance-registers-workspace, grn-workspace, alerts-workspace, distributor-modal, schedule-h1-modal, invoice-print-controls
    shared/                 # cross-app-switch (OWNER-only switcher, hidden on isolated hosts)
    ui/                     # badge (<span>), button, card, input, label
  lib/
    db.ts                   # Global singleton PrismaClient (@prisma/adapter-pg + pg, max 5, IPv4-first + c-ares fallback for Neon)
    auth/                   # password, session, edge-session, server-session (React cache()), request-surface, rbac, api-guard
    storage/                # document-storage (Neon Object Storage S3 PUT/GET + private .local-uploads/ fallback)
    domain/                 # app-surface, store-brand, tenant-brand-server, ist-date, salt-normalizer, upi, billing-math, fefo, invoice-number, opd-billing, erx-templates, tenant-display
    pharmacy/               # pos-domain, pos-payment, substitutes, rx-dispense, parked-bills, schedule-x, hsn-summary, sales-return, daily-closing, csv-export, grn-domain, inventory-alerts, stock-valuation, opening-stock-csv + __tests__/
    validation/             # admin, inventory, compliance, rx-handoff (shared itemsJson contract), clinic, pharmacy
```

---

## 2. Security, Multi-Tenancy & RBAC Architecture

### 2.1 Dual-Layer Session Authentication
1. **Password Hashing** ([password.ts](file:///d:/Ai/medical/src/lib/auth/password.ts)): `node:crypto` `scrypt` per-user salt stored as `scrypt$...` and verified via timing-safe comparison.
2. **Stateless Cookie + DB Revocation** ([session.ts](file:///d:/Ai/medical/src/lib/auth/session.ts), [edge-session.ts](file:///d:/Ai/medical/src/lib/auth/edge-session.ts), [server-session.ts](file:///d:/Ai/medical/src/lib/auth/server-session.ts)):
   - `POST /api/auth/login` sets an HTTP-only HMAC-SHA256 cookie `cm_session` (`12h` TTL) signed with `SESSION_SECRET` containing `{ userId, tenantId, role, tokenVersion, iat, exp }`.
   - **Edge Layer** ([middleware.ts](file:///d:/Ai/medical/src/middleware.ts)): Uses Web Crypto `HMAC-SHA256` (`verifySessionTokenEdge`) on `/clinic/:path*`, `/pharmacy/:path*`, `/api/clinic/:path*`, `/api/patients/:path*`, and `/api/pharmacy/:path*`, and resolves the active host surface (`CLINIC` / `PHARMACY` / `COMBINED` via `CLINIC_HOSTS` & `PHARMACY_HOSTS` in [app-surface.ts](file:///d:/Ai/medical/src/lib/domain/app-surface.ts)). Sets `x-app-surface`, rejects unauthenticated requests (`401` for API, `307 -> /login?next=...` for pages), blocks cross-surface paths/roles when dedicated hosts are configured, and attaches `x-verified-user-id`, `x-verified-tenant-id`, and `x-verified-role`.
   - **Module Boundary Isolation:** Clinic (`src/app/clinic`, `src/components/clinic`, `src/app/api/clinic`, `src/app/api/patients`) and Pharmacy (`src/app/pharmacy`, `src/components/pharmacy`, `src/app/api/pharmacy`) use separate nav shells (`ClinicNav` vs `PharmacyNav`), separate H1 views (`/clinic/h1-audit` read-only vs `/pharmacy/h1-register`), an isolated `OWNER`-only switcher (`CrossAppSwitch`, rendered only in `COMBINED` mode), and a Vitest boundary guard (`src/__tests__/module-boundaries.test.ts`). The persisted e-Rx handoff contract (`prescriptions.itemsJson`) is validated through `parseRxItemsJson` in [rx-handoff.ts](file:///d:/Ai/medical/src/lib/validation/rx-handoff.ts), and `DRAFT -> PENDING -> DISPENSED` transitions use atomic `updateMany` guards.
   - **Server/DB Layer** (`getVerifiedServerSession`): Re-verifies HMAC signature, fetches the user scoped to `payload.tenantId`, confirms `isActive: true` and `user.tokenVersion === payload.tokenVersion` (enabling immediate session revocation).

### 2.2 Server-Side RBAC & Tenant Isolation ([rbac.ts](file:///d:/Ai/medical/src/lib/auth/rbac.ts), [api-guard.ts](file:///d:/Ai/medical/src/lib/auth/api-guard.ts))
- Route handlers wrap logic in `withPermission(permission, handler)` or `withAnyPermission(permissions, handler)`.
- `tenantScope(where)` calls `scopeToTenant(session, where)`, forcibly overwriting `tenantId` with `session.tenantId` so request payloads can never spoof another tenant.
- **Permissions Matrix:**
  - `OWNER`: all 14 permissions (including `purchase_rates:read`, `tenant:manage`, `users:manage`)
  - `DOCTOR`: `patients:write`, `consultations:write`, `prescriptions:write`, `h1_register:read`
  - `RECEPTIONIST`: `patients:write`, `consultations:write`
  - `PHARMACIST`: `pos:bill`, `pos:return`, `h1_register:read`, `h1_register:write`
  - `INVENTORY_MANAGER`: `inventory:grn`, `inventory:adjust`, `h1_register:read`
  - `ACCOUNTANT`: `reports:gst`, `h1_register:read`, `audit_logs:read`
- `purchase_rates:read` is strictly `OWNER`-only (`src/app/api/pharmacy/grn/route.ts` masks financial cost columns for non-Owners; `/api/pharmacy/catalog` never queries or returns `purchaseRatePerStrip` / `landedUnitCost`).
- `maskPhone(phone)` masks patient mobile numbers in audit logs (`******2345`), returning `"NONE"` safely when a patient has no mobile number.

---

## 3. PostgreSQL & Prisma Data Model (21 Core Tables)

Defined in [schema.prisma](file:///d:/Ai/medical/prisma/schema.prisma). All tenant-scoped transactional/master tables include `tenantId` with leading composite indexes (`@@index([tenantId, ...])`), `Decimal(12, 2)` for currency, `Int` for base stock units, and `clientTxnId` + `syncStatus` (`SYNCED` / `PENDING` / `CONFLICT`) for offline sync readiness. Migrations `0009_sprint5_schedule_x_uploads_triggers` & `0010_sprint6_returns_and_daily_closing` add:
- **`uploaded_documents`** (`UploadedDocument`): Private Rx/GRN scan metadata (`storageBackend`, `storageKey`, `mimeType`, `sizeBytes`, `purpose`).
- **`schedule_x_register`** (`ScheduleXRecord`): Separate statutory Schedule X register with `patientIdProofType`, DPDP `patientIdProofLast4` (4 chars only), `duplicateRxRetained`, and optional `prescriptionDocumentId`.
- **`daily_closings`** (`DailyClosing`): Unique `(tenantId, closingDate)` IST end-of-day cash drawer reconciliation, sales/returns totals, expenses, and `OWNER`-gated COGS/gross/net profit.
- **Additive return columns:** `sales_invoices.returnReason` and `sales_invoice_items.originalSalesInvoiceItemId` (indexed).
- **Database Append-Only Triggers:** PostgreSQL triggers `trg_audit_logs_immutable`, `trg_schedule_h1_immutable`, `trg_schedule_x_immutable` (block `UPDATE`/`DELETE`), and `trg_sales_invoices_no_delete` (blocks `DELETE` on `isFinalized = true`).

1. **`tenants`** (`Tenant`): Clinic & store profile, `gstin`, `stateCode` (`27`), `drugLicense20`/`20B`/`21`/`21B`, fiscal prefixes (`INV`, `OPD`).
2. **`users`** (`User`): Staff accounts, `role`, `doctorQualification`, `medicalCouncilRegNo`, `tokenVersion`.
3. **`patients`** (`Patient`): `uhid`, demographics, nullable `phone` (optional via `noPhone` toggle), `familyGroupId` (indexed `@@index([tenantId, familyGroupId])`), `relationLabel`, `allergies[]`, `chronicConditions[]`, DPDP `consentGivenAt` & `consentVersion`.
4. **`consultations`** (`Consultation`): Token queue (`tokenNumber`, `queueType`, `queueStatus`), vitals/diagnosis, GST-exempt `consultationFee`, `cashAmount`, `upiAmount`, `paymentMode`, doctor & patient snapshots.
5. **`prescriptions`** (`Prescription`): `prescriptionNumber` (`RX/YY-YY/xxxxx`), `vitalsJson`, `diagnosis`, `instructionLanguage` (`EN`/`MR`/`HI`), `itemsJson`, `pharmacyHandoffStatus` (`DRAFT` → `PENDING` → `DISPENSED`), `sentToPharmacyAt`, `followUpDate`.
6. **`distributors`** (`Distributor`): Wholesale suppliers (`gstin`, `stateCode`, `drugLicenseNo`).
7. **`medicines`** (`Medicine`): Catalog with `skuCode`, `barcode`, `brandName`, `genericName`, `hsnCode`, `gstRate`, `scheduleType` (`OTC`/`H`/`H1`/`X`), `unitsPerStrip`.
8. **`inventory_batches`** (`InventoryBatch`): Base-unit stock (`initialUnits`, `availableUnits`), `expiryDate`, `mrpPerStrip`, `unitMrp`, `purchaseRatePerStrip`, `landedUnitCost`, `isSample`, `rackLocation`.
9. **`purchase_invoices`** (`PurchaseInvoice`): GRN headers (`grnNumber`, `supplierInvoiceNo`, `dueDate`, `isInterState`, `tradeDiscountAmount`, `cashDiscountAmount`, `paidAmount`, `sourceType`, GST totals).
10. **`purchase_invoice_items`** (`PurchaseInvoiceItem`): GRN lines (`paidUnits`, `freeUnits`, `isSample`, `totalInvoiceCost`, `tradeDiscountPct`, `discountAmount`, `landedUnitCost`, `previousLandedUnitCost`, `rateVariancePct`, `marginPct`, GST breakdown).
11. **`sales_invoices`** (`SalesInvoice`): Retail/B2B invoices (`invoiceNumber`, `fiscalYear`, `invoiceType`, GST totals, `roundOff`, `grandTotal`) + immutable Rule 65 snapshots (`snapshotStoreName`, `snapshotStoreGstin`, `snapshotDl20`..`21B`, patient & doctor snapshots).
12. **`sales_invoice_items`** (`SalesInvoiceItem`): Line items (`qtyUnits`, `isLoose`, `snapshotMedicineName`, `snapshotHsnCode`, `snapshotBatchNumber`, `snapshotExpiryDate`, `snapshotUnitsPerStrip`, `snapshotMrpPerStrip`, `unitMrp`, `unitBilledPrice`, GST breakdown).
13. **`schedule_h1_register`** (`ScheduleH1Record`): Append-only statutory H1 log with snapshot patient name/age/address, doctor name/qualification/reg no., medicine, batch, and dispensed base units.
14. **`audit_logs`** (`AuditLog`): Append-only audit trail (`AuditAction`, `entityType`, `entityId`, `beforeJson`, `afterJson`, `reason`).

---

## 4. Pure Domain Services & Math Rules

### 4.1 Exact-Paisa Financial Engine ([billing-math.ts](file:///d:/Ai/medical/src/lib/domain/billing-math.ts))
- All money math uses `BigInt` integer paise (`rupeesToPaise`, `paiseToRupees`, `divRoundHalfUp`); zero JS floating-point arithmetic.
- **Loose-Tablet MRP Cap:** `unitMrpPaise = stripMrpPaise / BigInt(unitsPerStrip)` (floored). `calculateGstInclusiveLine` throws if `billedLineGrossPaise > unitMrpPaise * BigInt(qtyUnits)`.
- **GST Back-Calculation (Rates `0 | 5 | 12 | 18`):** `taxablePaise = divRoundHalfUp(gross * 100n, BigInt(100 + rate))`; remainder splits equally into `cgstPaise + sgstPaise` (intra-state) or `igstPaise` (inter-state).
- **Round-Off Reconciliation:** `calculateInvoiceTotals` rounds raw gross total to the nearest ₹1 (`100n` paise), guaranteeing `taxablePaise + cgstPaise + sgstPaise + igstPaise + roundOffPaise === grandTotalPaise`.

### 4.2 FEFO & Hard Expiry Enforcement ([fefo.ts](file:///d:/Ai/medical/src/lib/domain/fefo.ts), [pos-domain.ts](file:///d:/Ai/medical/src/lib/pharmacy/pos-domain.ts))
- `isBatchExpired(expiryDate, today)` normalizes to UTC midnight and treats `expiryDate <= today` as expired.
- `selectFefoBatch` filters `isActive && !isSample && availableUnits > 0 && !isBatchExpired` and sorts ascending by `expiryDate`.
- `resolveBatchForSale` enforces FEFO auto-pick or validates explicit batch IDs via `assertBatchNotExpired` (`ExpiredBatchError`) and `InsufficientStockError`.
- `validateScheduleH1ForCheckout` parses H1 register entries using `scheduleH1CaptureSchema` and verifies every `scheduleType === "H1"` cart item has a matching patient + doctor registration entry.

### 4.3 GRN Free-Scheme & Sample ITC Engine ([grn-domain.ts](file:///d:/Ai/medical/src/lib/pharmacy/grn-domain.ts))
- `calculateGrnScheme` & `computeGrnLine` compute `totalReceivedUnits = paidUnits + freeUnits` and `landedUnitCostPaise = isSample ? 0n : divRoundHalfUp(totalInvoiceCostPaise, BigInt(totalReceivedUnits))`.
- Doctor samples (`isSample = true`) force taxable/GST to `0n` and set `eligibleForItc = false` for GSTR-2B exclusion.

### 4.4 OPD Billing, Document Numbering & e-Rx Templates
- [opd-billing.ts](file:///d:/Ai/medical/src/lib/domain/opd-billing.ts): Enforces GST-exempt Entry 74 consultation billing and `SPLIT` payment validation (`cashPaise + upiPaise === feePaise`).
- [invoice-number.ts](file:///d:/Ai/medical/src/lib/domain/invoice-number.ts): Indian fiscal year helper (`getIndianFiscalYear` rolling over April 1, e.g. `26-27`), `formatSequentialDocNumber(prefix, fy, seq)` (`INV/26-27/00001`, `OPD/26-27/00001`, `GRN/26-27/00001`, `RX/26-27/00001`), and collision-proof `extractTrailingSequence` / `getNextSequenceNumber` used across OPD tokens, e-Rx, POS invoices, GRNs, and patient `UHID`s.
- [inventory-alerts.ts](file:///d:/Ai/medical/src/lib/pharmacy/inventory-alerts.ts): Shared `computeSellableUnits`, `getMedicineStockStatus`, and `evaluateInventoryAlerts` (counting only non-expired, non-sample active batches for low/out-of-stock thresholds plus quarantine & near-expiry windows).
- [erx-templates.ts](file:///d:/Ai/medical/src/lib/domain/erx-templates.ts): `DIAGNOSIS_TEMPLATES`, `DOSAGE_FORM_PRESETS` (form-aware dose amounts, timings, and bottle/pack quantity defaults for `TABLET`, `CAPSULE`, `SYRUP`, `SUSPENSION`, `DROPS`, `CREAM`/`OINTMENT`/`GEL`, `INHALER`, `SPRAY`, `SACHET`, `INJECTION`), and `buildAllLanguageInstructions` (`EN`, `MR`, `HI`).

---

## 5. API Route Inventory

| Endpoint | Methods | Required Permission(s) | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/auth/login` | `POST` | Public | Verify password, issue `cm_session` cookie |
| `/api/auth/logout` | `POST` | Public | Clear `cm_session` cookie |
| `/api/auth/me` | `GET` | Authenticated | Return verified server session user |
| `/api/patients` | `POST` | `patients:write` | Register patient (`UHID-xxxx`, optional `noPhone`/`phone`, tenant-scoped `familyOfPatientId` linking & household auto-link, DPDP consent, audit log) |
| `/api/patients/search` | `GET` | `patients:write` | Search family profiles by `q` (phone, UHID, name) or `?familyOf=<id>` with automatic `familyGroupId` / shared-phone sibling expansion |
| `/api/clinic/queue` | `GET`, `POST` | `consultations:write` | List daily OPD visits + `unpaidSummary` (`?unpaidOnly=true` returns all cross-date `PENDING`/`PARTIAL` dues with exact-paisa `balanceDue`) / create token & Entry 74 billing |
| `/api/clinic/queue/[id]` | `PATCH` | `consultations:write` | Update queue status, `chiefComplaint`, `consultationFee`, or payment mode/split |
| `/api/clinic/medicines` | `GET` | `prescriptions:write` | Search medicine catalog for e-Rx builder |
| `/api/clinic/h1-audit` | `GET` | `h1_register:read` | Read-only Clinic Schedule H1 audit (`?scope=mine` filters to caller's `medicalCouncilRegNo`) |
| `/api/clinic/prescriptions` | `POST` | `prescriptions:write` | Save consultation diagnosis, vitals, draft e-Rx |
| `/api/clinic/prescriptions/[id]` | `GET` | `prescriptions:write` | Fetch single e-Rx by ID |
| `/api/clinic/prescriptions/[id]/send-to-pharmacy` | `POST` | `prescriptions:write` | Set `pharmacyHandoffStatus = 'PENDING'`, mark consult `COMPLETED` |
| `/api/pharmacy/catalog` | `GET` | `pos:bill \| inventory:grn \| inventory:adjust` | Search medicines (`q` or exact `barcode`), return batches, `stockStatus`, & `recommendedBatchId` |
| `/api/pharmacy/alerts` | `GET` | `pos:bill \| inventory:grn \| inventory:adjust \| reports:gst` | Evaluate low/out-of-stock (`sellableUnits <= reorderLevelUnits`) & expired/near-expiry batches (`?nearExpiryDays=90`) |
| `/api/pharmacy/pending-prescriptions` | `GET` | `pos:bill` | Pull Clinic `PENDING` / `PARTIAL` e-Rx queue resolved with FEFO batches & remaining units |
| `/api/pharmacy/substitutes` | `GET` | `pos:bill` | Exact `normalizedSaltKey` in-stock substitute finder (`marginPct` strictly gated on `purchase_rates:read`) |
| `/api/pharmacy/upi-config` | `GET` | `pos:bill` | Store UPI VPA & payee name for local dynamic `upi://pay` QR generation |
| `/api/pharmacy/invoices` | `GET`, `POST` | GET: `pos:bill \| reports:gst \| h1_register:read`; POST: `pos:bill` | List sales invoices & credit notes / atomic POS checkout (split amounts, `snapshotLandedUnitCost`, index-safe H1 & Schedule X rows, tenant-scoped `prescriptionDocumentId` check, `PARTIAL`/`DISPENSED` Rx update) |
| `/api/pharmacy/uploads` | `POST` | `pos:bill \| inventory:grn \| h1_register:write` | Private multipart upload (JPEG/PNG/WEBP/PDF, magic-byte check, 5 MB max) via Neon Object Storage or `.local-uploads/` fallback |
| `/api/pharmacy/uploads/[id]` | `GET` | `h1_register:read \| pos:bill \| inventory:grn` | Tenant-scoped authenticated streaming with `X-Content-Type-Options: nosniff` |
| `/api/pharmacy/returns/lookup` | `GET` | `pos:return \| pos:bill` | Search finalized `SALE` bills and compute remaining returnable units per line |
| `/api/pharmacy/returns` | `GET`, `POST` | GET: `pos:return \| reports:gst \| pos:bill`; POST: `pos:return` | List / issue sequential GST Credit Notes (`CN/YY-YY/xxxxx`), pro-rata GST reversal, atomic batch restoration, `INVOICE_RETURNED` audit |
| `/api/pharmacy/daily-closing` | `GET`, `POST` | `pos:bill \| tenant:manage \| reports:gst` | IST day-end reconciliation & tomorrow's actions; COGS/Gross/Net profit strictly gated on `purchase_rates:read`; `409` on duplicate closingDate |
| `/api/pharmacy/distributors` | `GET`, `POST` | GET: `inventory:grn \| reports:gst`; POST: `inventory:grn \| tenant:manage` | List tenant distributors (`?includeInactive=true` optional) / create supplier (`DISTRIBUTOR_CREATED` audit log) |
| `/api/pharmacy/distributors/[id]` | `PATCH` | `inventory:grn \| tenant:manage` | Edit supplier details or toggle `isActive` (`DISTRIBUTOR_UPDATED` audit log) |
| `/api/pharmacy/grn` | `GET`, `POST` | GET: `inventory:grn \| purchase_rates:read \| reports:gst`; POST: `inventory:grn` | List GRNs (cost/discount/margin fields gated on `purchase_rates:read`) / post GRN with weighted-avg batch cost & rate/margin checks |
| `/api/pharmacy/grn/last-rates` | `GET` | `purchase_rates:read` | `OWNER`-only latest non-sample landed unit costs + alert thresholds |
| `/api/pharmacy/samples` | `GET` | `inventory:grn \| reports:gst \| h1_register:read \| purchase_rates:read` | Doctor Sample batches (`isSample = true`) & sample GRN history (excluded from ITC) |
| `/api/pharmacy/h1-register` | `GET` | `h1_register:read` | Searchable, paginated statutory Schedule H1 register (default 3-yr IST window, `?format=csv` formula-safe export) |
| `/api/pharmacy/x-register` | `GET` | `h1_register:read` | Separate statutory Schedule X register (default 3-yr IST window, ID proof last-4, dup Rx flag, `?format=csv` export) |
| `/api/admin/settings` | `GET`, `PATCH` | `tenant:manage` | Read/update single-store setup, GSTIN, DL `20`/`20B`/`21`/`21B`, prefixes, print default, UPI VPA & alert thresholds |
| `/api/admin/staff` | `GET`, `POST` | `users:manage` | List/create staff accounts with `scrypt` hashed passwords |
| `/api/admin/staff/[id]` | `PATCH` | `users:manage` | Update staff role/profile, deactivate, reset password, or revoke sessions (`tokenVersion++`) |
| `/api/admin/audit-logs` | `GET` | `audit_logs:read` | Filter append-only `audit_logs` by action, entity type, and IST date range |
| `/api/pharmacy/medicines` | `GET`, `POST` | `inventory:grn \| inventory:adjust \| tenant:manage` | List/create tenant medicines or browse `?source=global` Indian reference catalog |
| `/api/pharmacy/medicines/[id]` | `PATCH` | `inventory:grn \| tenant:manage` | Edit medicine master attributes, recompute `normalizedSaltKey`, toggle `isActive` |
| `/api/pharmacy/medicines/import` | `POST` | `inventory:grn \| tenant:manage` | Bulk-import selected `global_medicine_catalog` rows into tenant `medicines` |
| `/api/pharmacy/opening-stock` | `POST` | `inventory:grn` | Bulk grid / validated CSV opening stock commit + `stock_adjustments` (`OPENING_STOCK`) |
| `/api/pharmacy/adjustments` | `GET`, `POST` | GET: `inventory:adjust \| inventory:grn \| reports:gst \| audit_logs:read`; POST: `inventory:adjust` | Append-only reason-coded stock adjustments & batch quarantine/release |
| `/api/pharmacy/stock-audit` | `GET`, `POST` | `inventory:adjust` | List rack list / sessions and start rack-by-rack physical count session |
| `/api/pharmacy/stock-audit/[id]` | `GET`, `PATCH` | `inventory:adjust` | Load audit lines, save draft counts, cancel, or complete & apply variances atomically |

---

## 6. Atomic Transaction Flows

### Pharmacy POS Checkout (`POST /api/pharmacy/invoices`)
1. Validate payload via `pharmacyPosCheckoutRequestSchema`; check idempotency on `clientTxnId`.
2. Inside `prisma.$transaction`:
   - Fetch `Tenant` Rule 65 headers + optional linked `Patient` / `Prescription` (tenant-scoped).
   - Resolve batches via `resolveBatchForSale` (FEFO or explicit), rejecting expired or insufficient-stock batches (`400`), tracking cumulative deductions if a batch appears in multiple lines.
   - Recompute authoritative MRP caps, GST splits, and round-off via `buildPosInvoiceCalculation` (never trusting client GST/MRP).
   - Enforce `validateScheduleH1ForCheckout` for all `H1` lines.
   - Atomically decrement `inventory_batches.availableUnits` using `updateMany` with `availableUnits: { gte: qtyUnits }`.
   - Create `SalesInvoice` + `SalesInvoiceItem[]` + `ScheduleH1Record[]`, mark linked `Prescription` as `DISPENSED`, and insert `AuditLog` entries.
   - Derive `snapshotPatientName` / `snapshotDoctorName` from linked `Patient`/`Prescription`, falling back to explicit inputs or `h1Entries[0]` when buyer was left as `"Walk-In Customer"`.

---

## 7. Verification Loop & Environment Notes

Before completing any code change, run:
1. `npm run typecheck` (`tsc --noEmit`)
2. `npm test` (`vitest run` — covers `src/__tests__/*` and `src/lib/pharmacy/__tests__/*`)
3. `npm run build` (`next build`)

Database commands (configured with `.env` / Neon Postgres):
- `npm run db:validate`, `npm run db:generate`, `npm run db:migrate:dev`, `npm run db:migrate:deploy`, `npm run db:seed` (`tsx --env-file=.env prisma/seed.ts`).
