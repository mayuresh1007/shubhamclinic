import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionTokenEdge } from "@/lib/auth/edge-session";

const PROTECTED_API_PREFIXES = ["/api/patients", "/api/clinic", "/api/pharmacy"];
const PROTECTED_PAGE_PREFIXES = ["/clinic", "/pharmacy"];

function matchesPrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isProtectedApi = matchesPrefix(pathname, PROTECTED_API_PREFIXES);
  const isProtectedPage = matchesPrefix(pathname, PROTECTED_PAGE_PREFIXES);

  if (!isProtectedApi && !isProtectedPage) {
    return NextResponse.next();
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

  // Forward verified session metadata in request headers (still re-verified against DB in route handlers)
  const requestHeaders = new Headers(request.headers);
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
    "/clinic/:path*",
    "/pharmacy/:path*",
    "/api/clinic/:path*",
    "/api/patients/:path*",
    "/api/pharmacy/:path*",
  ],
};
