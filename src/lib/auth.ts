import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { aLeDroit, type DroitKey } from "./societe";
import { withModuleDefaults } from "./metiers";

const COOKIE = "caisse_session";

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET manquant ou trop court (32 caractères minimum)");
  return new TextEncoder().encode(s);
}

export async function createSession(userId: string, tenantId: string) {
  const token = await new SignJWT({ uid: userId, tid: tenantId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

/** Renvoie l'utilisateur connecté et son commerce, ou redirige vers la connexion. */
export async function requireUser() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) redirect("/connexion");
  let uid: string, tid: string;
  try {
    const { payload } = await jwtVerify(token, secret());
    uid = payload.uid as string;
    tid = payload.tid as string;
  } catch {
    redirect("/connexion");
  }
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, uid) });
  if (!user || !user.active || user.tenantId !== tid) redirect("/connexion");
  const tenant = await db.query.tenants.findFirst({ where: eq(schema.tenants.id, tid) });
  if (!tenant) redirect("/connexion");
  tenant.settings = withModuleDefaults(tenant.settings, tenant.metier);
  return { user, tenant };
}

export async function requireManager() {
  const ctx = await requireUser();
  if (ctx.user.role !== "gerant") redirect("/app");
  return ctx;
}

/** Vendeur : vérifie un droit de Paramètres société > Utilisateurs et droits (le gérant a tous les droits). */
export async function requireRight(k: DroitKey) {
  const ctx = await requireUser();
  if (!aLeDroit(ctx.user.role, ctx.tenant.settings, k)) redirect("/app");
  return ctx;
}
