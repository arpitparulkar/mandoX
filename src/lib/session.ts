import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

export const DEMO_USER_ID = "00000000-0000-4000-8000-000000000001";
const COOKIE_NAME = "mandate_session";
const SESSION_SECONDS = 60 * 60 * 8;
type SessionPayload = { sub: string; exp: number; nonce: string };

function sign(value: string): string {
  return createHmac("sha256", env.AUTH_SECRET).update(value).digest("base64url");
}

export function createSessionToken(now = Date.now()): string {
  const payload: SessionPayload = { sub: DEMO_USER_ID, exp: Math.floor(now / 1000) + SESSION_SECONDS, nonce: randomUUID() };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${sign(encoded)}`;
}

export function verifySessionToken(token: string, now = Date.now()): SessionPayload | null {
  const [encoded, suppliedSignature, extra] = token.split(".");
  if (!encoded || !suppliedSignature || extra) return null;
  const expectedBuffer = Buffer.from(sign(encoded));
  const actualBuffer = Buffer.from(suppliedSignature);
  if (actualBuffer.length !== expectedBuffer.length || !timingSafeEqual(actualBuffer, expectedBuffer)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    if (payload.sub !== DEMO_USER_ID || !Number.isInteger(payload.exp) || payload.exp <= Math.floor(now / 1000)) return null;
    if (typeof payload.nonce !== "string" || payload.nonce.length < 16) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function getSessionUserId(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  return token ? verifySessionToken(token)?.sub ?? null : null;
}

export const sessionCookie = {
  name: COOKIE_NAME,
  maxAge: SESSION_SECONDS,
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};
