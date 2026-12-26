import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withAnyPermission } from "@/lib/auth/api-guard";

/**
 * Lists Doctor Sample batches (`isSample = true`) and sample GRN history.
 * Doctor samples are strictly excluded from GSTR-2B ITC and retail POS sales.
 */
export const GET = withAnyPermission(
  ["inventory:grn", "reports:gst", "h1_register:read", "purchase_rates:read"],
  async ({ tenantScope }) => {
    const [batches, grnLines] = await Promise.all([
      prisma.inventoryBatch.findMany({
        where: tenantScope({ isSample: true, isActive: true }),
        orderBy: [{ expiryDate: "asc" }],
        select: {
          id: true,
          batchNumber: true,
          expiryDate: true,
          initialUnits: true,
          availableUnits: true,
          rackLocation: true,
          isQuarantined: true,
          medicine: {
            select: { brandName: true, genericName: true, skuCode: true, scheduleType: true },
          },
          sourceDistributor: { select: { name: true } },
        },
      }),
      prisma.purchaseInvoiceItem.findMany({
        where: tenantScope({ isSample: true }),
        orderBy: [{ createdAt: "desc" }],
        take: 100,
        select: {
          id: true,
          paidUnits: true,
          freeUnits: true,
          createdAt: true,
          medicine: { select: { brandName: true, skuCode: true } },
          batch: { select: { batchNumber: true, expiryDate: true } },
          purchaseInvoice: {
            select: {
              grnNumber: true,
              supplierInvoiceNo: true,
              distributor: { select: { name: true } },
            },
          },
        },
      }),
    ]);

    return NextResponse.json({
      batches: batches.map((b) => ({
        id: b.id,
        medicineName: b.medicine.brandName,
        genericName: b.medicine.genericName,
        skuCode: b.medicine.skuCode,
        scheduleType: b.medicine.scheduleType,
        batchNumber: b.batchNumber,
        expiryDate: b.expiryDate.toISOString(),
        initialUnits: b.initialUnits,
        availableUnits: b.availableUnits,
        rackLocation: b.rackLocation,
        isQuarantined: b.isQuarantined,
        distributorName: b.sourceDistributor?.name ?? null,
      })),
      history: grnLines.map((line) => ({
        id: line.id,
        grnNumber: line.purchaseInvoice.grnNumber,
        supplierInvoiceNo: line.purchaseInvoice.supplierInvoiceNo,
        distributorName: line.purchaseInvoice.distributor.name,
        medicineName: line.medicine.brandName,
        skuCode: line.medicine.skuCode,
        batchNumber: line.batch.batchNumber,
        expiryDate: line.batch.expiryDate.toISOString(),
        totalUnits: line.paidUnits + line.freeUnits,
        createdAt: line.createdAt.toISOString(),
      })),
    });
  },
);
