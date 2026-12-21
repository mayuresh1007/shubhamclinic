---
trigger: glob
globs: "prisma/**"
description: "Apply whenever editing Prisma schemas, migrations, or seed scripts."
---

# Database & Migration Rules

1. Never drop or destructively rename columns in existing migrations; use additive changes.
2. Every tenant-scoped table must have an index starting with `tenantId` (e.g., `@@index([tenantId, createdAt])`).
3. Use `Decimal(12, 2)` for monetary columns and `Int` for base-unit stock quantities.
4. Preserve snapshot columns on `sales_invoices` and `schedule_h1_register` (doctor name/reg no., medicine name, MRP) so historical legal records never mutate if master data is edited later.
