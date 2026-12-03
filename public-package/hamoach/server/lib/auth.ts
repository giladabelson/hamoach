// Single-user authentication.
// 1. OAuth 2.1 (PKCE + dynamic client registration), stateless: every value is a signed JWT.
//    Changing ACCESS_PASSWORD or AUTH_SECRET invalidates all clients and tokens.
// 2. Optional static API key (MCP_API_KEY) sent as "Authorization: Bearer <key>", for clients
//    that are configured with a header instead of an OAuth login.
// There is no anonymous access: with no valid credential every request gets 401.
import { createHash, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { assertConfig, extraRedirectUris } from "./config.js";

export const ACCESS_TTL = 60 * 60 * 24; // 1 day
const REFRESH_TTL = "90d";
const CODE_TTL = "5m";

// Exact callback URIs of known MCP clients. Localhost is allowed for local clients
// (e.g. Claude Code); anything else must be listed in OAUTH_REDIRECT_URIS.
const KNOWN_REDIRECTS = ["cursor://anysphere.cursor-mcp/oauth/callback"];

export function isAllowedRedirect(uri: string): boolean {
  if (KNOWN_REDIRECTS.includes(uri) || extraRedirectUris().includes(uri)) return true;
  try {
    const u = new URL(uri);
    if (u.protocol === "https:" && ["claude.ai", "claude.com"].includes(u.hostname)) return true;
    return u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname);
  } catch {
    return false;
  }
}

function key(): Uint8Array {
  assertConfig();
  const { AUTH_SECRET, ACCESS_PASSWORD } = process.env;
  return createHash("sha256").update(`${AUTH_SECRET}\n${ACCESS_PASSWORD}`).digest();
}

const sha = (s: string) => createHash("sha256").update(s).digest();

function safeEqual(input: string, expected: string | undefined): boolean {
  if (!expected) return false; // an unset secret never matches, not even an empty input
  return timingSafeEqual(sha(input), sha(expected));
}

export function checkPassword(input: string): boolean {
  return safeEqual(input, process.env.ACCESS_PASSWORD);
}

export function checkApiKey(input: string): boolean {
  return safeEqual(input, process.env.MCP_API_KEY);
}

type Kind = "client" | "code" | "access" | "refresh" | "session";

export async function sign(kind: Kind, claims: Record<string, unknown>, ttl?: string | number): Promise<string> {
  let jwt = new SignJWT({ ...claims, kind }).setProtectedHeader({ alg: "HS256" }).setIssuedAt();
  if (ttl !== undefined) jwt = jwt.setExpirationTime(typeof ttl === "number" ? Math.floor(Date.now() / 1000) + ttl : ttl);
  return jwt.sign(key());
}

export async function verify(kind: Kind, token: string): Promise<Record<string, any> | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    return payload.kind === kind ? (payload as Record<string, any>) : null;
  } catch {
    return null;
  }
}

// A bearer credential is valid if it is an OAuth access token or the static API key.
export async function checkBearer(token: string): Promise<boolean> {
  if (!token) return false;
  if (checkApiKey(token)) return true;
  return !!(await verify("access", token));
}

export const s256 = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

export async function issueTokens(clientId: string) {
  return {
    access_token: await sign("access", { client_id: clientId }, ACCESS_TTL),
    token_type: "Bearer",
    expires_in: ACCESS_TTL,
    refresh_token: await sign("refresh", { client_id: clientId }, REFRESH_TTL),
  };
}

export const codeTtl = CODE_TTL;

export function baseUrl(headers: Record<string, string | string[] | undefined>): string {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, "");
  const host = String(headers["x-forwarded-host"] ?? headers.host);
  const proto = String(headers["x-forwarded-proto"] ?? (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https"));
  return `${proto}://${host}`;
}
