import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthorizationError, hasPermission, requirePermission, scopeToTenant, type Permission } from "./rbac";
import { getVerifiedServerSession, type VerifiedServerSession } from "./server-session";

export class DomainError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export interface ApiContext {
  session: VerifiedServerSession;
  tenantScope: <T extends Record<string, unknown>>(where?: T) => T & { tenantId: string };
}

/**
 * Masks sensitive mobile numbers in logs (e.g., 9820012345 -> ******2345).
 * Safely handles patients registered without a mobile number.
 */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) {
    return "NONE";
  }
  const clean = phone.trim();
  if (!clean) {
    return "NONE";
  }
  if (clean.length <= 4) {
    return "****";
  }
  return `${"*".repeat(clean.length - 4)}${clean.slice(-4)}`;
}

function handleApiError(error: unknown): NextResponse {
  if (error instanceof AuthorizationError) {
    return NextResponse.json({ error: error.message }, { status: error.statusCode });
  }
  if (error instanceof DomainError) {
    return NextResponse.json({ error: error.message }, { status: error.statusCode });
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Validation failed.",
        issues: error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 },
    );
  }

  console.error("Unhandled API error:", error instanceof Error ? error.message : "unknown");
  return NextResponse.json({ error: "Internal server error." }, { status: 500 });
}

/**
 * Wraps Next.js Route Handlers with:
 * 1. Verified server session check (401 if unauthenticated or revoked)
 * 2. Server-side RBAC permission check (403 if role lacks permission)
 * 3. Tenant-isolation helper (`tenantScope`) derived strictly from session
 * 4. Uniform Zod / Authorization / Domain error responses
 */
export function withPermission<TArgs extends unknown[]>(
  permission: Permission,
  handler: (ctx: ApiContext, ...args: TArgs) => Promise<NextResponse>,
) {
  return async (...args: TArgs): Promise<NextResponse> => {
    try {
      const session = await getVerifiedServerSession();
      requirePermission(session, permission);

      const verified = session as VerifiedServerSession;
      return await handler(
        {
          session: verified,
          tenantScope: (where) => scopeToTenant(verified, where),
        },
        ...args,
      );
    } catch (error) {
      return handleApiError(error);
    }
  };
}

/**
 * Variant of `withPermission` allowing callers holding ANY one of `permissions`.
 */
export function withAnyPermission<TArgs extends unknown[]>(
  permissions: readonly Permission[],
  handler: (ctx: ApiContext, ...args: TArgs) => Promise<NextResponse>,
) {
  return async (...args: TArgs): Promise<NextResponse> => {
    try {
      const session = await getVerifiedServerSession();
      if (!session) {
        throw new AuthorizationError("Authentication required.", 401);
      }
      const allowed = permissions.some((p) => hasPermission(session.role, p));
      if (!allowed) {
        throw new AuthorizationError(
          `Role ${session.role} is not authorized for this resource.`,
          403,
        );
      }

      return await handler(
        {
          session,
          tenantScope: (where) => scopeToTenant(session, where),
        },
        ...args,
      );
    } catch (error) {
      return handleApiError(error);
    }
  };
}
