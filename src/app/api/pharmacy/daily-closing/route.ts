import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, withAnyPermission, withPermission } from "@/lib/auth/api-guard";
import { hasPermission } from "@/lib/auth/rbac";
import { paiseToRupees, rupeesToPaise } from "@/lib/domain/billing-math";
import { getDbDateKeyMs, getIstCalendarDayStartMs, getIstDayBoundsUtc } from "@/lib/domain/ist-date";
import { computeDailyClosingSummary } from "@/lib/pharmacy/daily-closing";
import { submitDailyClosingSchema } from "@/lib/validation/pharmacy";

function decimalFromPaise(paise: bigint): Prisma.Decimal {
  return new Prisma.Decimal(paiseToRupees(paise));
}

function sanitizeClosingRow(
  row: {
    id: string;
    closingDate: Date;
    expectedCash: Prisma.Decimal;
    actualCash: Prisma.Decimal;
    cashVariance: Prisma.Decimal;
    expectedUpi: Prisma.Decimal;
    expectedCard: Prisma.Decimal;
    expectedCredit: Prisma.Decimal;
    salesTotal: Prisma.Decimal;
    returnsTotal: Prisma.Decimal;
    invoiceCount: number;
    returnCount: number;
    cogsTotal: Prisma.Decimal;
    grossProfit: Prisma.Decimal;
    expensesAmount: Prisma.Decimal;
    netProfit: Prisma.Decimal;
    expensesNote: string | null;
    pendingShortbookCount: number;
    nearExpiryCount: number;
    expiredCount: number;
    refillsDueCount: number;
    notes: string | null;
    closedAt: Date;
    closedBy?: { fullName: string; role: string } | null;
  },
  includeProfit: boolean,
) {
  return {
    id: row.id,
    closingDate: row.closingDate.toISOString().slice(0, 10),
    expectedCash: row.expectedCash.toFixed(2),
    actualCash: row.actualCash.toFixed(2),
    cashVariance: row.cashVariance.toFixed(2),
    expectedUpi: row.expectedUpi.toFixed(2),
    expectedCard: row.expectedCard.toFixed(2),
    expectedCredit: row.expectedCredit.toFixed(2),
    salesTotal: row.salesTotal.toFixed(2),
    returnsTotal: row.returnsTotal.toFixed(2),
    invoiceCount: row.invoiceCount,
    returnCount: row.returnCount,
    expensesAmount: row.expensesAmount.toFixed(2),
    expensesNote: row.expensesNote,
    pendingShortbookCount: row.pendingShortbookCount,
    nearExpiryCount: row.nearExpiryCount,
    expiredCount: row.expiredCount,
    refillsDueCount: row.refillsDueCount,
    notes: row.notes,
    closedAt: row.closedAt.toISOString(),
    closedBy: row.closedBy ?? null,
    ...(includeProfit
      ? {
          cogsTotal: row.cogsTotal.toFixed(2),
          grossProfit: row.grossProfit.toFixed(2),
          netProfit: row.netProfit.toFixed(2),
        }
      : {}),
  };
}

async function computeDayMetrics(
  tenantId: string,
  dateStr: string | null | undefined,
  includeProfit: boolean,
  expensesPaise: bigint,
  actualCashPaise?: bigint,
) {
  const { dateString, start, end } = getIstDayBoundsUtc(dateStr);
  const [tenant, invoices, batches, medicines] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { nearExpiryAlertDays: true },
    }),
    prisma.salesInvoice.findMany({
      where: {
        tenantId,
        isFinalized: true,
        finalizedAt: { gte: start, lte: end },
      },
      select: {
        invoiceType: true,
        paymentMode: true,
        grandTotal: true,
        cashAmount: true,
        upiAmount: true,
        cardAmount: true,
        creditAmount: true,
        items: {
          select: {
            qtyUnits: true,
            snapshotLandedUnitCost: true,
            batch: { select: { landedUnitCost: true } },
          },
        },
      },
    }),
    prisma.inventoryBatch.findMany({
      where: { tenantId, isActive: true, isSample: false, availableUnits: { gt: 0 } },
      select: {
        medicineId: true,
        expiryDate: true,
        availableUnits: true,
        isQuarantined: true,
      },
    }),
    prisma.medicine.findMany({
      where: { tenantId, isActive: true },
      select: { id: true, reorderLevelUnits: true },
    }),
  ]);

  const summary = computeDailyClosingSummary({
    invoices: invoices.map((inv) => ({
      invoiceType: inv.invoiceType,
      paymentMode: inv.paymentMode,
      grandTotal: inv.grandTotal.toFixed(2),
      cashAmount: inv.cashAmount.toFixed(2),
      upiAmount: inv.upiAmount.toFixed(2),
      cardAmount: inv.cardAmount.toFixed(2),
      creditAmount: inv.creditAmount.toFixed(2),
      items: inv.items.map((it) => ({
        qtyUnits: it.qtyUnits,
        snapshotLandedUnitCost: it.snapshotLandedUnitCost
          ? it.snapshotLandedUnitCost.toFixed(2)
          : null,
        fallbackLandedUnitCost: it.batch.landedUnitCost.toFixed(2),
      })),
    })),
    expensesPaise,
    actualCashPaise,
    includeProfit,
  });

  const todayMs = getIstCalendarDayStartMs();
  const nearDays = tenant?.nearExpiryAlertDays ?? 90;
  const nearLimitMs = todayMs + nearDays * 24 * 60 * 60 * 1000;

  let expiredCount = 0;
  let nearExpiryCount = 0;
  const sellableByMed = new Map<string, number>();

  for (const b of batches) {
    const expMs = getDbDateKeyMs(b.expiryDate);
    if (expMs <= todayMs) {
      expiredCount += 1;
    } else {
      if (expMs <= nearLimitMs) {
        nearExpiryCount += 1;
      }
      if (!b.isQuarantined) {
        sellableByMed.set(b.medicineId, (sellableByMed.get(b.medicineId) ?? 0) + b.availableUnits);
      }
    }
  }

  let lowStockCount = 0;
  for (const med of medicines) {
    const avail = sellableByMed.get(med.id) ?? 0;
    if (avail <= med.reorderLevelUnits) {
      lowStockCount += 1;
    }
  }

  return {
    dateString,
    summary,
    actions: {
      expiredCount,
      nearExpiryCount,
      lowStockCount,
      nearExpiryWindowDays: nearDays,
    },
  };
}

export const GET = withAnyPermission(
  ["pos:bill", "tenant:manage", "reports:gst"],
  async ({ session, tenantScope }, request: Request) => {
    const url = new URL(request.url);
    const dateParam = url.searchParams.get("date");
    const includeProfit = hasPermission(session.role, "purchase_rates:read");

    const metrics = await computeDayMetrics(session.tenantId, dateParam, includeProfit, 0n);
    const closingDateObj = new Date(`${metrics.dateString}T00:00:00.000Z`);

    const [existing, history] = await Promise.all([
      prisma.dailyClosing.findFirst({
        where: tenantScope({ closingDate: closingDateObj }),
        include: { closedBy: { select: { fullName: true, role: true } } },
      }),
      prisma.dailyClosing.findMany({
        where: tenantScope({}),
        orderBy: [{ closingDate: "desc" }],
        take: 14,
        include: { closedBy: { select: { fullName: true, role: true } } },
      }),
    ]);

    return NextResponse.json({
      date: metrics.dateString,
      canViewProfit: includeProfit,
      summary: metrics.summary,
      actions: metrics.actions,
      existingClosing: existing ? sanitizeClosingRow(existing, includeProfit) : null,
      history: history.map((row) => sanitizeClosingRow(row, includeProfit)),
    });
  },
);

export const POST = withAnyPermission(
  ["pos:bill", "tenant:manage", "reports:gst"],
  async ({ session, tenantScope }, request: Request) => {
    const body = await request.json();
    const input = submitDailyClosingSchema.parse(body);

    const includeProfit = hasPermission(session.role, "purchase_rates:read");
    const expensesPaise = rupeesToPaise(input.expensesAmount);
    const actualCashPaise = rupeesToPaise(input.actualCash);

    const authoritative = await computeDayMetrics(
      session.tenantId,
      input.closingDate,
      true, // always persist exact accounting values server-side
      expensesPaise,
      actualCashPaise,
    );
    const closingDateObj = new Date(`${authoritative.dateString}T00:00:00.000Z`);

    const saved = await prisma.$transaction(async (tx) => {
      const duplicate = await tx.dailyClosing.findFirst({
        where: tenantScope({ closingDate: closingDateObj }),
        select: { id: true },
      });
      if (duplicate) {
        throw new DomainError(
          `Daily closing for ${authoritative.dateString} is already submitted.`,
          409,
        );
      }

      const closing = await tx.dailyClosing.create({
        data: {
          tenantId: session.tenantId,
          closingDate: closingDateObj,
          expectedCash: decimalFromPaise(rupeesToPaise(authoritative.summary.expectedCash)),
          actualCash: decimalFromPaise(actualCashPaise),
          cashVariance: decimalFromPaise(rupeesToPaise(authoritative.summary.cashVariance ?? "0")),
          expectedUpi: decimalFromPaise(rupeesToPaise(authoritative.summary.expectedUpi)),
          expectedCard: decimalFromPaise(rupeesToPaise(authoritative.summary.expectedCard)),
          expectedCredit: decimalFromPaise(rupeesToPaise(authoritative.summary.expectedCredit)),
          salesTotal: decimalFromPaise(rupeesToPaise(authoritative.summary.salesTotal)),
          returnsTotal: decimalFromPaise(rupeesToPaise(authoritative.summary.returnsTotal)),
          invoiceCount: authoritative.summary.invoiceCount,
          returnCount: authoritative.summary.returnCount,
          cogsTotal: decimalFromPaise(rupeesToPaise(authoritative.summary.cogsTotal ?? "0")),
          grossProfit: decimalFromPaise(rupeesToPaise(authoritative.summary.grossProfit ?? "0")),
          expensesAmount: decimalFromPaise(expensesPaise),
          netProfit: decimalFromPaise(rupeesToPaise(authoritative.summary.netProfit ?? "0")),
          expensesNote: input.expensesNote?.trim() || null,
          pendingShortbookCount: authoritative.actions.lowStockCount,
          nearExpiryCount: authoritative.actions.nearExpiryCount,
          expiredCount: authoritative.actions.expiredCount,
          refillsDueCount: 0,
          notes: input.notes?.trim() || null,
          closedById: session.userId,
        },
        include: { closedBy: { select: { fullName: true, role: true } } },
      });

      await tx.auditLog.create({
        data: {
          tenantId: session.tenantId,
          actorId: session.userId,
          actorRole: session.role,
          action: "DAILY_CLOSING_SUBMITTED",
          entityType: "daily_closings",
          entityId: closing.id,
          afterJson: {
            closingDate: authoritative.dateString,
            invoiceCount: closing.invoiceCount,
            returnCount: closing.returnCount,
            salesTotal: closing.salesTotal.toFixed(2),
            returnsTotal: closing.returnsTotal.toFixed(2),
            expectedCash: closing.expectedCash.toFixed(2),
            actualCash: closing.actualCash.toFixed(2),
            cashVariance: closing.cashVariance.toFixed(2),
            expensesAmount: closing.expensesAmount.toFixed(2),
          },
        },
      });

      return closing;
    });

    return NextResponse.json(
      {
        closing: sanitizeClosingRow(saved, includeProfit),
        canViewProfit: includeProfit,
      },
      { status: 201 },
    );
  },
);
