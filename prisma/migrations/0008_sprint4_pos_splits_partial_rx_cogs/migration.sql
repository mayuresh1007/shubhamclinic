-- Sprint 4 additive, non-destructive migration:
-- 1. Add split payment amounts, paidAmount, paymentStatus & customerPhone on sales_invoices
-- 2. Add immutable snapshotLandedUnitCost on sales_invoice_items (for Owner net profit / COGS)
-- 3. Add dispensedQtyJson on prescriptions (tracks PENDING -> PARTIAL -> DISPENSED handoffs)

ALTER TABLE "sales_invoices"
  ADD COLUMN IF NOT EXISTS "cashAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "upiAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "cardAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "creditAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "paidAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'PAID',
  ADD COLUMN IF NOT EXISTS "customerPhone" TEXT,
  ADD COLUMN IF NOT EXISTS "snapshotPatientPhone" TEXT;

ALTER TABLE "sales_invoice_items"
  ADD COLUMN IF NOT EXISTS "snapshotLandedUnitCost" DECIMAL(12,2);

ALTER TABLE "prescriptions"
  ADD COLUMN IF NOT EXISTS "dispensedQtyJson" JSONB;
