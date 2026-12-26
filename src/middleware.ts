import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionTokenEdge } from "@/lib/auth/edge-session";
import {
  defaultRouteForRole,
  isPathAllowedOnSurface,
  isRoleAllowedOnSurface,
  resolveAppSurfaceFromHost,
} from "@/lib/domain/app-surface";

const PROTECTED_API_PREFIXES = ["/api/patients", "/api/clinic", "/api/pharmacy", "/api/admin"];
const PROTECTED_PAGE_PREFIXES = ["/clinic", "/pharmacy", "/setup", "/admin"];

function matchesPrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const surface = resolveAppSurfaceFromHost(request.headers.get("host"));
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-app-surface", surface);

  const isProtectedApi = matchesPrefix(pathname, PROTECTED_API_PREFIXES);
  const isProtectedPage = matchesPrefix(pathname, PROTECTED_PAGE_PREFIXES);

  // Enforce hard host-based surface isolation when CLINIC_HOSTS / PHARMACY_HOSTS are configured
  if (surface !== "COMBINED" && !isPathAllowedOnSurface(pathname, surface)) {
    if (isProtectedApi) {
      const targetLabel = surface === "CLINIC" ? "Medical Store" : "Clinic";
      return NextResponse.json(
        { error: `${targetLabel} API is disabled on this host.` },
        { status: 403 },
      );
    }
    const home = surface === "CLINIC" ? "/clinic" : "/pharmacy";
    return NextResponse.redirect(new URL(home, request.url));
  }

  // Root path redirect on dedicated clinic/pharmacy hosts
  if (pathname === "/" && surface !== "COMBINED") {
    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    const session = await verifySessionTokenEdge(token);
    if (session && isRoleAllowedOnSurface(session.role, surface)) {
      return NextResponse.redirect(new URL(defaultRouteForRole(session.role, surface), request.url));
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (!isProtectedApi && !isProtectedPage) {
    return NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionTokenEdge(token);

  if (!session) {
    if (isProtectedApi) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (!isRoleAllowedOnSurface(session.role, surface)) {
    if (isProtectedApi) {
      return NextResponse.json(
        { error: `Role ${session.role} is not authorized on the ${surface} host.` },
        { status: 403 },
      );
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("error", "wrong_app");
    return NextResponse.redirect(loginUrl);
  }

  // Forward verified session metadata in request headers (still re-verified against DB in route handlers)
  requestHeaders.set("x-verified-user-id", session.userId);
  requestHeaders.set("x-verified-tenant-id", session.tenantId);
  requestHeaders.set("x-verified-role", session.role);

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
}

export const config = {
  matcher: [
    "/",
    "/login",
    "/api/auth/:path*",
    "/clinic/:path*",
    "/pharmacy/:path*",
    "/api/clinic/:path*",
    "/api/patients/:path*",
    "/api/pharmacy/:path*",
    "/setup",
    "/setup/:path*",
    "/admin/:path*",
    "/api/admin/:path*",
  ],
};
