import { headers } from "next/headers";
import { resolveAppSurfaceFromHost, type AppSurface } from "@/lib/domain/app-surface";

/**
 * Reads the active `AppSurface` in Server Components / Route Handlers.
 * Prefers the `x-app-surface` header set by Edge middleware, falling back to `host`.
 */
export async function getRequestAppSurface(): Promise<AppSurface> {
  const hdrs = await headers();
  const headerSurface = hdrs.get("x-app-surface");
  if (headerSurface === "CLINIC" || headerSurface === "PHARMACY" || headerSurface === "COMBINED") {
    return headerSurface;
  }
  return resolveAppSurfaceFromHost(hdrs.get("host"));
}
