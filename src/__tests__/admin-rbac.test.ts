import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import type { UserRole } from "@prisma/client";
import { middleware } from "@/middleware";

const TEST_SECRET = "unit-test-hmac-secret-with-more-than-32-chars!!";
const mockGetVerifiedServerSession = vi.fn();

vi.mock("@/lib/auth/server-session", () => ({
  getVerifiedServerSession: () => mockGetVerifiedServerSession(),
}));

import { withAnyPermission, withPermission } from "@/lib/auth/api-guard";

describe("Sprint 1 Admin & Medicine Master RBAC boundaries", () => {
  beforeEach(() => {
    process.env.SESSION_SECRET = TEST_SECRET;
    mockGetVerifiedServerSession.mockReset();
  });

  it("blocks unauthenticated requests to /setup, /admin/*, and /api/admin/*", async () => {
    const setupRes = await middleware(new NextRequest("http://localhost:3000/setup"));
    expect(setupRes.status).toBe(307);
    expect(setupRes.headers.get("location")).toContain("/login?next=%2Fsetup");

    const staffRes = await middleware(new NextRequest("http://localhost:3000/admin/staff"));
    expect(staffRes.status).toBe(307);
    expect(staffRes.headers.get("location")).toContain("/login?next=%2Fadmin%2Fstaff");

    const apiRes = await middleware(new NextRequest("http://localhost:3000/api/admin/settings"));
    expect(apiRes.status).toBe(401);
  });

  it("enforces OWNER-only settings/staff, OWNER+ACCOUNTANT audit logs, and OWNER+INVENTORY_MANAGER medicine master", async () => {
    const makeSession = (role: UserRole) => ({
      userId: `u_${role.toLowerCase()}`,
      tenantId: "tenant_single_store",
      role,
      fullName: `User ${role}`,
      email: `${role.toLowerCase()}@example.com`,
      doctorQualification: null,
      medicalCouncilRegNo: null,
      tokenVersion: 0,
      iat: 1,
      exp: 9999999999,
    });

    const settingsHandler = withPermission("tenant:manage", async () => NextResponse.json({ ok: true }));
    const staffHandler = withPermission("users:manage", async () => NextResponse.json({ ok: true }));
    const auditHandler = withPermission("audit_logs:read", async () => NextResponse.json({ ok: true }));
    const medicinesHandler = withAnyPermission(["inventory:grn", "tenant:manage"], async () =>
      NextResponse.json({ ok: true }),
    );

    mockGetVerifiedServerSession.mockResolvedValue(makeSession("OWNER"));
    expect((await settingsHandler()).status).toBe(200);
    expect((await staffHandler()).status).toBe(200);
    expect((await auditHandler()).status).toBe(200);
    expect((await medicinesHandler()).status).toBe(200);

    mockGetVerifiedServerSession.mockResolvedValue(makeSession("ACCOUNTANT"));
    expect((await settingsHandler()).status).toBe(403);
    expect((await staffHandler()).status).toBe(403);
    expect((await auditHandler()).status).toBe(200);
    expect((await medicinesHandler()).status).toBe(403);

    mockGetVerifiedServerSession.mockResolvedValue(makeSession("INVENTORY_MANAGER"));
    expect((await settingsHandler()).status).toBe(403);
    expect((await staffHandler()).status).toBe(403);
    expect((await auditHandler()).status).toBe(403);
    expect((await medicinesHandler()).status).toBe(200);

    mockGetVerifiedServerSession.mockResolvedValue(makeSession("PHARMACIST"));
    expect((await settingsHandler()).status).toBe(403);
    expect((await staffHandler()).status).toBe(403);
    expect((await auditHandler()).status).toBe(403);
    expect((await medicinesHandler()).status).toBe(403);
  });
});
