import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  AuthorizationError,
  ALL_ROLES,
  hasPermission,
  requirePermission,
  scopeToTenant,
} from "@/lib/auth/rbac";
import { signSessionToken, verifySessionToken } from "@/lib/auth/session";

const TEST_SECRET = "unit-test-hmac-secret-with-more-than-32-chars!!";

describe("auth, HMAC session, RBAC, and tenant isolation", () => {
  it("hashes and verifies passwords with scrypt", () => {
    const hash = hashPassword("StrongPass@2026");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("StrongPass@2026", hash)).toBe(true);
    expect(verifyPassword("WrongPass@2026", hash)).toBe(false);
  });

  it("signs, verifies, and rejects tampered or expired HMAC session tokens", () => {
    const token = signSessionToken(
      { userId: "u1", tenantId: "t1", role: "PHARMACIST", tokenVersion: 0 },
      { secret: TEST_SECRET, nowSeconds: 1000, ttlSeconds: 60 },
    );

    const verified = verifySessionToken(token, { secret: TEST_SECRET, nowSeconds: 1030 });
    expect(verified?.userId).toBe("u1");
    expect(verified?.tenantId).toBe("t1");
    expect(verified?.role).toBe("PHARMACIST");

    // Expired
    expect(verifySessionToken(token, { secret: TEST_SECRET, nowSeconds: 1061 })).toBeNull();

    // Tampered payload
    const [payload, sig] = token.split(".");
    const tampered = `${payload}x.${sig}`;
    expect(verifySessionToken(tampered, { secret: TEST_SECRET, nowSeconds: 1030 })).toBeNull();
  });

  it("enforces all 6 RBAC roles and keeps purchase rates Owner-only", () => {
    expect(ALL_ROLES).toHaveLength(6);
    expect(hasPermission("OWNER", "purchase_rates:read")).toBe(true);

    for (const role of ALL_ROLES) {
      if (role !== "OWNER") {
        expect(hasPermission(role, "purchase_rates:read")).toBe(false);
      }
    }

    const receptionistSession = {
      userId: "u2",
      tenantId: "t1",
      role: "RECEPTIONIST" as const,
      tokenVersion: 0,
      iat: 1,
      exp: 9999999999,
    };
    expect(() => requirePermission(receptionistSession, "pos:bill")).toThrow(AuthorizationError);
    expect(() => requirePermission(null, "pos:bill")).toThrow(AuthorizationError);
  });

  it("overrides any untrusted tenantId with the verified session tenantId", () => {
    const session = {
      userId: "u1",
      tenantId: "tenant_verified",
      role: "PHARMACIST" as const,
      tokenVersion: 0,
      iat: 1,
      exp: 9999999999,
    };
    const scoped = scopeToTenant(session, { tenantId: "tenant_spoofed", id: "inv_1" });
    expect(scoped.tenantId).toBe("tenant_verified");
    expect(scoped.id).toBe("inv_1");
  });
});
