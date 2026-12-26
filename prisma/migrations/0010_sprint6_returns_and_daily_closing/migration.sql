-- Sprint 6 additive, non-destructive migration:
-- 1. Extend AuditAction with DAILY_CLOSING_SUBMITTED
-- 2. Add returnReason on sales_invoices & originalSalesInvoiceItemId on sales_invoice_items
-- 3. Create daily_closings table for 2-minute end-of-day reconciliation

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'DAILY_CLOSING_SUBMITTED';

ALTER TABLE "sales_invoices"
  ADD COLUMN IF NOT EXISTS "returnReason" TEXT;

ALTER TABLE "sales_invoice_items"
  ADD COLUMN IF NOT EXISTS "originalSalesInvoiceItemId" TEXT;

CREATE INDEX IF NOT EXISTS "sales_invoice_items_tenantId_originalSalesInvoiceItemId_idx"
  ON "sales_invoice_items"("tenantId", "originalSalesInvoiceItemId");

CREATE TABLE IF NOT EXISTS "daily_closings" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "closingDate" DATE NOT NULL,
  "expectedCash" DECIMAL(12,2) NOT NULL,
  "actualCash" DECIMAL(12,2) NOT NULL,
  "cashVariance" DECIMAL(12,2) NOT NULL,
  "expectedUpi" DECIMAL(12,2) NOT NULL,
  "expectedCard" DECIMAL(12,2) NOT NULL,
  "expectedCredit" DECIMAL(12,2) NOT NULL,
  "salesTotal" DECIMAL(12,2) NOT NULL,
  "returnsTotal" DECIMAL(12,2) NOT NULL,
  "invoiceCount" INTEGER NOT NULL DEFAULT 0,
  "returnCount" INTEGER NOT NULL DEFAULT 0,
  "cogsTotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "grossProfit" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "expensesAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "netProfit" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "expensesNote" TEXT,
  "pendingShortbookCount" INTEGER NOT NULL DEFAULT 0,
  "nearExpiryCount" INTEGER NOT NULL DEFAULT 0,
  "expiredCount" INTEGER NOT NULL DEFAULT 0,
  "refillsDueCount" INTEGER NOT NULL DEFAULT 0,
  "notes" TEXT,
  "closedById" TEXT NOT NULL,
  "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "daily_closings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "daily_closings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "daily_closings_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "daily_closings_tenantId_closingDate_key"
  ON "daily_closings"("tenantId", "closingDate");
CREATE INDEX IF NOT EXISTS "daily_closings_tenantId_closingDate_idx"
  ON "daily_closings"("tenantId", "closingDate");
