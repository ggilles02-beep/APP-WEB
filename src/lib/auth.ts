import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { DroitKey } from "./societe";
import { RANG, droitsDe, type ActionKey, type Niveau } from "./droits";
import { socBool } from "./societe";
import { withModuleDefaults } from "./metiers";
import { estFrontOffice } from "./poste";
import { MODULES_FRONT_OFFICE, buildModules, moduleDuChemin } from "./navigation";
import { cookieSecurise } from "@/lib/cookie-securise";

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
    secure: cookieSecurise(),
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

/** Utilisateur connecté et son commerce, sans contrôle de la page (préférences personnelles). */
export async function currentUser(suite?: string) {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) redirect(suite ? `/connexion?suite=${encodeURIComponent(suite)}` : "/connexion");
  let uid: string, tid: string;
  try {
    const { payload } = await jwtVerify(token, secret());
    uid = payload.uid as string;
    tid = payload.tid as string;
  } catch {
    redirect(suite ? `/connexion?suite=${encodeURIComponent(suite)}` : "/connexion");
  }
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, uid) });
  if (!user || !user.active || user.tenantId !== tid) redirect(suite ? `/connexion?suite=${encodeURIComponent(suite)}` : "/connexion");
  const tenant = await db.query.tenants.findFirst({ where: eq(schema.tenants.id, tid) });
  if (!tenant) redirect(suite ? `/connexion?suite=${encodeURIComponent(suite)}` : "/connexion");
  tenant.settings = withModuleDefaults(tenant.settings, tenant.metier);
  const d = droitsDe(user, tenant.settings, tenant.metier);
  return { user, tenant, d };
}

/** Renvoie l'utilisateur connecté et son commerce, ou redirige vers la connexion ; applique les droits de la page. */
export async function requireUser() {
  const { user, tenant, d } = await currentUser();
  const h = await headers();
  const path = h.get("x-path") ?? "";
  const ecriture = h.has("next-action");
  // Niveau de la page demandée (null si ce n'est pas une rubrique du menu : contrôles propres à la page).
  const fo = path && path !== "/app" ? await estFrontOffice(tenant.settings) : false;
  // Module Stock des caisses : ses pages sont gérées par les droits d'action (demandeTransfert, stockAutres), pas par le niveau de rubrique.
  const pageFoStock = /^\/app\/(stock\/magasin|stock\/transferts\/demande|module\/stock)(\/|$|\?)/.test(path) && socBool(tenant.settings, "stock", "frontOffice");
  const niveau: Niveau | null = path && !(fo && pageFoStock) && !path.startsWith("/app/stock/magasin") ? d.page(path) : null;
  if (niveau === "aucun") redirect("/app?refus=1");
  // Poste de front office : rien hors des modules Encaissement et Paramètres (GYL 11 déc.), plus le Stock des caisses.
  if (fo) {
    const mk = moduleDuChemin(buildModules(tenant.metier, tenant.settings, null), path);
    if (mk && !MODULES_FRONT_OFFICE.has(mk) && !pageFoStock) redirect("/app?refus=fo");
  }
  if (niveau === "voir" && ecriture) redirect(`${path}?lecture=1`);
  return { user, tenant, d, niveau, path, ecrire: d.gerant || niveau === null || RANG[niveau] >= 2, supprimer: d.gerant || niveau === null || niveau === "tout" };
}

/** Gérant, ou utilisateur dont le profil autorise la rubrique en cours (consultation ; modification pour une action). */
export async function requireManager() {
  const ctx = await requireUser();
  if (ctx.user.role === "gerant") return ctx;
  // Hors rubrique du menu : réservé au gérant, comme avant.
  if (ctx.niveau === null) redirect("/app?refus=1");
  return ctx;
}

/** Suppression : niveau « Tout » sur la rubrique en cours. */
export async function requireSuppression() {
  const ctx = await requireManager();
  if (!ctx.supprimer) redirect(`${ctx.path}?refus=suppression`);
  return ctx;
}

/** Action sensible du profil (remises, annulation, clôture…). */
export async function requireAction(k: ActionKey) {
  const ctx = await requireUser();
  if (!ctx.d.action(k)) redirect("/app?refus=1");
  return ctx;
}

/** Ancien contrôle « droits des vendeurs » : modules Gestion / Clients, ou action sensible. */
export async function requireRight(k: DroitKey) {
  const ctx = await requireUser();
  const ok =
    k === "gestion" ? ctx.niveau !== null || ctx.d.module("gestion") !== "aucun"
    : k === "clients" ? ctx.niveau !== null || ctx.d.module("clients") !== "aucun"
    : ctx.d.action(k);
  if (!ok) redirect("/app?refus=1");
  return ctx;
}
