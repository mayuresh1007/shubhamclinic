-- Sprint 5 additive, non-destructive migration:
-- 1. Add UploadPurpose enum and extend AuditAction enum
-- 2. Create uploaded_documents table (Rx photo & GRN scan metadata)
-- 3. Add prescriptionDocumentId on schedule_h1_register
-- 4. Create separate statutory schedule_x_register table
-- 5. Install PostgreSQL append-only immutability triggers

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'SCHEDULE_X_RECORD_CREATED';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'UploadPurpose') THEN
    CREATE TYPE "UploadPurpose" AS ENUM ('RX_H1', 'RX_X', 'GRN_SCAN', 'OTHER');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "uploaded_documents" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "purpose" "UploadPurpose" NOT NULL DEFAULT 'OTHER',
  "storageBackend" VARCHAR(24) NOT NULL DEFAULT 'LOCAL_DEV',
  "storageKey" TEXT NOT NULL,
  "originalFilename" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "uploadedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "uploaded_documents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "uploaded_documents_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "uploaded_documents_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "uploaded_documents_tenantId_purpose_createdAt_idx"
  ON "uploaded_documents"("tenantId", "purpose", "createdAt");

ALTER TABLE "schedule_h1_register"
  ADD COLUMN IF NOT EXISTS "prescriptionDocumentId" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'schedule_h1_register_prescriptionDocumentId_fkey'
  ) THEN
    ALTER TABLE "schedule_h1_register"
      ADD CONSTRAINT "schedule_h1_register_prescriptionDocumentId_fkey"
      FOREIGN KEY ("prescriptionDocumentId")
      REFERENCES "uploaded_documents"("id")
      ON DELETE SET NULL
      ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "schedule_x_register" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "salesInvoiceId" TEXT NOT NULL,
  "salesInvoiceItemId" TEXT NOT NULL,
  "medicineId" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "patientName" TEXT NOT NULL,
  "patientAge" INTEGER NOT NULL,
  "patientAddress" TEXT NOT NULL,
  "patientIdProofType" VARCHAR(40) NOT NULL,
  "patientIdProofLast4" VARCHAR(4) NOT NULL,
  "doctorName" TEXT NOT NULL,
  "doctorQualification" TEXT NOT NULL,
  "doctorRegNo" TEXT NOT NULL,
  "medicineName" TEXT NOT NULL,
  "batchNumber" TEXT NOT NULL,
  "dispensedQtyUnits" INTEGER NOT NULL,
  "duplicateRxRetained" BOOLEAN NOT NULL DEFAULT true,
  "dispensedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "prescriptionImageUrl" TEXT,
  "prescriptionDocumentId" TEXT,
  "recordedById" TEXT NOT NULL,
  "clientTxnId" TEXT,
  "syncStatus" "SyncStatus" NOT NULL DEFAULT 'SYNCED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "schedule_x_register_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "schedule_x_register_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "schedule_x_register_salesInvoiceId_fkey" FOREIGN KEY ("salesInvoiceId") REFERENCES "sales_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "schedule_x_register_salesInvoiceItemId_fkey" FOREIGN KEY ("salesInvoiceItemId") REFERENCES "sales_invoice_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "schedule_x_register_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "medicines"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "schedule_x_register_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "inventory_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "schedule_x_register_prescriptionDocumentId_fkey" FOREIGN KEY ("prescriptionDocumentId") REFERENCES "uploaded_documents"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "schedule_x_register_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "schedule_x_register_salesInvoiceItemId_key"
  ON "schedule_x_register"("salesInvoiceItemId");
CREATE UNIQUE INDEX IF NOT EXISTS "schedule_x_register_tenantId_clientTxnId_key"
  ON "schedule_x_register"("tenantId", "clientTxnId");
CREATE INDEX IF NOT EXISTS "schedule_x_register_tenantId_dispensedAt_idx"
  ON "schedule_x_register"("tenantId", "dispensedAt");
CREATE INDEX IF NOT EXISTS "schedule_x_register_tenantId_medicineName_idx"
  ON "schedule_x_register"("tenantId", "medicineName");

-- Database-level immutability triggers (append-only compliance guarantee)
CREATE OR REPLACE FUNCTION prevent_append_only_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only; % operations are prohibited.', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON "audit_logs";
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();

DROP TRIGGER IF EXISTS trg_schedule_h1_immutable ON "schedule_h1_register";
CREATE TRIGGER trg_schedule_h1_immutable
  BEFORE UPDATE OR DELETE ON "schedule_h1_register"
  FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();

DROP TRIGGER IF EXISTS trg_schedule_x_immutable ON "schedule_x_register";
CREATE TRIGGER trg_schedule_x_immutable
  BEFORE UPDATE OR DELETE ON "schedule_x_register"
  FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();

CREATE OR REPLACE FUNCTION prevent_finalized_invoice_delete()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD."isFinalized" = true THEN
    RAISE EXCEPTION 'Finalized sales invoice % cannot be deleted.', OLD."invoiceNumber";
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sales_invoices_no_delete ON "sales_invoices";
CREATE TRIGGER trg_sales_invoices_no_delete
  BEFORE DELETE ON "sales_invoices"
  FOR EACH ROW EXECUTE FUNCTION prevent_finalized_invoice_delete();
