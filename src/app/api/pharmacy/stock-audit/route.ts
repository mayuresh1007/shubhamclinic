import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, withPermission } from "@/lib/auth/api-guard";
import {
  formatSequentialDocNumber,
  getIndianFiscalYear,
  getNextSequenceNumber,
} from "@/lib/domain/invoice-number";
import { createStockAuditSessionSchema } from "@/lib/validation/inventory";

export const GET = withPermission("inventory:adjust", async ({ tenantScope }) => {
  const [sessions, rackRows] = await Promise.all([
    prisma.stockAuditSession.findMany({
      where: tenantScope({}),
      orderBy: [{ createdAt: "desc" }],
      take: 30,
      include: {
        createdBy: { select: { fullName: true } },
        _count: { select: { lines: true } },
      },
    }),
    prisma.inventoryBatch.findMany({
      where: tenantScope({ isActive: true, rackLocation: { not: null } }),
      distinct: ["rackLocation"],
      select: { rackLocation: true },
      orderBy: { rackLocation: "asc" },
    }),
  ]);

  return NextResponse.json({
    sessions: sessions.map((s) => ({
      id: s.id,
      auditNumber: s.auditNumber,
      rackFilter: s.rackFilter,
      status: s.status,
      notes: s.notes,
      lineCount: s._count.lines,
      createdByName: s.createdBy.fullName,
      completedAt: s.completedAt?.toISOString() ?? null,
      createdAt: s.createdAt.toISOString(),
    })),
    racks: rackRows.map((r) => r.rackLocation).filter((v): v is string => Boolean(v)),
  });
});

export const POST = withPermission(
  "inventory:adjust",
  async ({ session, tenantScope }, request: Request) => {
    const body = await request.json();
    const input = createStockAuditSessionSchema.parse(body);

    const created = await prisma.$transaction(async (tx) => {
      const rackFilter = input.rackFilter.trim().toUpperCase();
      const batches = await tx.inventoryBatch.findMany({
        where: tenantScope({
          isActive: true,
          ...(rackFilter !== "ALL"
            ? { rackLocation: { equals: rackFilter, mode: Prisma.QueryMode.insensitive } }
            : {}),
        }),
        include: {
          medicine: { select: { id: true, brandName: true } },
        },
        orderBy: [{ rackLocation: "asc" }, { medicine: { brandName: "asc" } }],
      });

      if (batches.length === 0) {
        throw new DomainError(`No active batches found for rack "${rackFilter}".`, 400);
      }

      const fy = getIndianFiscalYear();
      const [count, latest] = await Promise.all([
        tx.stockAuditSession.count({ where: tenantScope({}) }),
        tx.stockAuditSession.findFirst({
          where: tenantScope({ auditNumber: { startsWith: `AUD/${fy}/` } }),
          orderBy: { auditNumber: "desc" },
          select: { auditNumber: true },
        }),
      ]);
      const seq = getNextSequenceNumber([latest?.auditNumber], count);
      const auditNumber = formatSequentialDocNumber("AUD", fy, seq);

      const sessionRow = await tx.stockAuditSession.create({
        data: {
          tenantId: session.tenantId,
          auditNumber,
          rackFilter,
          status: "OPEN",
          notes: input.notes || null,
          createdById: session.userId,
          lines: {
            create: batches.map((b) => ({
              tenantId: session.tenantId,
              medicineId: b.medicineId,
              batchId: b.id,
              rackLocation: b.rackLocation,
              systemUnits: b.availableUnits,
              countedUnits: b.availableUnits,
              varianceUnits: 0,
            })),
          },
        },
        include: { _count: { select: { lines: true } } },
      });

      return {
        id: sessionRow.id,
        auditNumber: sessionRow.auditNumber,
        rackFilter: sessionRow.rackFilter,
        status: sessionRow.status,
        lineCount: sessionRow._count.lines,
      };
    });

    return NextResponse.json({ session: created }, { status: 201 });
  },
);
