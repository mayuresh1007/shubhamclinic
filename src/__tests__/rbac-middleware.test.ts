import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import type { UserRole } from "@prisma/client";
import { signSessionToken } from "@/lib/auth/session";
import { verifySessionTokenEdge } from "@/lib/auth/edge-session";
import { middleware } from "@/middleware";

const TEST_SECRET = "unit-test-hmac-secret-with-more-than-32-chars!!";

const mockGetVerifiedServerSession = vi.fn();
vi.mock("@/lib/auth/server-session", () => ({
  getVerifiedServerSession: () => mockGetVerifiedServerSession(),
}));

import { withPermission } from "@/lib/auth/api-guard";

describe("Edge middleware & server RBAC role boundaries", () => {
  beforeEach(() => {
    process.env.SESSION_SECRET = TEST_SECRET;
    mockGetVerifiedServerSession.mockReset();
  });

  it("verifies Node-signed HMAC tokens in Edge Web Crypto verifier", async () => {
    const token = signSessionToken(
      { userId: "u1", tenantId: "tenant_a", role: "DOCTOR", tokenVersion: 2 },
      { secret: TEST_SECRET },
    );

    const verified = await verifySessionTokenEdge(token, { secret: TEST_SECRET });
    expect(verified?.userId).toBe("u1");
    expect(verified?.tenantId).toBe("tenant_a");
    expect(verified?.role).toBe("DOCTOR");
    expect(verified?.tokenVersion).toBe(2);

    const [encoded, sig] = token.split(".");
    expect(await verifySessionTokenEdge(`${encoded}.${sig}bad`, { secret: TEST_SECRET })).toBeNull();
  });

  it("blocks unauthenticated requests in Next.js middleware (401 API, /login redirect UI)", async () => {
    const apiReq = new NextRequest("http://localhost:3000/api/patients/search?q=9820");
    const apiRes = await middleware(apiReq);
    expect(apiRes.status).toBe(401);

    const pageReq = new NextRequest("http://localhost:3000/clinic");
    const pageRes = await middleware(pageReq);
    expect(pageRes.status).toBe(307);
    expect(pageRes.headers.get("location")).toContain("/login?next=%2Fclinic");
  });

  it("forwards verified tenant and role headers when session cookie is valid", async () => {
    const token = signSessionToken(
      { userId: "u_doc", tenantId: "tenant_alpha", role: "DOCTOR", tokenVersion: 0 },
      { secret: TEST_SECRET },
    );
    const req = new NextRequest("http://localhost:3000/api/clinic/queue", {
      headers: { cookie: `cm_session=${token}` },
    });
    const res = await middleware(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-request-x-verified-tenant-id")).toBe("tenant_alpha");
    expect(res.headers.get("x-middleware-request-x-verified-role")).toBe("DOCTOR");
  });

  it("enforces role boundaries and tenant isolation across all 6 roles via withPermission", async () => {
    const makeSession = (role: UserRole, tenantId = "tenant_a") => ({
      userId: `user_${role.toLowerCase()}`,
      tenantId,
      role,
      fullName: `Test ${role}`,
      email: `${role.toLowerCase()}@example.com`,
      doctorQualification: role === "DOCTOR" ? "MBBS" : null,
      medicalCouncilRegNo: role === "DOCTOR" ? "MMC-123" : null,
      tokenVersion: 0,
      iat: 1,
      exp: 9999999999,
    });

    const erxHandler = withPermission("prescriptions:write", async ({ tenantScope }) => {
      // Simulate payload attempting to spoof tenantId -> tenantScope must override it
      const scoped = tenantScope({ tenantId: "tenant_evil_spoof", id: "rx_1" });
      return NextResponse.json({ scoped });
    });

    const opdHandler = withPermission("consultations:write", async ({ tenantScope }) => {
      return NextResponse.json({ scoped: tenantScope({}) });
    });

    // 1. Unauthenticated -> 401
    mockGetVerifiedServerSession.mockResolvedValue(null);
    expect((await erxHandler()).status).toBe(401);

    // 2. RECEPTIONIST: allowed OPD queue, blocked (403) from authoring e-Rx
    mockGetVerifiedServerSession.mockResolvedValue(makeSession("RECEPTIONIST"));
    expect((await opdHandler()).status).toBe(200);
    expect((await erxHandler()).status).toBe(403);

    // 3. PHARMACIST: blocked (403) from both OPD queue & authoring e-Rx
    mockGetVerifiedServerSession.mockResolvedValue(makeSession("PHARMACIST"));
    expect((await opdHandler()).status).toBe(403);
    expect((await erxHandler()).status).toBe(403);

    // 4. INVENTORY_MANAGER & ACCOUNTANT: blocked (403) from OPD & e-Rx
    for (const role of ["INVENTORY_MANAGER", "ACCOUNTANT"] as const) {
      mockGetVerifiedServerSession.mockResolvedValue(makeSession(role));
      expect((await opdHandler()).status).toBe(403);
      expect((await erxHandler()).status).toBe(403);
    }

    // 5. DOCTOR & OWNER: allowed e-Rx and tenantId spoof is overwritten by session.tenantId
    for (const role of ["DOCTOR", "OWNER"] as const) {
      mockGetVerifiedServerSession.mockResolvedValue(makeSession(role, "tenant_real"));
      const res = await erxHandler();
      expect(res.status).toBe(200);
      const body = (await res.json()) as { scoped: { tenantId: string } };
      expect(body.scoped.tenantId).toBe("tenant_real");
    }
  });
});
