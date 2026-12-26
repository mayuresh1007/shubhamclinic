import { z } from "zod";
import { gstRateSchema, scheduleTypeSchema } from "./compliance";
import { isValidUpiVpa } from "@/lib/domain/upi";

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const PREFIX_REGEX = /^[A-Za-z0-9-]{2,10}$/;
const moneyStringSchema = z
  .string()
  .trim()
  .regex(/^\d+(?:\.\d{1,2})?$/, "Enter a valid non-negative amount (up to 2 decimals).");

export const DOSAGE_FORMS = [
  "TABLET",
  "CAPSULE",
  "SYRUP",
  "SUSPENSION",
  "INJECTION",
  "DROPS",
  "CREAM",
  "OINTMENT",
  "GEL",
  "INHALER",
  "SACHET",
  "SPRAY",
  "DEVICE",
  "CONSUMABLE",
] as const;

export const tenantSettingsUpdateSchema = z
  .object({
    name: z.string().trim().min(2, "Store name is required.").max(120),
    legalName: z.string().trim().min(2, "Legal entity name is required.").max(160),
    gstin: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine((v) => GSTIN_REGEX.test(v), {
        message: "Enter a valid 15-character Indian GSTIN (e.g. 27AABCA1234F1Z5).",
      }),
    stateCode: z
      .string()
      .trim()
      .regex(/^\d{2}$/, "State code must be 2 digits (e.g. 27).")
      .optional(),
    drugLicense20: z.string().trim().min(3, "Form 20 Drug License No. is required.").max(80),
    drugLicense20B: z.string().trim().min(3, "Form 20B Drug License No. is required.").max(80),
    drugLicense21: z.string().trim().min(3, "Form 21 Drug License No. is required.").max(80),
    drugLicense21B: z.string().trim().min(3, "Form 21B Drug License No. is required.").max(80),
    address: z.string().trim().min(5, "Full address is required.").max(300),
    city: z.string().trim().min(2, "City is required.").max(80),
    pincode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Enter a valid 6-digit Indian pincode."),
    phone: z
      .string()
      .trim()
      .regex(/^\d{10,12}$/, "Enter a valid 10–12 digit contact number."),
    email: z.string().trim().email("Enter a valid email address.").optional().or(z.literal("")),
    invoicePrefix: z
      .string()
      .trim()
      .regex(PREFIX_REGEX, "Invoice prefix must be 2–10 alphanumeric chars.")
      .transform((v) => v.toUpperCase()),
    opdPrefix: z
      .string()
      .trim()
      .regex(PREFIX_REGEX, "OPD prefix must be 2–10 alphanumeric chars.")
      .transform((v) => v.toUpperCase()),
    debitNotePrefix: z
      .string()
      .trim()
      .regex(PREFIX_REGEX, "Debit Note prefix must be 2–10 alphanumeric chars.")
      .transform((v) => v.toUpperCase())
      .default("DN"),
    creditNotePrefix: z
      .string()
      .trim()
      .regex(PREFIX_REGEX, "Credit Note prefix must be 2–10 alphanumeric chars.")
      .transform((v) => v.toUpperCase())
      .default("CN"),
    poPrefix: z
      .string()
      .trim()
      .regex(PREFIX_REGEX, "PO prefix must be 2–10 alphanumeric chars.")
      .transform((v) => v.toUpperCase())
      .default("PO"),
    defaultPrintFormat: z.enum(["THERMAL_80MM", "A5", "A4"]).default("THERMAL_80MM"),
    defaultOpdFee: moneyStringSchema.default("100.00"),
    upiVpa: z
      .string()
      .trim()
      .optional()
      .or(z.literal(""))
      .refine((v) => !v || isValidUpiVpa(v), {
        message: "Enter a valid UPI ID (e.g. bramhanathmedical@upi).",
      }),
    upiPayeeName: z.string().trim().max(100).optional().or(z.literal("")),
    lowMarginThresholdPct: z.coerce.number().min(0).max(80).default(10),
    rateHikeAlertPct: z.coerce.number().min(0).max(100).default(5),
    nearExpiryAlertDays: z.coerce.number().int().min(15).max(365).default(90),
    markSetupCompleted: z.boolean().optional(),
  })
  .transform((data) => ({
    ...data,
    stateCode: data.stateCode ?? data.gstin.slice(0, 2),
    email: data.email || null,
    upiVpa: data.upiVpa || null,
    upiPayeeName: data.upiPayeeName || null,
  }))
  .superRefine((data, ctx) => {
    const gstinPrefix = data.gstin.slice(0, 2);
    if (data.stateCode !== gstinPrefix) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["stateCode"],
        message: `State code (${data.stateCode}) must match first 2 digits of GSTIN (${gstinPrefix}).`,
      });
    }
  });

export const STAFF_ROLES = [
  "OWNER",
  "DOCTOR",
  "RECEPTIONIST",
  "PHARMACIST",
  "INVENTORY_MANAGER",
  "ACCOUNTANT",
] as const;

export const createStaffSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required.").max(120),
  email: z
    .string()
    .trim()
    .email("Valid email address is required.")
    .transform((v) => v.toLowerCase()),
  password: z.string().min(8, "Password must be at least 8 characters."),
  role: z.enum(STAFF_ROLES),
  phone: z
    .string()
    .trim()
    .regex(/^\d{10,12}$/, "Enter a valid 10–12 digit phone number.")
    .optional()
    .or(z.literal("")),
  doctorQualification: z.string().trim().max(120).optional().or(z.literal("")),
  medicalCouncilRegNo: z.string().trim().max(80).optional().or(z.literal("")),
});

export const updateStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  role: z.enum(STAFF_ROLES).optional(),
  phone: z
    .string()
    .trim()
    .regex(/^\d{10,12}$/, "Enter a valid 10–12 digit phone number.")
    .optional()
    .or(z.literal("")),
  doctorQualification: z.string().trim().max(120).optional().or(z.literal("")),
  medicalCouncilRegNo: z.string().trim().max(80).optional().or(z.literal("")),
  isActive: z.boolean().optional(),
  newPassword: z.string().min(8, "New password must be at least 8 characters.").optional(),
  revokeSessions: z.boolean().optional(),
});

export const createMedicineSchema = z.object({
  skuCode: z
    .string()
    .trim()
    .min(2, "SKU code is required.")
    .max(30)
    .transform((v) => v.toUpperCase())
    .optional(),
  barcode: z.string().trim().max(40).optional().or(z.literal("")),
  brandName: z.string().trim().min(2, "Brand name is required.").max(120),
  genericName: z.string().trim().min(2, "Generic salt name is required.").max(160),
  manufacturer: z.string().trim().min(2, "Manufacturer is required.").max(120),
  composition: z.string().trim().min(2, "Composition is required.").max(260),
  hsnCode: z.string().trim().regex(/^\d{6,8}$/, "HSN code must be 6–8 digits."),
  gstRate: gstRateSchema,
  scheduleType: scheduleTypeSchema,
  dosageForm: z.enum(DOSAGE_FORMS),
  packLabel: z.string().trim().min(2, "Pack label is required.").max(80),
  unitsPerStrip: z.coerce.number().int("Units per strip must be an integer.").min(1).max(1000),
  reorderLevelUnits: z.coerce.number().int().min(0).max(100000).default(20),
  maxStockLevelUnits: z.coerce.number().int().min(1).max(1000000).optional().nullable(),
  defaultRackLocation: z.string().trim().max(40).optional().or(z.literal("")),
  isChronic: z.boolean().default(false),
  defaultRefillDays: z.coerce.number().int().min(1).max(365).optional().nullable(),
  globalCatalogId: z.string().trim().min(1).optional(),
});

export const updateMedicineSchema = z.object({
  barcode: z.string().trim().max(40).optional().or(z.literal("")),
  brandName: z.string().trim().min(2).max(120).optional(),
  genericName: z.string().trim().min(2).max(160).optional(),
  manufacturer: z.string().trim().min(2).max(120).optional(),
  composition: z.string().trim().min(2).max(260).optional(),
  hsnCode: z.string().trim().regex(/^\d{6,8}$/, "HSN code must be 6–8 digits.").optional(),
  gstRate: gstRateSchema.optional(),
  scheduleType: scheduleTypeSchema.optional(),
  dosageForm: z.enum(DOSAGE_FORMS).optional(),
  packLabel: z.string().trim().min(2).max(80).optional(),
  unitsPerStrip: z.coerce.number().int().min(1).max(1000).optional(),
  reorderLevelUnits: z.coerce.number().int().min(0).max(100000).optional(),
  maxStockLevelUnits: z.coerce.number().int().min(1).max(1000000).optional().nullable(),
  defaultRackLocation: z.string().trim().max(40).optional().or(z.literal("")),
  isChronic: z.boolean().optional(),
  defaultRefillDays: z.coerce.number().int().min(1).max(365).optional().nullable(),
  isActive: z.boolean().optional(),
});

export const importCatalogSchema = z.object({
  catalogIds: z.array(z.string().min(1)).min(1, "Select at least one medicine to import.").max(200),
});
