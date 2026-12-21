import { z } from "zod";
import {
  baseUnitQtySchema,
  gstRateSchema,
  scheduleH1CaptureSchema,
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
  customerAge: z.coerce.number().int().min(0).max(130).optional(),
  customerAddress: z.string().trim().max(300).optional(),
  doctorName: z.string().trim().max(120).optional(),
  doctorQualification: z.string().trim().max(120).optional(),
  doctorRegNo: z.string().trim().max(80).optional(),
  paymentMode: z.enum(["CASH", "UPI", "CARD", "BANK_TRANSFER", "CREDIT", "SPLIT"]).default("CASH"),
  isInterState: z.boolean().default(false),
  customerGstin: z
    .string()
    .trim()
    .max(15)
    .optional()
    .transform((v) => (v ? v.toUpperCase() : undefined)),
  items: z.array(posCartRequestItemSchema).min(1, "Cart cannot be empty."),
  scheduleH1Entries: z.array(scheduleH1CaptureSchema).optional(),
  clientTxnId: z.string().trim().min(4).max(80).optional(),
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
  notes: z.string().trim().max(500).optional(),
  items: z.array(grnRequestLineSchema).min(1, "Add at least one GRN line item."),
  clientTxnId: z.string().trim().min(4).max(80).optional(),
});
