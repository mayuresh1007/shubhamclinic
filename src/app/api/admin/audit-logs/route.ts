import { AuditAction, Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withPermission } from "@/lib/auth/api-guard";
import { getIstDayBoundsUtc } from "@/lib/domain/ist-date";

const VALID_ACTIONS = new Set<string>(Object.values(AuditAction));

export const GET = withPermission("audit_logs:read", async ({ tenantScope }, request: Request) => {
  const url = new URL(request.url);
  const actionParam = url.searchParams.get("action")?.trim() ?? "";
  const entityType = url.searchParams.get("entityType")?.trim() ?? "";
  const from = url.searchParams.get("from")?.trim() ?? "";
  const to = url.searchParams.get("to")?.trim() ?? "";
  const limitRaw = Number(url.searchParams.get("limit") ?? "100");
  const take = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 300) : 100;

  const where: Prisma.AuditLogWhereInput = {};
  if (actionParam && VALID_ACTIONS.has(actionParam)) {
    where.action = actionParam as AuditAction;
  }
  if (entityType) {
    where.entityType = entityType;
  }
  if (from || to) {
    const createdAt: Prisma.DateTimeFilter = {};
    if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
      createdAt.gte = getIstDayBoundsUtc(from).start;
    }
    if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
      createdAt.lte = getIstDayBoundsUtc(to).end;
    }
    where.createdAt = createdAt;
  }

  const logs = await prisma.auditLog.findMany({
    where: tenantScope(where),
    orderBy: [{ createdAt: "desc" }],
    take,
    include: {
      actor: {
        select: { fullName: true, email: true, role: true },
      },
    },
  });

  return NextResponse.json({
    logs: logs.map((log) => ({
      id: log.id,
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId,
      actorRole: log.actorRole,
      actorName: log.actor?.fullName ?? "System",
      actorEmail: log.actor?.email ?? null,
      beforeJson: log.beforeJson,
      afterJson: log.afterJson,
      reason: log.reason,
      createdAt: log.createdAt.toISOString(),
    })),
    availableActions: Array.from(VALID_ACTIONS),
  });
});
