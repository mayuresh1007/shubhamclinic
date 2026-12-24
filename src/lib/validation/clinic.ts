import { z } from "zod";
import { baseUnitQtySchema } from "./compliance";

const moneyStringSchema = z
  .string()
  .trim()
  .regex(/^\d+(?:\.\d{1,2})?$/, "Enter a valid non-negative monetary amount (up to 2 decimals).");

export const loginSchema = z.object({
  email: z.string().trim().email("Valid staff email is required."),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

export const patientRegistrationSchema = z
  .object({
    fullName: z.string().trim().min(2, "Patient full name is required.").max(120),
    age: z.coerce.number().int().min(0).max(130),
    gender: z.enum(["MALE", "FEMALE", "OTHER"]),
    noPhone: z.boolean().optional().default(false),
    phone: z.string().trim().optional().or(z.literal("")).nullable(),
    address: z.string().trim().min(5, "Address is required.").max(300),
    relationLabel: z.string().trim().max(40).optional(),
    familyOfPatientId: z.string().trim().min(1).optional(),
    allergies: z.array(z.string().trim().min(1).max(80)).default([]),
    chronicConditions: z.array(z.string().trim().min(1).max(80)).default([]),
    dpdpConsentAccepted: z.literal(true, {
      errorMap: () => ({ message: "DPDP patient consent must be accepted before registration." }),
    }),
    consentVersion: z.string().trim().min(1).default("DPDP-v1"),
    clientTxnId: z.string().trim().min(4).max(80).optional(),
  })
  .superRefine((data, ctx) => {
    const cleanPhone = (data.phone ?? "").trim();
    if (data.noPhone) {
      if (cleanPhone.length > 0 && !/^[6-9]\d{9}$/.test(cleanPhone)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["phone"],
          message: "Clear the mobile field when 'No mobile number' is checked.",
        });
      }
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["phone"],
        message: "Enter a valid 10-digit Indian mobile number, or check 'No mobile number'.",
      });
    }
  });

export const vitalsSchema = z.object({
  bpSystolic: z.coerce.number().int().min(50).max(260).optional(),
  bpDiastolic: z.coerce.number().int().min(30).max(160).optional(),
  pulseBpm: z.coerce.number().int().min(30).max(220).optional(),
  tempF: z.coerce.number().min(90).max(108).optional(),
  spo2: z.coerce.number().int().min(50).max(100).optional(),
  weightKg: z.coerce.number().min(1).max(300).optional(),
  heightCm: z.coerce.number().min(30).max(250).optional(),
});

export const createQueueTokenSchema = z.object({
  patientId: z.string().min(1, "Select a patient."),
  doctorId: z.string().min(1, "Select a doctor."),
  queueType: z.enum(["WALK_IN", "APPOINTMENT"]).default("WALK_IN"),
  queueStatus: z.enum(["WAITING", "IN_CONSULTATION"]).optional(),
  scheduledAt: z.string().datetime().optional(),
  chiefComplaint: z.string().trim().min(2, "Chief complaint is required.").max(300),
  consultationFee: moneyStringSchema,
  paymentMode: z.enum(["CASH", "UPI", "SPLIT", "CREDIT"]).default("CASH"),
  cashAmount: moneyStringSchema.optional(),
  upiAmount: moneyStringSchema.optional(),
  vitals: vitalsSchema.optional(),
  clientTxnId: z.string().trim().min(4).max(80).optional(),
});

export const updateQueueStatusSchema = z.object({
  queueStatus: z.enum(["WAITING", "IN_CONSULTATION", "COMPLETED", "CANCELLED"]).optional(),
  chiefComplaint: z.string().trim().min(2, "Chief complaint is required.").max(300).optional(),
  consultationFee: moneyStringSchema.optional(),
  paymentMode: z.enum(["CASH", "UPI", "SPLIT", "CREDIT"]).optional(),
  cashAmount: moneyStringSchema.optional(),
  upiAmount: moneyStringSchema.optional(),
});

export const erxItemSchema = z.object({
  medicineId: z.string().optional(),
  skuCode: z.string().optional(),
  medicineName: z.string().trim().min(2, "Medicine name is required."),
  genericName: z.string().trim().optional(),
  dosageForm: z
    .enum([
      "TABLET",
      "CAPSULE",
      "SYRUP",
      "SUSPENSION",
      "DROPS",
      "CREAM",
      "OINTMENT",
      "GEL",
      "INHALER",
      "SPRAY",
      "SACHET",
      "INJECTION",
      "DEVICE",
      "CONSUMABLE",
    ])
    .optional(),
  doseAmount: z.string().trim().min(1).max(40).optional(),
  pattern: z.enum(["1-0-0", "0-0-1", "1-0-1", "1-1-1", "1-1-1-1", "SOS"]),
  mealTiming: z.enum([
    "AFTER_FOOD",
    "BEFORE_FOOD",
    "EMPTY_STOMACH",
    "AT_BEDTIME",
    "BOTH_EYES",
    "LEFT_EYE",
    "RIGHT_EYE",
    "BOTH_EARS",
    "BOTH_NOSTRILS",
    "AFFECTED_AREA",
    "EXTERNAL_USE",
    "AS_DIRECTED",
  ]),
  durationDays: z.coerce.number().int().min(1).max(180),
  qtyUnits: baseUnitQtySchema,
  instructionEn: z.string().trim().min(1),
  instructionMr: z.string().trim().min(1),
  instructionHi: z.string().trim().min(1),
  customNote: z.string().trim().max(200).optional(),
});

export const savePrescriptionSchema = z.object({
  consultationId: z.string().min(1),
  vitals: vitalsSchema.optional(),
  diagnosis: z.string().trim().min(2, "Diagnosis is required.").max(300),
  instructionLanguage: z.enum(["EN", "MR", "HI"]).default("EN"),
  notes: z.string().trim().max(1000).optional(),
  followUpDate: z.string().date().optional().or(z.literal("")),
  items: z.array(erxItemSchema).min(1, "Add at least one medicine to the prescription."),
});
