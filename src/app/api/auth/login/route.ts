import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/auth/password";
import {
  SESSION_COOKIE_NAME,
  getSessionCookieOptions,
  signSessionToken,
} from "@/lib/auth/session";
import {
  defaultRouteForRole,
  isRoleAllowedOnSurface,
  resolveAppSurfaceFromHost,
} from "@/lib/domain/app-surface";
import { loginSchema } from "@/lib/validation/clinic";

export async function POST(request: Request) {
  try {
    const surface = resolveAppSurfaceFromHost(request.headers.get("host"));
    const body = await request.json();
    const { email, password } = loginSchema.parse(body);

    const user = await prisma.user.findFirst({
      where: {
        email: email.toLowerCase(),
        isActive: true,
        tenant: { isActive: true },
      },
      include: {
        tenant: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    if (!user || !verifyPassword(password, user.passwordHash)) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    if (!isRoleAllowedOnSurface(user.role, surface)) {
      const otherApp = surface === "CLINIC" ? "Medical Store" : "Clinic";
      return NextResponse.json(
        {
          error: `Role ${user.role} cannot sign in on this portal. Please use the ${otherApp} app.`,
        },
        { status: 403 },
      );
    }

    const token = signSessionToken({
      userId: user.id,
      tenantId: user.tenantId,
      role: user.role,
      tokenVersion: user.tokenVersion,
    });

    const response = NextResponse.json({
      user: {
        id: user.id,
        tenantId: user.tenantId,
        tenantName: user.tenant.name,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        doctorQualification: user.doctorQualification,
        medicalCouncilRegNo: user.medicalCouncilRegNo,
      },
      defaultRoute: defaultRouteForRole(user.role, surface),
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return response;
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Invalid login payload." },
        { status: 400 },
      );
    }
    console.error("Login error:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Authentication failed." }, { status: 500 });
  }
}
