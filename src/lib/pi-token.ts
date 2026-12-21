// Sesión del ecosistema Punto Indigo firmada por accounts con su clave privada Ed25519 (cookie `pi_token`).
// Se verifica con la clave pública: este sistema no necesita ningún secreto compartido.
// Sin dependencias y sincrónico (node:crypto): la clave actual viene incluida y se refresca sola desde el
// JWKS de accounts, así una rotación de clave no obliga a redeployar. No usar en middleware de Edge.
// Copia idéntica en cada sistema del ecosistema; la original es accounts/src/lib/pi-token.ts.
import { createPublicKey, verify, type KeyObject } from "node:crypto";

export const PI_TOKEN_COOKIE_NAME = "pi_token";
const ISSUER = "https://accounts.puntoindigo.com";
const JWKS_URL = process.env.PI_JWKS_URL || `${ISSUER}/.well-known/jwks.json`;
const AUDIENCIAS = ["puntoindigo", ...(process.env.PI_TOKEN_AUDIENCES ?? "").split(",").map((s) => s.trim()).filter(Boolean)];

type Jwk = { kty: string; crv: string; x: string; kid: string };
// Clave pública vigente de accounts (pública por definición; es la misma que publica el JWKS).
const INCLUIDAS: Jwk[] = [
  { kty: "OKP", crv: "Ed25519", x: "3XyPNsRPXG9xIHYQLuMutvM7xnlZweyXZAoEwhWzuk4", kid: "BLEPEEPWtzE1HW_V04we0GpzhPl1q1KGb607NL5_FFI" },
];

const claves = new Map<string, KeyObject>();
const cargar = (ks: Jwk[]) => {
  for (const k of ks) {
    if (k.kty !== "OKP" || k.crv !== "Ed25519" || !k.kid || claves.has(k.kid)) continue;
    try { claves.set(k.kid, createPublicKey({ key: { kty: k.kty, crv: k.crv, x: k.x }, format: "jwk" })); } catch { /* clave inválida */ }
  }
};
cargar(INCLUIDAS);

let ultimoRefresco = 0;
/** Trae el JWKS en segundo plano (como mucho cada 10 minutos, o al ver un kid desconocido cada 30 s). */
function refrescar(urgente = false) {
  const ahora = Date.now();
  if (ahora - ultimoRefresco < (urgente ? 30_000 : 600_000)) return;
  ultimoRefresco = ahora;
  fetch(JWKS_URL, { signal: AbortSignal.timeout(5000) })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { keys?: Jwk[] } | null) => { if (j?.keys) cargar(j.keys); })
    .catch(() => {});
}

export type PiTokenPayload = {
  email: string;
  name: string | null;
  picture: string | null;
  role?: string;
  adminProjects?: string[];
  exp: number;
};

const json = (b64: string) => JSON.parse(Buffer.from(b64, "base64url").toString("utf8"));

/** Payload (mismo formato que la pi_session vieja) si el token es una sesión válida; si no, null. */
export function verifyPiToken(token: string | null | undefined): PiTokenPayload | null {
  if (!token) return null;
  const partes = token.split(".");
  if (partes.length !== 3) return null;
  try {
    const cab = json(partes[0]);
    if (cab.alg !== "EdDSA" || typeof cab.kid !== "string") return null;
    const clave = claves.get(cab.kid);
    refrescar(!clave);
    if (!clave) return null;
    if (!verify(null, Buffer.from(`${partes[0]}.${partes[1]}`), clave, Buffer.from(partes[2], "base64url"))) return null;
    const p = json(partes[1]);
    const ahora = Math.floor(Date.now() / 1000);
    const aud: string[] = Array.isArray(p.aud) ? p.aud : [p.aud];
    if (p.iss !== ISSUER || p.typ !== "pi-session" || !aud.some((a) => AUDIENCIAS.includes(a))) return null;
    if (typeof p.exp !== "number" || p.exp <= ahora - 30 || (typeof p.nbf === "number" && p.nbf > ahora + 30)) return null;
    if (typeof p.email !== "string" || !p.email) return null;
    return {
      email: p.email,
      name: p.name ?? null,
      picture: p.picture ?? null,
      role: p.role,
      adminProjects: Array.isArray(p.adminProjects) ? p.adminProjects : [],
      exp: p.exp,
    };
  } catch {
    return null;
  }
}
