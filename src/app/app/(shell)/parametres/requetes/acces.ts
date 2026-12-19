import "server-only";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { requireUser } from "@/lib/auth";
import { requetesAutorisees } from "@/lib/requetes";
import { cookieSecurise } from "@/lib/cookie-securise";

const COOKIE = "requetes_sql";
const cle = () => new TextEncoder().encode(`${process.env.SESSION_SECRET ?? ""}:requetes-sql`);

/** Utilisateur habilité (adresse listée sur le serveur) ; déverrouillé = mot de passe saisi il y a moins de 15 min. */
export async function accesRequetes() {
  const ctx = await requireUser();
  const habilite = requetesAutorisees(ctx.user);
  let deverrouille = false;
  const tok = (await cookies()).get(COOKIE)?.value;
  if (habilite && tok) {
    try { const { payload } = await jwtVerify(tok, cle()); deverrouille = payload.uid === ctx.user.id && payload.tid === ctx.tenant.id; } catch { /* expiré */ }
  }
  return { ...ctx, habilite, deverrouille };
}

export async function poserDeverrouillage(uid: string, tid: string) {
  const tok = await new SignJWT({ uid, tid }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("15m").sign(cle());
  (await cookies()).set(COOKIE, tok, { httpOnly: true, sameSite: "strict", secure: cookieSecurise(), path: "/app/parametres/requetes", maxAge: 15 * 60 });
}
export async function retirerDeverrouillage() {
  (await cookies()).delete({ name: COOKIE, path: "/app/parametres/requetes" });
}
