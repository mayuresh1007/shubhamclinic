import { z } from "zod";
import {
  baseUnitQtySchema,
  gstRateSchema,
  scheduleH1CaptureSchema,
  scheduleXCaptureSchema,
} from "./compliance";

const moneyStringSchema = z
  .string()
  .trim()
  .regex(/^\d+(?:\.\d{1,2})?$/, "Enter a valid non-negative monetary amount (up to 2 decimals).");

export const posCartRequestItemSchema = z.object({
  medicineId: z.string().min(1, "Medicine ID is required."),
  batchId: z.string().min(1).optional(),
  qtyUnits: baseUnitQtySchema,
  discountAmount: moneyStringSchema.optional(),
});

export const pharmacyPosCheckoutRequestSchema = z.object({
  prescriptionId: z.string().min(1).optional(),
  consultationId: z.string().min(1).optional(),
  patientId: z.string().min(1).optional(),
  customerName: z.string().trim().max(120).optional(),
  customerPhone: z
    .string()
    .trim()
    .regex(/^\d{10,12}$/, "Enter a valid 10–12 digit phone number.")
    .optional()
    .or(z.literal("")),
  customerAge: z.coerce.number().int().min(0).max(130).optional(),
  customerAddress: z.string().trim().max(300).optional(),
  doctorName: z.string().trim().max(120).optional(),
  doctorQualification: z.string().trim().max(120).optional(),
  doctorRegNo: z.string().trim().max(80).optional(),
  paymentMode: z.enum(["CASH", "UPI", "CARD", "BANK_TRANSFER", "CREDIT", "SPLIT"]).default("CASH"),
  cashAmount: moneyStringSchema.optional(),
  upiAmount: moneyStringSchema.optional(),
  cardAmount: moneyStringSchema.optional(),
  creditAmount: moneyStringSchema.optional(),
  isInterState: z.boolean().default(false),
  customerGstin: z
    .string()
    .trim()
    .max(15)
    .optional()
    .transform((v) => (v ? v.toUpperCase() : undefined)),
  items: z.array(posCartRequestItemSchema).min(1, "Cart cannot be empty."),
  scheduleH1Entries: z.array(scheduleH1CaptureSchema).optional(),
  scheduleXEntries: z.array(scheduleXCaptureSchema).optional(),
  clientTxnId: z.string().trim().min(4).max(80).optional(),
});

export const createSalesReturnSchema = z.object({
  originalInvoiceId: z.string().min(1, "Original invoice ID is required."),
  returnReason: z
    .string()
    .trim()
    .min(3, "Enter a brief return reason.")
    .max(240),
  refundMode: z.enum(["CASH", "UPI", "CARD", "CREDIT"]).default("CASH"),
  items: z
    .array(
      z.object({
        originalItemId: z.string().min(1),
        returnQtyUnits: baseUnitQtySchema,
      }),
    )
    .min(1, "Select at least one item to return."),
});

export const submitDailyClosingSchema = z.object({
  closingDate: z.string().date("Valid closing date (YYYY-MM-DD) is required.").optional(),
  actualCash: moneyStringSchema,
  expensesAmount: moneyStringSchema.default("0"),
  expensesNote: z.string().trim().max(240).optional().or(z.literal("")),
  notes: z.string().trim().max(400).optional().or(z.literal("")),
});

export const grnRequestLineSchema = z
  .object({
    medicineId: z.string().min(1, "Medicine is required."),
    batchNumber: z
      .string()
      .trim()
      .min(2, "Batch number must be at least 2 characters.")
      .max(40)
      .transform((v) => v.toUpperCase()),
    expiryDate: z.string().date("Valid expiry date (YYYY-MM-DD) is required."),
    paidUnits: z.coerce.number().int("Paid units must be an integer.").min(0),
    freeUnits: z.coerce.number().int("Free units must be an integer.").min(0).default(0),
    isSample: z.boolean().default(false),
    totalInvoiceCost: moneyStringSchema,
    tradeDiscountPct: z.coerce.number().min(0).max(99.99).default(0),
    discountAmount: moneyStringSchema.default("0"),
    mrpPerStrip: moneyStringSchema,
    gstRate: gstRateSchema,
    rackLocation: z.string().trim().max(40).optional(),
  })
  .superRefine((line, ctx) => {
    if (line.paidUnits + line.freeUnits <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["paidUnits"],
        message: "Total received units (paid + free) must be at least 1.",
      });
    }
    if (!line.isSample && line.paidUnits <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["paidUnits"],
        message: "Standard GRN items require paidUnits > 0 (or mark as Doctor Sample).",
      });
    }
  });

export const createGrnRequestSchema = z.object({
  distributorId: z.string().min(1, "Select a distributor."),
  supplierInvoiceNo: z.string().trim().min(2, "Supplier invoice number is required.").max(60),
  invoiceDate: z.string().date("Valid invoice date is required."),
  isInterState: z.boolean().optional(),
  paymentStatus: z.enum(["PAID", "PENDING"]).default("PENDING"),
  dueDate: z.string().date("Valid due date is required.").optional().or(z.literal("")),
  cashDiscountAmount: moneyStringSchema.default("0"),
  notes: z.string().trim().max(500).optional(),
  items: z.array(grnRequestLineSchema).min(1, "Add at least one GRN line item."),
  clientTxnId: z.string().trim().min(4).max(80).optional(),
});

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export const distributorInputSchema = z
  .object({
    name: z.string().trim().min(2, "Distributor name is required.").max(120),
    gstin: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine((v) => GSTIN_REGEX.test(v), {
        message: "Enter a valid 15-character Indian GSTIN (e.g. 27AABCM5678K1Z2).",
      }),
    stateCode: z
      .string()
      .trim()
      .regex(/^\d{2}$/, "State code must be 2 digits (e.g. 27).")
      .optional(),
    drugLicenseNo: z.string().trim().min(3, "Drug License number is required.").max(80),
    phone: z
      .string()
      .trim()
      .regex(/^\d{10,12}$/, "Enter a valid 10–12 digit phone number."),
    email: z.string().trim().email("Enter a valid email address.").optional().or(z.literal("")),
    address: z.string().trim().min(5, "Full address is required.").max(300),
  })
  .transform((data) => {
    const derivedStateCode = data.gstin.slice(0, 2);
    return {
      ...data,
      stateCode: data.stateCode ?? derivedStateCode,
      email: data.email || undefined,
    };
  })
  .superRefine((data, ctx) => {
    const gstinPrefix = data.gstin.slice(0, 2);
    if (data.stateCode !== gstinPrefix) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["stateCode"],
        message: `State code (${data.stateCode}) must match the first 2 digits of GSTIN (${gstinPrefix}).`,
      });
    }
  });

export const updateDistributorInputSchema = z
  .object({
    name: z.string().trim().min(2, "Distributor name is required.").max(120).optional(),
    gstin: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine((v) => GSTIN_REGEX.test(v), {
        message: "Enter a valid 15-character Indian GSTIN (e.g. 27AABCM5678K1Z2).",
      })
      .optional(),
    stateCode: z
      .string()
      .trim()
      .regex(/^\d{2}$/, "State code must be 2 digits (e.g. 27).")
      .optional(),
    drugLicenseNo: z.string().trim().min(3, "Drug License number is required.").max(80).optional(),
    phone: z
      .string()
      .trim()
      .regex(/^\d{10,12}$/, "Enter a valid 10–12 digit phone number.")
      .optional(),
    email: z.string().trim().email("Enter a valid email address.").optional().or(z.literal("")),
    address: z.string().trim().min(5, "Full address is required.").max(300).optional(),
    isActive: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.gstin && data.stateCode && data.gstin.slice(0, 2) !== data.stateCode) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["stateCode"],
        message: `State code (${data.stateCode}) must match the first 2 digits of GSTIN (${data.gstin.slice(0, 2)}).`,
      });
    }
  });
