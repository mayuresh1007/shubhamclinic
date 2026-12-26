import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withAnyPermission } from "@/lib/auth/api-guard";

export const GET = withAnyPermission(
  ["pos:return", "pos:bill"],
  async ({ tenantScope }, request: Request) => {
    const url = new URL(request.url);
    const q = url.searchParams.get("q")?.trim() ?? "";

    const searchWhere: Prisma.SalesInvoiceWhereInput = q
      ? {
          OR: [
            { invoiceNumber: { contains: q, mode: Prisma.QueryMode.insensitive } },
            { customerPhone: { contains: q, mode: Prisma.QueryMode.insensitive } },
            { snapshotPatientName: { contains: q, mode: Prisma.QueryMode.insensitive } },
          ],
        }
      : {};

    const sales = await prisma.salesInvoice.findMany({
      where: tenantScope({
        invoiceType: "SALE" as const,
        isFinalized: true,
        ...searchWhere,
      }),
      orderBy: [{ finalizedAt: "desc" }],
      take: q ? 20 : 10,
      select: {
        id: true,
        invoiceNumber: true,
        finalizedAt: true,
        isInterState: true,
        paymentMode: true,
        grandTotal: true,
        snapshotPatientName: true,
        customerPhone: true,
        items: {
          orderBy: { id: "asc" },
          select: {
            id: true,
            medicineId: true,
            batchId: true,
            snapshotMedicineName: true,
            snapshotBatchNumber: true,
            snapshotExpiryDate: true,
            snapshotHsnCode: true,
            snapshotUnitsPerStrip: true,
            qtyUnits: true,
            unitMrp: true,
            unitBilledPrice: true,
            gstRate: true,
            lineTotal: true,
          },
        },
        returns: {
          select: {
            id: true,
            invoiceNumber: true,
            grandTotal: true,
            items: {
              select: {
                originalSalesInvoiceItemId: true,
                qtyUnits: true,
              },
            },
          },
        },
      },
    });

    const invoices = sales.map((inv) => {
      const returnedByItemId = new Map<string, number>();
      for (const ret of inv.returns) {
        for (const rItem of ret.items) {
          if (!rItem.originalSalesInvoiceItemId) continue;
          returnedByItemId.set(
            rItem.originalSalesInvoiceItemId,
            (returnedByItemId.get(rItem.originalSalesInvoiceItemId) ?? 0) + rItem.qtyUnits,
          );
        }
      }

      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        finalizedAt: inv.finalizedAt,
        isInterState: inv.isInterState,
        paymentMode: inv.paymentMode,
        grandTotal: inv.grandTotal.toFixed(2),
        snapshotPatientName: inv.snapshotPatientName,
        customerPhone: inv.customerPhone,
        creditNotes: inv.returns.map((r) => ({
          id: r.id,
          invoiceNumber: r.invoiceNumber,
          grandTotal: r.grandTotal.toFixed(2),
        })),
        items: inv.items.map((item) => {
          const alreadyReturned = returnedByItemId.get(item.id) ?? 0;
          const returnableQtyUnits = Math.max(0, item.qtyUnits - alreadyReturned);
          return {
            id: item.id,
            medicineId: item.medicineId,
            batchId: item.batchId,
            snapshotMedicineName: item.snapshotMedicineName,
            snapshotBatchNumber: item.snapshotBatchNumber,
            snapshotExpiryDate: item.snapshotExpiryDate,
            snapshotHsnCode: item.snapshotHsnCode,
            snapshotUnitsPerStrip: item.snapshotUnitsPerStrip,
            qtyUnits: item.qtyUnits,
            alreadyReturnedQtyUnits: alreadyReturned,
            returnableQtyUnits,
            unitMrp: item.unitMrp.toFixed(2),
            unitBilledPrice: item.unitBilledPrice.toFixed(2),
            gstRate: Number(item.gstRate.toString()),
            lineTotal: item.lineTotal.toFixed(2),
          };
        }),
      };
    });

    return NextResponse.json({ invoices });
  },
);
