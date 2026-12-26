import { cache } from "react";
import { prisma } from "@/lib/db";
import { getVerifiedServerSession } from "@/lib/auth/server-session";
import { resolveStoreBrand, type ResolvedStoreBrand } from "./store-brand";

/**
 * Loads the active store's display brand from PostgreSQL (single-store default
 * if unauthenticated or before DB seeding). Wrapped in React `cache()` so
 * multiple Server Components share one query per request.
 */
export const getServerStoreBrand = cache(async (): Promise<ResolvedStoreBrand> => {
  try {
    const session = await getVerifiedServerSession();
    if (session?.tenantId) {
      const tenant = await prisma.tenant.findUnique({
        where: { id: session.tenantId },
        select: { name: true },
      });
      if (tenant?.name) {
        return resolveStoreBrand(tenant.name);
      }
    }

    const primary = await prisma.tenant.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: "asc" },
      select: { name: true },
    });
    return resolveStoreBrand(primary?.name);
  } catch {
    return resolveStoreBrand();
  }
});
