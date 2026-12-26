-- Sprint 3 additive, non-destructive migration:
-- 1. Add discount, paidAmount, dueDate & sourceType columns on purchase_invoices
-- 2. Add trade discount, previous rate, rate variance % & margin % columns on purchase_invoice_items

ALTER TABLE "purchase_invoices"
  ADD COLUMN IF NOT EXISTS "tradeDiscountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "cashDiscountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "paidAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "dueDate" DATE,
  ADD COLUMN IF NOT EXISTS "sourceType" VARCHAR(20) NOT NULL DEFAULT 'GRN';

ALTER TABLE "purchase_invoice_items"
  ADD COLUMN IF NOT EXISTS "tradeDiscountPct" DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "discountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "previousLandedUnitCost" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "rateVariancePct" DECIMAL(6,2),
  ADD COLUMN IF NOT EXISTS "marginPct" DECIMAL(6,2);
