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

describe("Pharmacy RBAC boundaries & middleware isolation", () => {
  beforeEach(() => {
    process.env.SESSION_SECRET = TEST_SECRET;
    mockGetVerifiedServerSession.mockReset();
  });

  it("blocks unauthenticated requests to /pharmacy UI and /api/pharmacy APIs", async () => {
    const apiReq = new NextRequest("http://localhost:3000/api/pharmacy/invoices");
    const apiRes = await middleware(apiReq);
    expect(apiRes.status).toBe(401);

    const pageReq = new NextRequest("http://localhost:3000/pharmacy/grn");
    const pageRes = await middleware(pageReq);
    expect(pageRes.status).toBe(307);
    expect(pageRes.headers.get("location")).toContain("/login?next=%2Fpharmacy%2Fgrn");
  });

  it("restricts POS billing to PHARMACIST/OWNER and GRN entry to INVENTORY_MANAGER/OWNER", async () => {
    const makeSession = (role: UserRole) => ({
      userId: `u_${role.toLowerCase()}`,
      tenantId: "tenant_clinic_1",
      role,
      fullName: `User ${role}`,
      email: `${role.toLowerCase()}@example.com`,
      doctorQualification: null,
      medicalCouncilRegNo: null,
      tokenVersion: 0,
      iat: 1,
      exp: 9999999999,
    });

    const posHandler = withPermission("pos:bill", async () => NextResponse.json({ ok: true }));
    const grnHandler = withPermission("inventory:grn", async () => NextResponse.json({ ok: true }));
    const catalogHandler = withAnyPermission(
      ["pos:bill", "inventory:grn"],
      async ({ tenantScope }) => NextResponse.json({ scoped: tenantScope({ tenantId: "evil" }) }),
    );

    mockGetVerifiedServerSession.mockResolvedValue(makeSession("PHARMACIST"));
    expect((await posHandler()).status).toBe(200);
    expect((await grnHandler()).status).toBe(403);
    expect((await catalogHandler()).status).toBe(200);

    mockGetVerifiedServerSession.mockResolvedValue(makeSession("INVENTORY_MANAGER"));
    expect((await posHandler()).status).toBe(403);
    expect((await grnHandler()).status).toBe(200);
    const catBody = (await (await catalogHandler()).json()) as { scoped: { tenantId: string } };
    expect(catBody.scoped.tenantId).toBe("tenant_clinic_1");

    mockGetVerifiedServerSession.mockResolvedValue(makeSession("DOCTOR"));
    expect((await posHandler()).status).toBe(403);
    expect((await grnHandler()).status).toBe(403);
    expect((await catalogHandler()).status).toBe(403);

    mockGetVerifiedServerSession.mockResolvedValue(makeSession("OWNER"));
    expect((await posHandler()).status).toBe(200);
    expect((await grnHandler()).status).toBe(200);
  });
});
