import { z } from "zod";

export const gstRateSchema = z
  .number()
  .refine((v) => v === 0 || v === 5 || v === 12 || v === 18, {
    message: "GST rate must be 0%, 5%, 12%, or 18%.",
  });

export const scheduleTypeSchema = z.enum(["OTC", "H", "H1", "X"]);

export const baseUnitQtySchema = z
  .number()
  .int("Quantity must be a whole integer in base units.")
  .positive("Quantity must be at least 1 base unit.");

export const dpdpConsentSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  age: z.number().int().min(0).max(130),
  gender: z.enum(["MALE", "FEMALE", "OTHER"]),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number."),
  address: z.string().trim().min(5).max(300),
  consentGivenAt: z.coerce.date(),
  consentVersion: z.string().trim().min(1).default("DPDP-v1"),
});

export const scheduleH1CaptureSchema = z.object({
  patientName: z.string().trim().min(2, "Patient full name is required for Schedule H1."),
  patientAge: z.number().int().min(0).max(130),
  patientAddress: z.string().trim().min(5, "Patient address is required for Schedule H1."),
  doctorName: z.string().trim().min(2, "Prescribing doctor name is required for Schedule H1."),
  doctorQualification: z
    .string()
    .trim()
    .min(2, "Doctor qualification is required for Schedule H1."),
  doctorRegNo: z
    .string()
    .trim()
    .min(3, "Medical council registration number is required for Schedule H1."),
  medicineName: z.string().trim().min(2),
  batchNumber: z.string().trim().min(1),
  dispensedQtyUnits: baseUnitQtySchema,
  prescriptionImageUrl: z.string().url().optional().or(z.literal("")),
  prescriptionDocumentId: z.string().trim().min(1).optional().or(z.literal("")),
});

export const scheduleXCaptureSchema = z.object({
  patientName: z.string().trim().min(2, "Patient full name is required for Schedule X."),
  patientAge: z.number().int().min(0).max(130),
  patientAddress: z.string().trim().min(5, "Patient address is required for Schedule X."),
  patientIdProofType: z.enum(["AADHAAR", "PAN", "VOTER_ID", "DRIVING_LICENSE", "PASSPORT"]),
  patientIdProofLast4: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{4}$/, "Enter only the last 4 characters of Patient ID proof (DPDP hygiene)."),
  doctorName: z.string().trim().min(2, "Prescribing doctor name is required for Schedule X."),
  doctorQualification: z
    .string()
    .trim()
    .min(2, "Doctor qualification is required for Schedule X."),
  doctorRegNo: z
    .string()
    .trim()
    .min(3, "Medical council registration number is required for Schedule X."),
  medicineName: z.string().trim().min(2),
  batchNumber: z.string().trim().min(1),
  dispensedQtyUnits: baseUnitQtySchema,
  duplicateRxRetained: z.literal(true, {
    errorMap: () => ({
      message: "Confirm duplicate signed Schedule X prescription is retained for 2 years.",
    }),
  }),
  prescriptionImageUrl: z.string().url().optional().or(z.literal("")),
  prescriptionDocumentId: z.string().trim().min(1).optional().or(z.literal("")),
});

export const checkoutCartItemSchema = z.object({
  medicineId: z.string().min(1),
  batchId: z.string().min(1),
  medicineName: z.string().min(1),
  batchNumber: z.string().min(1),
  scheduleType: scheduleTypeSchema,
  qtyUnits: baseUnitQtySchema,
});

export const pharmacyCheckoutSchema = z
  .object({
    items: z.array(checkoutCartItemSchema).min(1, "Cart cannot be empty."),
    paymentMode: z.enum(["CASH", "UPI", "CARD", "BANK_TRANSFER", "CREDIT", "SPLIT"]),
    isInterState: z.boolean().default(false),
    customerGstin: z.string().trim().optional(),
    scheduleH1Entries: z.array(scheduleH1CaptureSchema).optional(),
    clientTxnId: z.string().trim().min(4).max(80).optional(),
  })
  .superRefine((data, ctx) => {
    const h1Items = data.items.filter((item) => item.scheduleType === "H1");
    if (h1Items.length === 0) {
      return;
    }

    const captured = data.scheduleH1Entries ?? [];
    if (captured.length < h1Items.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["scheduleH1Entries"],
        message:
          "Schedule H1 medicines require patient details, doctor qualification/reg no., and batch capture before checkout.",
      });
      return;
    }

    for (const h1Item of h1Items) {
      const matched = captured.find(
        (entry) =>
          entry.medicineName === h1Item.medicineName &&
          entry.batchNumber === h1Item.batchNumber &&
          entry.dispensedQtyUnits === h1Item.qtyUnits,
      );
      if (!matched) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["scheduleH1Entries"],
          message: `Missing Schedule H1 register entry for ${h1Item.medicineName} (Batch ${h1Item.batchNumber}).`,
        });
      }
    }
  });
