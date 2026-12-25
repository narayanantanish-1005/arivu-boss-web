import { randomBytes, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

export function generatePairCode(): string {
  return randomBytes(3).toString("hex").toUpperCase();
}

export function generateSessionToken(): string {
  return randomBytes(24).toString("hex");
}

export function constantTimeTokenMatch(expected: string, candidate: string): boolean {
  if (!expected || !candidate) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(candidate, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function extractToken(req: NextRequest, bodyToken?: string): string {
  const headerTok = req.headers.get("x-arivu-token");
  if (headerTok) return headerTok.trim();

  const auth = req.headers.get("authorization");
  if (auth && auth.startsWith("Bearer ")) {
    return auth.slice(7).trim();
  }

  const queryTok = req.nextUrl.searchParams.get("token");
  if (queryTok) return queryTok.trim();

  if (bodyToken) return bodyToken.trim();
  return "";
}

export function verifyOriginHeader(req: NextRequest): boolean {
  const host = req.headers.get("host");
  const origin = req.headers.get("origin");
  if (!origin) return true; // non-browser / desktop relay client
  if (!host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host === host;
  } catch {
    return false;
  }
}
