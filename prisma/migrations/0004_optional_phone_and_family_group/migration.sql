-- Additive, non-destructive migration:
-- 1. Allow patients without a mobile number (`phone` nullable)
-- 2. Add `familyGroupId` for linking family members even without a shared phone number

ALTER TABLE "patients"
  ALTER COLUMN "phone" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "familyGroupId" TEXT;

CREATE INDEX IF NOT EXISTS "patients_tenantId_familyGroupId_idx"
  ON "patients"("tenantId", "familyGroupId");
