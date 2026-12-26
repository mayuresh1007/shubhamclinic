-- Sprint 1 additive, non-destructive migration:
-- 1. Extend AuditAction enum for store setup, staff management, medicine CRUD & OPD payment updates
-- 2. Add single-store setup, UPI QR, print preference, alert thresholds & sequence counters on tenants
-- 3. Add Min/Max, rack default, normalizedSaltKey, chronic flags & global catalog link on medicines
-- 4. Create global_medicine_catalog (pre-loaded Indian reference catalog, no tenantId)

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'CONSULTATION_PAYMENT_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'USER_CREATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'USER_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'TENANT_SETTINGS_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'MEDICINE_CREATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'MEDICINE_UPDATED';

ALTER TABLE "tenants"
  ADD COLUMN IF NOT EXISTS "debitNotePrefix" VARCHAR(10) NOT NULL DEFAULT 'DN',
  ADD COLUMN IF NOT EXISTS "creditNotePrefix" VARCHAR(10) NOT NULL DEFAULT 'CN',
  ADD COLUMN IF NOT EXISTS "poPrefix" VARCHAR(10) NOT NULL DEFAULT 'PO',
  ADD COLUMN IF NOT EXISTS "lastDebitNoteSeq" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lastCreditNoteSeq" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lastPoSeq" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lastGrnSeq" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lastRxSeq" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "setupCompletedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "upiVpa" TEXT,
  ADD COLUMN IF NOT EXISTS "upiPayeeName" TEXT,
  ADD COLUMN IF NOT EXISTS "defaultPrintFormat" VARCHAR(20) NOT NULL DEFAULT 'THERMAL_80MM',
  ADD COLUMN IF NOT EXISTS "defaultOpdFee" DECIMAL(12,2) NOT NULL DEFAULT 100.00,
  ADD COLUMN IF NOT EXISTS "lowMarginThresholdPct" DECIMAL(5,2) NOT NULL DEFAULT 10.00,
  ADD COLUMN IF NOT EXISTS "rateHikeAlertPct" DECIMAL(5,2) NOT NULL DEFAULT 5.00,
  ADD COLUMN IF NOT EXISTS "nearExpiryAlertDays" INTEGER NOT NULL DEFAULT 90;

CREATE TABLE IF NOT EXISTS "global_medicine_catalog" (
  "id" TEXT NOT NULL,
  "catalogCode" TEXT NOT NULL,
  "brandName" TEXT NOT NULL,
  "genericName" TEXT NOT NULL,
  "normalizedSaltKey" TEXT NOT NULL,
  "manufacturer" TEXT NOT NULL,
  "composition" TEXT NOT NULL,
  "hsnCode" VARCHAR(8) NOT NULL,
  "gstRate" DECIMAL(5,2) NOT NULL,
  "scheduleType" "ScheduleType" NOT NULL DEFAULT 'OTC',
  "dosageForm" "DosageForm" NOT NULL,
  "packLabel" TEXT NOT NULL,
  "unitsPerStrip" INTEGER NOT NULL,
  "barcode" TEXT,
  "isChronic" BOOLEAN NOT NULL DEFAULT false,
  "defaultRefillDays" INTEGER,
  "sourceVersion" TEXT NOT NULL DEFAULT 'IN-v1',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "global_medicine_catalog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "global_medicine_catalog_catalogCode_key"
  ON "global_medicine_catalog"("catalogCode");
CREATE INDEX IF NOT EXISTS "global_medicine_catalog_brandName_idx"
  ON "global_medicine_catalog"("brandName");
CREATE INDEX IF NOT EXISTS "global_medicine_catalog_normalizedSaltKey_idx"
  ON "global_medicine_catalog"("normalizedSaltKey");
CREATE INDEX IF NOT EXISTS "global_medicine_catalog_scheduleType_idx"
  ON "global_medicine_catalog"("scheduleType");

ALTER TABLE "medicines"
  ADD COLUMN IF NOT EXISTS "maxStockLevelUnits" INTEGER,
  ADD COLUMN IF NOT EXISTS "defaultRackLocation" TEXT,
  ADD COLUMN IF NOT EXISTS "normalizedSaltKey" TEXT,
  ADD COLUMN IF NOT EXISTS "isChronic" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "defaultRefillDays" INTEGER,
  ADD COLUMN IF NOT EXISTS "globalCatalogId" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'medicines_globalCatalogId_fkey'
  ) THEN
    ALTER TABLE "medicines"
      ADD CONSTRAINT "medicines_globalCatalogId_fkey"
      FOREIGN KEY ("globalCatalogId")
      REFERENCES "global_medicine_catalog"("id")
      ON DELETE SET NULL
      ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "medicines_tenantId_normalizedSaltKey_idx"
  ON "medicines"("tenantId", "normalizedSaltKey");
