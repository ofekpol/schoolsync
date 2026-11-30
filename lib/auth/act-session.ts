import { z } from "zod";
import { demoHmacHex, demoSecret, fromBase64Url, hmacKey, toBase64Url } from "@/lib/auth/demo-session";

/**
 * Signed cookie for a platform admin acting as a school's support admin
 * (docs/superpowers/plans/2026-11-30-platform-admin-enter-school.md).
 * Separate from the demo token: its key is derived from the demo secret under its own
 * purpose label and the signed input carries a purpose prefix, so neither token verifies
 * as the other. Web Crypto only, so middleware (Edge) and route handlers share it.
 */
export const ACT_COOKIE = "ss_platform_act";
/** Header the acting banner adds to /api/v1 requests; middleware matches it to the cookie. */
export const ACT_HEADER = "x-act-session";
export const ACT_SESSION_MS = 8 * 60 * 60 * 1000;

const PURPOSE = "platform-act.v1";
const encoder = new TextEncoder();

const ActSessionSchema = z.object({
  sid: z.string().uuid(),
  authUserId: z.string().uuid(),
  schoolId: z.string().uuid(),
  staffId: z.string().uuid(),
  exp: z.number().int().positive(),
});
export type ActSession = z.infer<typeof ActSessionSchema>;

/** The acting key, or null when the demo secret is unset (acting then fails closed). */
export async function actSecret(): Promise<string | null> {
  const base = demoSecret();
  return base ? demoHmacHex(base, PURPOSE) : null;
}

async function sign(payloadPart: string, secret: string): Promise<Uint8Array<ArrayBuffer>> {
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(`${PURPOSE}.${payloadPart}`));
  return new Uint8Array(signature);
}

export async function signActSession(session: ActSession, secret: string): Promise<string> {
  const payloadPart = toBase64Url(encoder.encode(JSON.stringify(ActSessionSchema.parse(session))));
  return `${payloadPart}.${toBase64Url(await sign(payloadPart, secret))}`;
}

function parsePayload(bytes: Uint8Array): ActSession | null {
  try {
    const parsed = ActSessionSchema.safeParse(JSON.parse(new TextDecoder().decode(bytes)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** The session when the signature verifies (constant time) and it has not expired; else null. */
export async function verifyActSession(
  token: string | undefined,
  secret: string | null,
  now: number = Date.now(),
): Promise<ActSession | null> {
  if (!token || !secret) return null;
  const [payloadPart, signaturePart, extra] = token.split(".");
  if (!payloadPart || !signaturePart || extra !== undefined) return null;
  const signature = fromBase64Url(signaturePart);
  const payloadBytes = fromBase64Url(payloadPart);
  if (!signature || !payloadBytes) return null;
  const ok = await crypto.subtle.verify(
    "HMAC",
    await hmacKey(secret),
    signature,
    encoder.encode(`${PURPOSE}.${payloadPart}`),
  );
  const session = ok ? parsePayload(payloadBytes) : null;
  return session && session.exp > now ? session : null;
}

export function actCookieOptions(): { httpOnly: true; secure: boolean; sameSite: "lax"; path: "/"; maxAge: number } {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ACT_SESSION_MS / 1000,
  };
}
