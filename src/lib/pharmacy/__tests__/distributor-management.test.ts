import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import type { UserRole } from "@prisma/client";
import {
  distributorInputSchema,
  updateDistributorInputSchema,
} from "@/lib/validation/pharmacy";

const mockGetVerifiedServerSession = vi.fn();
vi.mock("@/lib/auth/server-session", () => ({
  getVerifiedServerSession: () => mockGetVerifiedServerSession(),
}));

import { withAnyPermission } from "@/lib/auth/api-guard";

describe("Distributor validation & RBAC boundaries", () => {
  beforeEach(() => {
    mockGetVerifiedServerSession.mockReset();
  });

  it("validates Indian GSTIN and auto-derives 2-digit stateCode", () => {
    const parsed = distributorInputSchema.parse({
      name: "Sahyadri Pharma Agencies",
      gstin: "27aabcs1234d1z5",
      drugLicenseNo: "MH-MUM-20B-2025-1102",
      phone: "9820055443",
      email: "orders@sahyadri.example",
      address: "Unit 4, Pharma Trade Center, Mumbai 400069",
    });

    expect(parsed.gstin).toBe("27AABCS1234D1Z5");
    expect(parsed.stateCode).toBe("27");
  });

  it("rejects invalid GSTIN or mismatched stateCode", () => {
    expect(() =>
      distributorInputSchema.parse({
        name: "Bad GSTIN Agency",
        gstin: "INVALID123",
        drugLicenseNo: "MH-20B-001",
        phone: "9820055443",
        address: "123 Market Road, Pune 411001",
      }),
    ).toThrow();

    expect(() =>
      distributorInputSchema.parse({
        name: "Mismatch State Agency",
        gstin: "24AABCG9012M1Z9",
        stateCode: "27",
        drugLicenseNo: "GJ-20B-001",
        phone: "9825099002",
        address: "GIDC Industrial Estate, Ahmedabad",
      }),
    ).toThrow(/must match the first 2 digits/);
  });

  it("supports partial updates and deactivation via updateDistributorInputSchema", () => {
    const deactivation = updateDistributorInputSchema.parse({ isActive: false });
    expect(deactivation.isActive).toBe(false);
  });

  it("allows only INVENTORY_MANAGER and OWNER to create/update distributors and scopes by tenant", async () => {
    const makeSession = (role: UserRole, tenantId = "tenant_store_1") => ({
      userId: `u_${role.toLowerCase()}`,
      tenantId,
      role,
      fullName: `User ${role}`,
      email: `${role.toLowerCase()}@example.com`,
      doctorQualification: null,
      medicalCouncilRegNo: null,
      tokenVersion: 0,
      iat: 1,
      exp: 9999999999,
    });

    const handler = withAnyPermission(["inventory:grn", "tenant:manage"], async ({ tenantScope }) =>
      NextResponse.json({ scoped: tenantScope({ tenantId: "spoofed_tenant" }) }),
    );

    mockGetVerifiedServerSession.mockResolvedValue(null);
    expect((await handler()).status).toBe(401);

    for (const deniedRole of ["PHARMACIST", "DOCTOR", "RECEPTIONIST", "ACCOUNTANT"] as const) {
      mockGetVerifiedServerSession.mockResolvedValue(makeSession(deniedRole));
      expect((await handler()).status).toBe(403);
    }

    for (const allowedRole of ["INVENTORY_MANAGER", "OWNER"] as const) {
      mockGetVerifiedServerSession.mockResolvedValue(makeSession(allowedRole, "tenant_real_99"));
      const res = await handler();
      expect(res.status).toBe(200);
      const body = (await res.json()) as { scoped: { tenantId: string } };
      expect(body.scoped.tenantId).toBe("tenant_real_99");
    }
  });
});
