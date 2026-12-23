import { cache } from "react";
import { cookies } from "next/headers";
import type { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db";
import { SESSION_COOKIE_NAME, verifySessionToken, type SessionPayload } from "./session";

export interface VerifiedServerSession extends SessionPayload {
  fullName: string;
  email: string;
  doctorQualification: string | null;
  medicalCouncilRegNo: string | null;
  role: UserRole;
}

/**
 * Loads and validates the caller's session against the database:
 * - Verifies HMAC-SHA256 cookie signature & expiration
 * - Confirms the user exists within `payload.tenantId`, is active, and `tokenVersion` matches
 * - Memoized per React server request via `cache()`
 */
export const getVerifiedServerSession = cache(
  async (): Promise<VerifiedServerSession | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }

  let payload: SessionPayload | null = null;
  try {
    payload = verifySessionToken(token);
  } catch {
    return null;
  }
  if (!payload) {
    return null;
  }

  const user = await prisma.user.findFirst({
    where: {
      id: payload.userId,
      tenantId: payload.tenantId,
      isActive: true,
    },
    select: {
      id: true,
      tenantId: true,
      role: true,
      fullName: true,
      email: true,
      doctorQualification: true,
      medicalCouncilRegNo: true,
      tokenVersion: true,
    },
  });

  if (!user || user.tokenVersion !== payload.tokenVersion) {
    return null;
  }

  return {
    userId: user.id,
    tenantId: user.tenantId,
    role: user.role,
    fullName: user.fullName,
    email: user.email,
    doctorQualification: user.doctorQualification,
    medicalCouncilRegNo: user.medicalCouncilRegNo,
    tokenVersion: user.tokenVersion,
    iat: payload.iat,
    exp: payload.exp,
  };
});
