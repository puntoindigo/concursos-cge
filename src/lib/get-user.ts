import { cookies } from "next/headers";
import { PI_COOKIE_NAME, verifyPiSession, PiSessionPayload } from "./pi-session";
import { PI_TOKEN_COOKIE_NAME, verifyPiToken } from "./pi-token";
import { getDb } from "@/db";
import { allowedEmails } from "@/db/schema";
import { eq } from "drizzle-orm";

const SUPERADMIN = "daeiman@gmail.com";

export type AuthResult =
  | { ok: true; user: PiSessionPayload }
  | { ok: false; reason: "no_cookie" | "invalid_token" | "not_allowed" };

export async function getUser(): Promise<AuthResult> {
  const jar = await cookies();
  // Primero la sesión firmada por accounts (pi_token, clave pública); si no, la vieja pi_session (HMAC).
  const firmada = jar.get(PI_TOKEN_COOKIE_NAME)?.value;
  const token = jar.get(PI_COOKIE_NAME)?.value;
  if (!firmada && !token) return { ok: false, reason: "no_cookie" };

  const secret = process.env.PI_SESSION_SECRET;
  const payload = (verifyPiToken(firmada) as PiSessionPayload | null) ?? (secret && token ? verifyPiSession(token, secret) : null);
  if (!payload) return { ok: false, reason: "invalid_token" };

  const email = payload.email.toLowerCase();

  // Superadmin always has access
  if (email === SUPERADMIN) return { ok: true, user: payload };

  // Check DB allowlist
  try {
    const db = getDb();
    const [row] = await db
      .select()
      .from(allowedEmails)
      .where(eq(allowedEmails.email, email))
      .limit(1);
    if (row) return { ok: true, user: payload };
  } catch {
    // DB error — deny
  }

  return { ok: false, reason: "not_allowed" };
}
