import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Double authentification par code à 6 chiffres (TOTP, RFC 6238 : HMAC-SHA1, pas de 30 s), compatible avec les applications d'authentification usuelles.
const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function nouveauSecret(): string {
  const b = randomBytes(20);
  let bits = 0, val = 0, out = "";
  for (const x of b) { val = (val << 8) | x; bits += 8; while (bits >= 5) { out += ALPHA[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  return out;
}

const decode = (s: string) => {
  let bits = 0, val = 0; const out: number[] = [];
  for (const c of s.replace(/[\s=]/g, "").toUpperCase()) { const i = ALPHA.indexOf(c); if (i < 0) continue; val = (val << 5) | i; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
};

export function codeTotp(secret: string, at = Date.now()): string {
  const compteur = Buffer.alloc(8); compteur.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac("sha1", decode(secret)).update(compteur).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1000000).padStart(6, "0");
}

/** Accepte le code du pas courant, du précédent et du suivant (dérive d'horloge). */
export function verifierTotp(secret: string, code: string, at = Date.now()): boolean {
  const c = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return false;
  return [-1, 0, 1].some((d) => { const a = Buffer.from(codeTotp(secret, at + d * 30000)), b = Buffer.from(c); return a.length === b.length && timingSafeEqual(a, b); });
}

export const uriTotp = (secret: string, compte: string, emetteur = "Rivtek Gestion") => `otpauth://totp/${encodeURIComponent(emetteur)}:${encodeURIComponent(compte)}?secret=${secret}&issuer=${encodeURIComponent(emetteur)}&digits=6&period=30`;
