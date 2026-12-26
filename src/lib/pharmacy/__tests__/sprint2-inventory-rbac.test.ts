import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import type { UserRole } from "@prisma/client";

const mockGetVerifiedServerSession = vi.fn();
vi.mock("@/lib/auth/server-session", () => ({
  getVerifiedServerSession: () => mockGetVerifiedServerSession(),
}));

import { withPermission } from "@/lib/auth/api-guard";
import { createStockAdjustmentSchema } from "@/lib/validation/inventory";

describe("Sprint 2 inventory adjustments & audit RBAC", () => {
  beforeEach(() => {
    mockGetVerifiedServerSession.mockReset();
  });

  it("restricts stock adjustments & audits to OWNER and INVENTORY_MANAGER", async () => {
    const makeSession = (role: UserRole) => ({
      userId: `u_${role}`,
      tenantId: "tenant_single_store",
      role,
      fullName: role,
      email: `${role.toLowerCase()}@example.com`,
      doctorQualification: null,
      medicalCouncilRegNo: null,
      tokenVersion: 0,
      iat: 1,
      exp: 9999999999,
    });

    const adjustHandler = withPermission("inventory:adjust", async () =>
      NextResponse.json({ ok: true }),
    );

    mockGetVerifiedServerSession.mockResolvedValue(makeSession("OWNER"));
    expect((await adjustHandler()).status).toBe(200);

    mockGetVerifiedServerSession.mockResolvedValue(makeSession("INVENTORY_MANAGER"));
    expect((await adjustHandler()).status).toBe(200);

    mockGetVerifiedServerSession.mockResolvedValue(makeSession("PHARMACIST"));
    expect((await adjustHandler()).status).toBe(403);

    mockGetVerifiedServerSession.mockResolvedValue(makeSession("ACCOUNTANT"));
    expect((await adjustHandler()).status).toBe(403);

    mockGetVerifiedServerSession.mockResolvedValue(makeSession("DOCTOR"));
    expect((await adjustHandler()).status).toBe(403);
  });

  it("enforces mandatory reason codes and rejects positive damage/write-off deltas", () => {
    expect(
      createStockAdjustmentSchema.safeParse({
        batchId: "b1",
        deltaUnits: 5,
        reasonCode: "EXPIRED_WRITEOFF",
      }).success,
    ).toBe(false);

    expect(
      createStockAdjustmentSchema.safeParse({
        batchId: "b1",
        deltaUnits: 0,
        reasonCode: "RECALL_QUARANTINE",
        quarantineAction: "NONE",
      }).success,
    ).toBe(false);

    expect(
      createStockAdjustmentSchema.safeParse({
        batchId: "b1",
        deltaUnits: 0,
        reasonCode: "EXPIRED_WRITEOFF",
        quarantineAction: "QUARANTINE",
      }).success,
    ).toBe(true);
  });
});
