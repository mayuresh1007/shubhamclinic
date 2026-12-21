# Clinic & Medical Store Management Software — Project Rules

## Tech Stack

- Framework: Next.js (App Router) + React + TypeScript (strict mode)
- Styling/UI: Tailwind CSS + Shadcn UI + TanStack Table + React Query
- Database: PostgreSQL + Prisma ORM
- Validation: Zod on all API routes and server actions
- Testing: Vitest (unit/domain logic) + Playwright (critical flows)

## Non-Negotiable Architecture Invariants

1. **Multi-Tenant Isolation:** Every database table (except global catalogs) must include `tenantId`. Every query, update, and delete MUST scope by `tenantId` from the verified session—never trust `tenantId` from request payloads.
2. **RBAC Enforcement:** Check user role (`OWNER`, `DOCTOR`, `RECEPTIONIST`, `PHARMACIST`, `INVENTORY_MANAGER`, `ACCOUNTANT`) at the server/API boundary, never only in the UI.
3. **No Float Money or Stock Math:** Store all inventory quantities as **integers in base units** (e.g., individual tablets/capsules/bottles), never floating-point strips. Store money in **paise (integers)** or `Prisma.Decimal(12, 2)`—never JavaScript floats for GST/MRP math.
4. **Append-Only Audit Trail:** Every invoice creation, return, stock adjustment, and Schedule H1 edit must write an entry to `audit_logs`. Never hard-delete finalized invoices or H1 records.
5. **Keyboard-First POS:** All pharmacy billing screens must support keyboard shortcuts (`F2` search, `Enter` add, `F10` save & print) and USB barcode scanner input.

## Verification Loop (Mandatory Before Finishing Any Task)

After every code change, run:

1. `npm run typecheck`
2. `npm test`
3. `npm run build`
   Fix all errors before reporting completion.

## Documentation Maintenance (Mandatory On Feature/Schema/API Changes)

Keep project documentation synchronized with code on every change:

- **[README.md](README.md):** Update whenever setup steps, environment variables, scripts, or RBAC role summaries change.
- **[docs/USER_GUIDE.md](docs/USER_GUIDE.md):** Update whenever UI screens, RBAC roles/logins, keyboard shortcuts, print formats, or user workflows change.
- **[docs/TECHNICAL_ARCHITECTURE.md](docs/TECHNICAL_ARCHITECTURE.md):** Update whenever Prisma models/migrations, auth/RBAC rules, domain calculation logic, Zod schemas, or API routes (`src/app/api/**`) are added or modified.
