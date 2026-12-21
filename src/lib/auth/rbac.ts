import type { UserRole } from "@prisma/client";
import type { SessionPayload } from "./session";

export const ALL_ROLES = [
  "OWNER",
  "DOCTOR",
  "RECEPTIONIST",
  "PHARMACIST",
  "INVENTORY_MANAGER",
  "ACCOUNTANT",
] as const satisfies readonly UserRole[];

export type Permission =
  | "tenant:manage"
  | "users:manage"
  | "purchase_rates:read"
  | "patients:write"
  | "consultations:write"
  | "prescriptions:write"
  | "pos:bill"
  | "pos:return"
  | "h1_register:read"
  | "h1_register:write"
  | "inventory:grn"
  | "inventory:adjust"
  | "reports:gst"
  | "audit_logs:read";

const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  OWNER: [
    "tenant:manage",
    "users:manage",
    "purchase_rates:read",
    "patients:write",
    "consultations:write",
    "prescriptions:write",
    "pos:bill",
    "pos:return",
    "h1_register:read",
    "h1_register:write",
    "inventory:grn",
    "inventory:adjust",
    "reports:gst",
    "audit_logs:read",
  ],
  DOCTOR: ["patients:write", "consultations:write", "prescriptions:write", "h1_register:read"],
  RECEPTIONIST: ["patients:write", "consultations:write"],
  PHARMACIST: ["pos:bill", "pos:return", "h1_register:read", "h1_register:write"],
  INVENTORY_MANAGER: ["inventory:grn", "inventory:adjust", "h1_register:read"],
  ACCOUNTANT: ["reports:gst", "h1_register:read", "audit_logs:read"],
};

export class AuthorizationError extends Error {
  constructor(message: string, public readonly statusCode = 403) {
    super(message);
    this.name = "AuthorizationError";
  }
}

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/**
 * Enforces RBAC at the server/API boundary.
 */
export function requirePermission(
  session: SessionPayload | null,
  permission: Permission,
): SessionPayload {
  if (!session) {
    throw new AuthorizationError("Authentication required.", 401);
  }
  if (!hasPermission(session.role, permission)) {
    throw new AuthorizationError(
      `Role ${session.role} is not authorized for ${permission}.`,
      403,
    );
  }
  return session;
}

/**
 * Always derives tenant scope from the verified session — never from request payload.
 */
export function scopeToTenant<T extends Record<string, unknown>>(
  session: SessionPayload,
  where?: T,
): T & { tenantId: string } {
  if (!session.tenantId) {
    throw new AuthorizationError("Missing tenant scope in session.", 401);
  }
  // Overwrite any accidentally passed tenantId so payloads can never override isolation.
  return {
    ...(where ?? ({} as T)),
    tenantId: session.tenantId,
  };
}
