import { createRemoteJWKSet, jwtVerify } from "jose";
import type { NextRequest } from "next/server";

class AuthError extends Error {
  public readonly code: string;
  constructor(code: string, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

function getAuthCookieName(): string {
  return process.env.AUTH_COOKIE_NAME || "squabble_auth";
}

function getBearerToken(req: NextRequest): string {
  const auth = req.headers.get("authorization") || "";
  if (auth.startsWith("Bearer ")) return auth.slice(7);
  return "";
}

function getCookieToken(req: NextRequest): string {
  const cookieName = getAuthCookieName();
  return req.cookies.get(cookieName)?.value || "";
}

let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

type Verifier =
  | { type: "jwks"; jwks: ReturnType<typeof createRemoteJWKSet> }
  | { type: "hs256"; secret: Uint8Array };

function getVerifier(): Verifier {
  const jwksUrl = process.env.AUTH_JWKS_URL;
  if (jwksUrl) {
    cachedJwks = cachedJwks ?? createRemoteJWKSet(new URL(jwksUrl));
    return { type: "jwks", jwks: cachedJwks };
  }

  const rawSecret = process.env.AUTH_HS256_SECRET;
  if (rawSecret) {
    return { type: "hs256", secret: new TextEncoder().encode(rawSecret) };
  }

  throw new AuthError(
    "missing_verifier",
    "Set AUTH_JWKS_URL (recommended) or AUTH_HS256_SECRET",
  );
}

export async function requireAuth(req: NextRequest) {
  const token = getCookieToken(req) || getBearerToken(req);
  if (!token) {
    throw new AuthError(
      "missing_token",
      `Missing auth token (cookie '${getAuthCookieName()}' or Bearer token)`,
    );
  }

  const verifier = getVerifier();
  const issuer = process.env.AUTH_ISSUER;
  const audience = process.env.AUTH_AUDIENCE;

  const verifyOptions = {
    issuer: issuer || undefined,
    audience: audience || undefined,
  };

  const { payload } =
    verifier.type === "jwks"
      ? await jwtVerify(token, verifier.jwks, verifyOptions)
      : await jwtVerify(token, verifier.secret, verifyOptions);

  const playerId = String(payload.sub || "");
  if (!playerId) throw new AuthError("missing_sub", "Token missing sub");
  
  // Return both playerId and token (token needed for Supabase client)
  return { playerId, token };
}

export function isAuthError(error: unknown): error is AuthError {
  return error instanceof AuthError;
}
