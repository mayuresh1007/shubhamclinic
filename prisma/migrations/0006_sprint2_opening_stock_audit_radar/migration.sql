-- Sprint 2 additive, non-destructive migration:
-- 1. Extend AuditAction enum with OPENING_STOCK_IMPORTED & STOCK_AUDIT_COMPLETED
-- 2. Create StockAdjustmentReason & StockAuditStatus enums
-- 3. Add sourceDistributorId & quarantine columns on inventory_batches
-- 4. Create stock_audit_sessions, stock_audit_lines & stock_adjustments tables

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'OPENING_STOCK_IMPORTED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'STOCK_AUDIT_COMPLETED';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'StockAdjustmentReason') THEN
    CREATE TYPE "StockAdjustmentReason" AS ENUM (
      'OPENING_STOCK',
      'DAMAGE',
      'BREAKAGE',
      'EXPIRED_WRITEOFF',
      'AUDIT_SURPLUS',
      'AUDIT_SHORTAGE',
      'SAMPLE_ISSUE',
      'RECALL_QUARANTINE',
      'RETURN_TO_DISTRIBUTOR'
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'StockAuditStatus') THEN
    CREATE TYPE "StockAuditStatus" AS ENUM ('OPEN', 'COMPLETED', 'CANCELLED');
  END IF;
END $$;

ALTER TABLE "inventory_batches"
  ADD COLUMN IF NOT EXISTS "sourceDistributorId" TEXT,
  ADD COLUMN IF NOT EXISTS "isQuarantined" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "quarantineReason" TEXT,
  ADD COLUMN IF NOT EXISTS "quarantinedAt" TIMESTAMP(3);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'inventory_batches_sourceDistributorId_fkey'
  ) THEN
    ALTER TABLE "inventory_batches"
      ADD CONSTRAINT "inventory_batches_sourceDistributorId_fkey"
      FOREIGN KEY ("sourceDistributorId")
      REFERENCES "distributors"("id")
      ON DELETE SET NULL
      ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "inventory_batches_tenantId_sourceDistributorId_idx"
  ON "inventory_batches"("tenantId", "sourceDistributorId");
CREATE INDEX IF NOT EXISTS "inventory_batches_tenantId_rackLocation_idx"
  ON "inventory_batches"("tenantId", "rackLocation");

CREATE TABLE IF NOT EXISTS "stock_audit_sessions" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "auditNumber" TEXT NOT NULL,
  "rackFilter" TEXT NOT NULL DEFAULT 'ALL',
  "status" "StockAuditStatus" NOT NULL DEFAULT 'OPEN',
  "notes" TEXT,
  "createdById" TEXT NOT NULL,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "stock_audit_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "stock_audit_sessions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "stock_audit_sessions_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "stock_audit_sessions_tenantId_auditNumber_key"
  ON "stock_audit_sessions"("tenantId", "auditNumber");
CREATE INDEX IF NOT EXISTS "stock_audit_sessions_tenantId_status_createdAt_idx"
  ON "stock_audit_sessions"("tenantId", "status", "createdAt");

CREATE TABLE IF NOT EXISTS "stock_audit_lines" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "auditSessionId" TEXT NOT NULL,
  "medicineId" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "rackLocation" TEXT,
  "systemUnits" INTEGER NOT NULL,
  "countedUnits" INTEGER,
  "varianceUnits" INTEGER,
  "reasonCode" "StockAdjustmentReason",
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "stock_audit_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "stock_audit_lines_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "stock_audit_lines_auditSessionId_fkey" FOREIGN KEY ("auditSessionId") REFERENCES "stock_audit_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "stock_audit_lines_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "medicines"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "stock_audit_lines_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "inventory_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "stock_audit_lines_tenantId_auditSessionId_batchId_key"
  ON "stock_audit_lines"("tenantId", "auditSessionId", "batchId");
CREATE INDEX IF NOT EXISTS "stock_audit_lines_tenantId_auditSessionId_idx"
  ON "stock_audit_lines"("tenantId", "auditSessionId");

CREATE TABLE IF NOT EXISTS "stock_adjustments" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "medicineId" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "deltaUnits" INTEGER NOT NULL,
  "unitsBefore" INTEGER NOT NULL,
  "unitsAfter" INTEGER NOT NULL,
  "reasonCode" "StockAdjustmentReason" NOT NULL,
  "notes" TEXT,
  "auditSessionId" TEXT,
  "adjustedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "stock_adjustments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "stock_adjustments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "stock_adjustments_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "medicines"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "stock_adjustments_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "inventory_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "stock_adjustments_auditSessionId_fkey" FOREIGN KEY ("auditSessionId") REFERENCES "stock_audit_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "stock_adjustments_adjustedById_fkey" FOREIGN KEY ("adjustedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "stock_adjustments_tenantId_createdAt_idx"
  ON "stock_adjustments"("tenantId", "createdAt");
CREATE INDEX IF NOT EXISTS "stock_adjustments_tenantId_batchId_idx"
  ON "stock_adjustments"("tenantId", "batchId");
CREATE INDEX IF NOT EXISTS "stock_adjustments_tenantId_reasonCode_idx"
  ON "stock_adjustments"("tenantId", "reasonCode");
