import { z } from "zod";
import { baseUnitQtySchema } from "./compliance";

const moneyStringSchema = z
  .string()
  .trim()
  .regex(/^\d+(?:\.\d{1,2})?$/, "Enter a valid non-negative amount (up to 2 decimals).");

export const STOCK_ADJUSTMENT_REASONS = [
  "OPENING_STOCK",
  "DAMAGE",
  "BREAKAGE",
  "EXPIRED_WRITEOFF",
  "AUDIT_SURPLUS",
  "AUDIT_SHORTAGE",
  "SAMPLE_ISSUE",
  "RECALL_QUARANTINE",
  "RETURN_TO_DISTRIBUTOR",
] as const;

export const openingStockRowSchema = z.object({
  medicineId: z.string().min(1, "Select a medicine."),
  batchNumber: z
    .string()
    .trim()
    .min(2, "Batch number must be at least 2 characters.")
    .max(40)
    .transform((v) => v.toUpperCase()),
  expiryDate: z.string().date("Valid expiry date (YYYY-MM-DD) is required."),
  qtyUnits: baseUnitQtySchema,
  mrpPerStrip: moneyStringSchema,
  purchaseRatePerStrip: moneyStringSchema.default("0.00"),
  rackLocation: z.string().trim().max(40).optional().or(z.literal("")),
  sourceDistributorId: z.string().trim().min(1).optional().nullable(),
  isSample: z.boolean().default(false),
});

export const openingStockBatchRequestSchema = z.object({
  notes: z.string().trim().max(300).optional(),
  rows: z.array(openingStockRowSchema).min(1, "Add at least one opening stock row.").max(200),
});

export const createStockAdjustmentSchema = z
  .object({
    batchId: z.string().min(1, "Select a batch."),
    deltaUnits: z.coerce
      .number()
      .int("Adjustment must be a whole integer in base units."),
    reasonCode: z.enum(STOCK_ADJUSTMENT_REASONS),
    notes: z.string().trim().max(300).optional().or(z.literal("")),
    quarantineAction: z.enum(["NONE", "QUARANTINE", "RELEASE"]).default("NONE"),
  })
  .superRefine((data, ctx) => {
    if (data.deltaUnits === 0 && data.quarantineAction === "NONE") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["deltaUnits"],
        message: "Provide a non-zero unit adjustment or select a quarantine action.",
      });
    }
    if (
      (data.reasonCode === "DAMAGE" ||
        data.reasonCode === "BREAKAGE" ||
        data.reasonCode === "EXPIRED_WRITEOFF") &&
      data.deltaUnits > 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["deltaUnits"],
        message: `${data.reasonCode} adjustment must be negative (stock reduction) or 0 when quarantining.`,
      });
    }
  });

export const createStockAuditSessionSchema = z.object({
  rackFilter: z.string().trim().min(1).max(40).default("ALL"),
  notes: z.string().trim().max(300).optional().or(z.literal("")),
});

export const updateStockAuditSchema = z.object({
  action: z.enum(["SAVE_COUNTS", "COMPLETE", "CANCEL"]),
  lines: z
    .array(
      z.object({
        lineId: z.string().min(1),
        countedUnits: z.coerce.number().int("Counted units must be a whole integer.").min(0),
        reasonCode: z.enum(STOCK_ADJUSTMENT_REASONS).optional(),
        notes: z.string().trim().max(200).optional().or(z.literal("")),
      }),
    )
    .optional(),
});
