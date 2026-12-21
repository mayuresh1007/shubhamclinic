-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('OWNER', 'DOCTOR', 'RECEPTIONIST', 'PHARMACIST', 'INVENTORY_MANAGER', 'ACCOUNTANT');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE', 'OTHER');

-- CreateEnum
CREATE TYPE "ScheduleType" AS ENUM ('OTC', 'H', 'H1', 'X');

-- CreateEnum
CREATE TYPE "DosageForm" AS ENUM ('TABLET', 'CAPSULE', 'SYRUP', 'SUSPENSION', 'INJECTION', 'DROPS', 'CREAM', 'OINTMENT', 'GEL', 'INHALER', 'SACHET', 'SPRAY', 'DEVICE', 'CONSUMABLE');

-- CreateEnum
CREATE TYPE "PaymentMode" AS ENUM ('CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CREDIT', 'SPLIT');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PAID', 'PARTIAL', 'PENDING', 'REFUNDED');

-- CreateEnum
CREATE TYPE "PrescriptionStatus" AS ENUM ('PENDING', 'PARTIAL', 'DISPENSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InvoiceType" AS ENUM ('SALE', 'RETURN');

-- CreateEnum
CREATE TYPE "SyncStatus" AS ENUM ('SYNCED', 'PENDING', 'CONFLICT');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('INVOICE_CREATED', 'INVOICE_RETURNED', 'STOCK_ADJUSTED', 'BATCH_CREATED', 'GRN_POSTED', 'CONSULTATION_CREATED', 'PRESCRIPTION_CREATED', 'PATIENT_CREATED', 'H1_RECORD_CREATED', 'H1_RECORD_UPDATED', 'USER_ROLE_CHANGED', 'USER_REVOKED');

-- CreateTable
CREATE TABLE "tenants" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "legalName" TEXT NOT NULL,
    "gstin" TEXT NOT NULL,
    "stateCode" VARCHAR(2) NOT NULL,
    "drugLicense20" TEXT NOT NULL,
    "drugLicense20B" TEXT NOT NULL,
    "drugLicense21" TEXT NOT NULL,
    "drugLicense21B" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "pincode" VARCHAR(10) NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "currentFiscalYear" VARCHAR(5) NOT NULL DEFAULT '26-27',
    "invoicePrefix" VARCHAR(10) NOT NULL DEFAULT 'INV',
    "opdPrefix" VARCHAR(10) NOT NULL DEFAULT 'OPD',
    "lastInvoiceSeq" INTEGER NOT NULL DEFAULT 0,
    "lastOpdSeq" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "phone" TEXT,
    "doctorQualification" TEXT,
    "medicalCouncilRegNo" TEXT,
    "tokenVersion" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patients" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "uhid" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "age" INTEGER NOT NULL,
    "gender" "Gender" NOT NULL,
    "phone" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "consentGivenAt" TIMESTAMP(3) NOT NULL,
    "consentVersion" TEXT NOT NULL DEFAULT 'DPDP-v1',
    "clientTxnId" TEXT,
    "syncStatus" "SyncStatus" NOT NULL DEFAULT 'SYNCED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consultations" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "receiptNumber" TEXT NOT NULL,
    "fiscalYear" VARCHAR(5) NOT NULL,
    "patientId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "visitDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "chiefComplaint" TEXT NOT NULL,
    "diagnosis" TEXT,
    "consultationFee" DECIMAL(12,2) NOT NULL,
    "paymentMode" "PaymentMode" NOT NULL DEFAULT 'CASH',
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'PAID',
    "snapshotDoctorName" TEXT NOT NULL,
    "snapshotDoctorQualification" TEXT,
    "snapshotDoctorRegNo" TEXT,
    "snapshotPatientName" TEXT NOT NULL,
    "clientTxnId" TEXT,
    "syncStatus" "SyncStatus" NOT NULL DEFAULT 'SYNCED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "consultations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prescriptions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "prescriptionNumber" TEXT NOT NULL,
    "consultationId" TEXT,
    "patientId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "notes" TEXT,
    "imageUrl" TEXT,
    "status" "PrescriptionStatus" NOT NULL DEFAULT 'PENDING',
    "itemsJson" JSONB NOT NULL,
    "clientTxnId" TEXT,
    "syncStatus" "SyncStatus" NOT NULL DEFAULT 'SYNCED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prescriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "distributors" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "gstin" TEXT NOT NULL,
    "stateCode" VARCHAR(2) NOT NULL,
    "drugLicenseNo" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "address" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "distributors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medicines" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "skuCode" TEXT NOT NULL,
    "barcode" TEXT,
    "brandName" TEXT NOT NULL,
    "genericName" TEXT NOT NULL,
    "manufacturer" TEXT NOT NULL,
    "composition" TEXT NOT NULL,
    "hsnCode" VARCHAR(8) NOT NULL,
    "gstRate" DECIMAL(5,2) NOT NULL,
    "scheduleType" "ScheduleType" NOT NULL DEFAULT 'OTC',
    "dosageForm" "DosageForm" NOT NULL,
    "packLabel" TEXT NOT NULL,
    "unitsPerStrip" INTEGER NOT NULL,
    "reorderLevelUnits" INTEGER NOT NULL DEFAULT 20,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "medicines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_batches" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "medicineId" TEXT NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "expiryDate" DATE NOT NULL,
    "mrpPerStrip" DECIMAL(12,2) NOT NULL,
    "unitMrp" DECIMAL(12,2) NOT NULL,
    "purchaseRatePerStrip" DECIMAL(12,2) NOT NULL,
    "landedUnitCost" DECIMAL(12,2) NOT NULL,
    "initialUnits" INTEGER NOT NULL,
    "availableUnits" INTEGER NOT NULL,
    "isSample" BOOLEAN NOT NULL DEFAULT false,
    "rackLocation" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inventory_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_invoices" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "grnNumber" TEXT NOT NULL,
    "distributorId" TEXT NOT NULL,
    "supplierInvoiceNo" TEXT NOT NULL,
    "invoiceDate" DATE NOT NULL,
    "isInterState" BOOLEAN NOT NULL DEFAULT false,
    "subtotal" DECIMAL(12,2) NOT NULL,
    "taxableValue" DECIMAL(12,2) NOT NULL,
    "cgstAmount" DECIMAL(12,2) NOT NULL,
    "sgstAmount" DECIMAL(12,2) NOT NULL,
    "igstAmount" DECIMAL(12,2) NOT NULL,
    "roundOff" DECIMAL(12,2) NOT NULL,
    "grandTotal" DECIMAL(12,2) NOT NULL,
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "clientTxnId" TEXT,
    "syncStatus" "SyncStatus" NOT NULL DEFAULT 'SYNCED',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_invoice_items" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "purchaseInvoiceId" TEXT NOT NULL,
    "medicineId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "paidUnits" INTEGER NOT NULL,
    "freeUnits" INTEGER NOT NULL DEFAULT 0,
    "isSample" BOOLEAN NOT NULL DEFAULT false,
    "totalInvoiceCost" DECIMAL(12,2) NOT NULL,
    "landedUnitCost" DECIMAL(12,2) NOT NULL,
    "mrpPerStrip" DECIMAL(12,2) NOT NULL,
    "gstRate" DECIMAL(5,2) NOT NULL,
    "taxableValue" DECIMAL(12,2) NOT NULL,
    "cgstAmount" DECIMAL(12,2) NOT NULL,
    "sgstAmount" DECIMAL(12,2) NOT NULL,
    "igstAmount" DECIMAL(12,2) NOT NULL,
    "lineTotal" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_invoice_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoices" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "fiscalYear" VARCHAR(5) NOT NULL,
    "invoiceType" "InvoiceType" NOT NULL DEFAULT 'SALE',
    "originalInvoiceId" TEXT,
    "patientId" TEXT,
    "consultationId" TEXT,
    "prescriptionId" TEXT,
    "isInterState" BOOLEAN NOT NULL DEFAULT false,
    "customerGstin" TEXT,
    "paymentMode" "PaymentMode" NOT NULL DEFAULT 'CASH',
    "taxableValue" DECIMAL(12,2) NOT NULL,
    "discountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cgstAmount" DECIMAL(12,2) NOT NULL,
    "sgstAmount" DECIMAL(12,2) NOT NULL,
    "igstAmount" DECIMAL(12,2) NOT NULL,
    "roundOff" DECIMAL(12,2) NOT NULL,
    "grandTotal" DECIMAL(12,2) NOT NULL,
    "snapshotStoreName" TEXT NOT NULL,
    "snapshotStoreGstin" TEXT NOT NULL,
    "snapshotDl20" TEXT NOT NULL,
    "snapshotDl20B" TEXT NOT NULL,
    "snapshotDl21" TEXT NOT NULL,
    "snapshotDl21B" TEXT NOT NULL,
    "snapshotPatientName" TEXT,
    "snapshotPatientAge" INTEGER,
    "snapshotPatientAddress" TEXT,
    "snapshotDoctorName" TEXT,
    "snapshotDoctorQualification" TEXT,
    "snapshotDoctorRegNo" TEXT,
    "isFinalized" BOOLEAN NOT NULL DEFAULT true,
    "finalizedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clientTxnId" TEXT,
    "syncStatus" "SyncStatus" NOT NULL DEFAULT 'SYNCED',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoice_items" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "salesInvoiceId" TEXT NOT NULL,
    "medicineId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "qtyUnits" INTEGER NOT NULL,
    "isLoose" BOOLEAN NOT NULL DEFAULT false,
    "snapshotMedicineName" TEXT NOT NULL,
    "snapshotHsnCode" VARCHAR(8) NOT NULL,
    "snapshotBatchNumber" TEXT NOT NULL,
    "snapshotExpiryDate" DATE NOT NULL,
    "snapshotUnitsPerStrip" INTEGER NOT NULL,
    "snapshotMrpPerStrip" DECIMAL(12,2) NOT NULL,
    "unitMrp" DECIMAL(12,2) NOT NULL,
    "unitBilledPrice" DECIMAL(12,2) NOT NULL,
    "discountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "gstRate" DECIMAL(5,2) NOT NULL,
    "taxableValue" DECIMAL(12,2) NOT NULL,
    "cgstAmount" DECIMAL(12,2) NOT NULL,
    "sgstAmount" DECIMAL(12,2) NOT NULL,
    "igstAmount" DECIMAL(12,2) NOT NULL,
    "lineTotal" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_invoice_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "schedule_h1_register" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "salesInvoiceId" TEXT NOT NULL,
    "salesInvoiceItemId" TEXT NOT NULL,
    "medicineId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "patientName" TEXT NOT NULL,
    "patientAge" INTEGER NOT NULL,
    "patientAddress" TEXT NOT NULL,
    "doctorName" TEXT NOT NULL,
    "doctorQualification" TEXT NOT NULL,
    "doctorRegNo" TEXT NOT NULL,
    "medicineName" TEXT NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "dispensedQtyUnits" INTEGER NOT NULL,
    "dispensedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "prescriptionImageUrl" TEXT,
    "recordedById" TEXT NOT NULL,
    "clientTxnId" TEXT,
    "syncStatus" "SyncStatus" NOT NULL DEFAULT 'SYNCED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "schedule_h1_register_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "actorId" TEXT,
    "actorRole" "UserRole",
    "action" "AuditAction" NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "beforeJson" JSONB,
    "afterJson" JSONB,
    "reason" TEXT,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenants_gstin_key" ON "tenants"("gstin");

-- CreateIndex
CREATE INDEX "users_tenantId_role_idx" ON "users"("tenantId", "role");

-- CreateIndex
CREATE INDEX "users_tenantId_createdAt_idx" ON "users"("tenantId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "users_tenantId_email_key" ON "users"("tenantId", "email");

-- CreateIndex
CREATE INDEX "patients_tenantId_createdAt_idx" ON "patients"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "patients_tenantId_phone_idx" ON "patients"("tenantId", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "patients_tenantId_uhid_key" ON "patients"("tenantId", "uhid");

-- CreateIndex
CREATE UNIQUE INDEX "patients_tenantId_clientTxnId_key" ON "patients"("tenantId", "clientTxnId");

-- CreateIndex
CREATE INDEX "consultations_tenantId_visitDate_idx" ON "consultations"("tenantId", "visitDate");

-- CreateIndex
CREATE INDEX "consultations_tenantId_doctorId_visitDate_idx" ON "consultations"("tenantId", "doctorId", "visitDate");

-- CreateIndex
CREATE UNIQUE INDEX "consultations_tenantId_fiscalYear_receiptNumber_key" ON "consultations"("tenantId", "fiscalYear", "receiptNumber");

-- CreateIndex
CREATE UNIQUE INDEX "consultations_tenantId_clientTxnId_key" ON "consultations"("tenantId", "clientTxnId");

-- CreateIndex
CREATE UNIQUE INDEX "prescriptions_consultationId_key" ON "prescriptions"("consultationId");

-- CreateIndex
CREATE INDEX "prescriptions_tenantId_status_createdAt_idx" ON "prescriptions"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "prescriptions_tenantId_prescriptionNumber_key" ON "prescriptions"("tenantId", "prescriptionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "prescriptions_tenantId_clientTxnId_key" ON "prescriptions"("tenantId", "clientTxnId");

-- CreateIndex
CREATE INDEX "distributors_tenantId_name_idx" ON "distributors"("tenantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "distributors_tenantId_gstin_key" ON "distributors"("tenantId", "gstin");

-- CreateIndex
CREATE INDEX "medicines_tenantId_brandName_idx" ON "medicines"("tenantId", "brandName");

-- CreateIndex
CREATE INDEX "medicines_tenantId_genericName_idx" ON "medicines"("tenantId", "genericName");

-- CreateIndex
CREATE INDEX "medicines_tenantId_scheduleType_idx" ON "medicines"("tenantId", "scheduleType");

-- CreateIndex
CREATE INDEX "medicines_tenantId_barcode_idx" ON "medicines"("tenantId", "barcode");

-- CreateIndex
CREATE UNIQUE INDEX "medicines_tenantId_skuCode_key" ON "medicines"("tenantId", "skuCode");

-- CreateIndex
CREATE INDEX "inventory_batches_tenantId_medicineId_expiryDate_idx" ON "inventory_batches"("tenantId", "medicineId", "expiryDate");

-- CreateIndex
CREATE INDEX "inventory_batches_tenantId_expiryDate_idx" ON "inventory_batches"("tenantId", "expiryDate");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_batches_tenantId_medicineId_batchNumber_key" ON "inventory_batches"("tenantId", "medicineId", "batchNumber");

-- CreateIndex
CREATE INDEX "purchase_invoices_tenantId_invoiceDate_idx" ON "purchase_invoices"("tenantId", "invoiceDate");

-- CreateIndex
CREATE INDEX "purchase_invoices_tenantId_distributorId_invoiceDate_idx" ON "purchase_invoices"("tenantId", "distributorId", "invoiceDate");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoices_tenantId_grnNumber_key" ON "purchase_invoices"("tenantId", "grnNumber");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoices_tenantId_clientTxnId_key" ON "purchase_invoices"("tenantId", "clientTxnId");

-- CreateIndex
CREATE INDEX "purchase_invoice_items_tenantId_purchaseInvoiceId_idx" ON "purchase_invoice_items"("tenantId", "purchaseInvoiceId");

-- CreateIndex
CREATE INDEX "purchase_invoice_items_tenantId_medicineId_idx" ON "purchase_invoice_items"("tenantId", "medicineId");

-- CreateIndex
CREATE INDEX "sales_invoices_tenantId_createdAt_idx" ON "sales_invoices"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "sales_invoices_tenantId_invoiceType_createdAt_idx" ON "sales_invoices"("tenantId", "invoiceType", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoices_tenantId_fiscalYear_invoiceNumber_key" ON "sales_invoices"("tenantId", "fiscalYear", "invoiceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoices_tenantId_clientTxnId_key" ON "sales_invoices"("tenantId", "clientTxnId");

-- CreateIndex
CREATE INDEX "sales_invoice_items_tenantId_salesInvoiceId_idx" ON "sales_invoice_items"("tenantId", "salesInvoiceId");

-- CreateIndex
CREATE INDEX "sales_invoice_items_tenantId_medicineId_idx" ON "sales_invoice_items"("tenantId", "medicineId");

-- CreateIndex
CREATE UNIQUE INDEX "schedule_h1_register_salesInvoiceItemId_key" ON "schedule_h1_register"("salesInvoiceItemId");

-- CreateIndex
CREATE INDEX "schedule_h1_register_tenantId_dispensedAt_idx" ON "schedule_h1_register"("tenantId", "dispensedAt");

-- CreateIndex
CREATE INDEX "schedule_h1_register_tenantId_medicineName_idx" ON "schedule_h1_register"("tenantId", "medicineName");

-- CreateIndex
CREATE UNIQUE INDEX "schedule_h1_register_tenantId_clientTxnId_key" ON "schedule_h1_register"("tenantId", "clientTxnId");

-- CreateIndex
CREATE INDEX "audit_logs_tenantId_createdAt_idx" ON "audit_logs"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_tenantId_entityType_entityId_idx" ON "audit_logs"("tenantId", "entityType", "entityId");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_consultationId_fkey" FOREIGN KEY ("consultationId") REFERENCES "consultations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "distributors" ADD CONSTRAINT "distributors_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medicines" ADD CONSTRAINT "medicines_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "medicines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoices" ADD CONSTRAINT "purchase_invoices_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoices" ADD CONSTRAINT "purchase_invoices_distributorId_fkey" FOREIGN KEY ("distributorId") REFERENCES "distributors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoices" ADD CONSTRAINT "purchase_invoices_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice_items" ADD CONSTRAINT "purchase_invoice_items_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice_items" ADD CONSTRAINT "purchase_invoice_items_purchaseInvoiceId_fkey" FOREIGN KEY ("purchaseInvoiceId") REFERENCES "purchase_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice_items" ADD CONSTRAINT "purchase_invoice_items_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "medicines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice_items" ADD CONSTRAINT "purchase_invoice_items_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "inventory_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_originalInvoiceId_fkey" FOREIGN KEY ("originalInvoiceId") REFERENCES "sales_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_consultationId_fkey" FOREIGN KEY ("consultationId") REFERENCES "consultations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "prescriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_items" ADD CONSTRAINT "sales_invoice_items_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_items" ADD CONSTRAINT "sales_invoice_items_salesInvoiceId_fkey" FOREIGN KEY ("salesInvoiceId") REFERENCES "sales_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_items" ADD CONSTRAINT "sales_invoice_items_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "medicines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_items" ADD CONSTRAINT "sales_invoice_items_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "inventory_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_h1_register" ADD CONSTRAINT "schedule_h1_register_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_h1_register" ADD CONSTRAINT "schedule_h1_register_salesInvoiceId_fkey" FOREIGN KEY ("salesInvoiceId") REFERENCES "sales_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_h1_register" ADD CONSTRAINT "schedule_h1_register_salesInvoiceItemId_fkey" FOREIGN KEY ("salesInvoiceItemId") REFERENCES "sales_invoice_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_h1_register" ADD CONSTRAINT "schedule_h1_register_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "medicines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_h1_register" ADD CONSTRAINT "schedule_h1_register_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "inventory_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_h1_register" ADD CONSTRAINT "schedule_h1_register_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
