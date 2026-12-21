-- CreateEnum
CREATE TYPE "QueueType" AS ENUM ('WALK_IN', 'APPOINTMENT');

-- CreateEnum
CREATE TYPE "QueueStatus" AS ENUM ('WAITING', 'IN_CONSULTATION', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InstructionLanguage" AS ENUM ('EN', 'MR', 'HI');

-- CreateEnum
CREATE TYPE "PharmacyHandoffStatus" AS ENUM ('DRAFT', 'PENDING', 'PARTIAL', 'DISPENSED', 'CANCELLED');

-- AlterTable: patients
ALTER TABLE "patients"
ADD COLUMN "relationLabel" TEXT,
ADD COLUMN "allergies" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "chronicConditions" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable: consultations
ALTER TABLE "consultations"
ADD COLUMN "tokenNumber" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "queueType" "QueueType" NOT NULL DEFAULT 'WALK_IN',
ADD COLUMN "queueStatus" "QueueStatus" NOT NULL DEFAULT 'WAITING',
ADD COLUMN "scheduledAt" TIMESTAMP(3),
ADD COLUMN "vitalsJson" JSONB,
ADD COLUMN "cashAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "upiAmount" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- AlterTable: prescriptions
ALTER TABLE "prescriptions"
ADD COLUMN "vitalsJson" JSONB,
ADD COLUMN "diagnosis" TEXT,
ADD COLUMN "instructionLanguage" "InstructionLanguage" NOT NULL DEFAULT 'EN',
ADD COLUMN "pharmacyHandoffStatus" "PharmacyHandoffStatus" NOT NULL DEFAULT 'DRAFT',
ADD COLUMN "sentToPharmacyAt" TIMESTAMP(3),
ADD COLUMN "followUpDate" DATE;

-- CreateIndex
CREATE INDEX "consultations_tenantId_queueStatus_visitDate_idx" ON "consultations"("tenantId", "queueStatus", "visitDate");

-- CreateIndex
CREATE INDEX "prescriptions_tenantId_pharmacyHandoffStatus_createdAt_idx" ON "prescriptions"("tenantId", "pharmacyHandoffStatus", "createdAt");
