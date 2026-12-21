import { createHmac, timingSafeEqual } from "node:crypto";
import type { UserRole } from "@prisma/client";

export const SESSION_COOKIE_NAME = "cm_session";
const DEFAULT_TTL_SECONDS = 60 * 60 * 12; // 12 hours

export interface SessionPayload {
  userId: string;
  tenantId: string;
  role: UserRole;
  tokenVersion: number;
  iat: number;
  exp: number;
}

function getSecret(overrideSecret?: string): string {
  const secret = overrideSecret ?? process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be set and at least 32 characters long.");
  }
  return secret;
}

function base64UrlEncode(input: string): string {
  return Buffer.from(input, "utf8").toString("base64url");
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

function computeSignature(encodedPayload: string, secret: string): string {
  return createHmac("sha256", secret).update(encodedPayload).digest("base64url");
}

export function signSessionToken(
  data: Omit<SessionPayload, "iat" | "exp">,
  options?: { secret?: string; ttlSeconds?: number; nowSeconds?: number },
): string {
  const secret = getSecret(options?.secret);
  const iat = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const exp = iat + (options?.ttlSeconds ?? DEFAULT_TTL_SECONDS);

  const payload: SessionPayload = {
    userId: data.userId,
    tenantId: data.tenantId,
    role: data.role,
    tokenVersion: data.tokenVersion,
    iat,
    exp,
  };

  const encoded = base64UrlEncode(JSON.stringify(payload));
  const signature = computeSignature(encoded, secret);
  return `${encoded}.${signature}`;
}

export function verifySessionToken(
  token: string | undefined | null,
  options?: { secret?: string; nowSeconds?: number },
): SessionPayload | null {
  if (!token) {
    return null;
  }
  const dotIndex = token.indexOf(".");
  if (dotIndex <= 0 || dotIndex !== token.lastIndexOf(".")) {
    return null;
  }

  const secret = getSecret(options?.secret);
  const encoded = token.slice(0, dotIndex);
  const providedSig = token.slice(dotIndex + 1);
  const expectedSig = computeSignature(encoded, secret);

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }
  if (!timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(encoded)) as Partial<SessionPayload>;
    if (
      typeof parsed.userId !== "string" ||
      typeof parsed.tenantId !== "string" ||
      typeof parsed.role !== "string" ||
      typeof parsed.tokenVersion !== "number" ||
      typeof parsed.iat !== "number" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }

    const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (parsed.exp <= now) {
      return null;
    }

    return parsed as SessionPayload;
  } catch {
    return null;
  }
}

export function getSessionCookieOptions(maxAgeSeconds = DEFAULT_TTL_SECONDS) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}
