"use server";

import { redirect } from "next/navigation";
import { and, count, eq, gt, like, or } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db, schema } from "@/db";
import { createSession, destroySession } from "@/lib/auth";
import { createTenant } from "@/lib/onboarding";
import { METIERS } from "@/lib/metiers";
import { logEvent } from "@/lib/events";
import { verifierTotp } from "@/lib/totp";

/** Adresse de retour après connexion : seulement /caisse (lien direct du front office), sinon l'accueil. */
const suiteSure = (v: FormDataEntryValue | null) => (/^\/caisse(\/[a-z0-9-]*)?$/.test(String(v ?? "")) ? String(v) : "/app");

export type FormState = { error?: string } | undefined;

const signupSchema = z.object({
  shopName: z.string().trim().min(2, "Le nom du commerce est trop court"),
  metier: z.enum(Object.keys(METIERS) as [string, ...string[]], { message: "Choisis un métier" }),
  activite: z.string().optional(),
  name: z.string().trim().min(2, "Ton nom est trop court"),
  email: z.email("Adresse e-mail invalide"),
  password: z.string().min(10, "Le mot de passe doit faire au moins 10 caractères"),
});

export async function signup(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = signupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const data = parsed.data;

  const existing = await db.query.users.findFirst({ where: eq(schema.users.email, data.email.toLowerCase()) });
  if (existing) return { error: "Un compte existe déjà avec cette adresse e-mail" };

  const { tenant, user } = await createTenant({ ...data, withDemo: form.get("demo") === "on" });
  await createSession(user.id, tenant.id);
  redirect("/app");
}

/** Limite des tentatives (audit 18 déc.) : 8 échecs en 15 minutes sur une même adresse bloquent la connexion 15 minutes.
 *  Compteur en mémoire pour toute adresse, et journal « connexion_echec » (persistant) pour une adresse connue. */
const ECHECS_MAX = 8, FENETRE_MS = 15 * 60 * 1000;
const echecs = new Map<string, { n: number; debut: number }>();
const messageBloque = "Trop de tentatives : réessaie dans quelques minutes.";

export async function login(_prev: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").toLowerCase().trim();
  const password = String(form.get("password") ?? "");
  const e0 = echecs.get(email);
  if (e0 && Date.now() - e0.debut >= FENETRE_MS) echecs.delete(email);
  if ((echecs.get(email)?.n ?? 0) >= ECHECS_MAX) return { error: messageBloque };
  const user = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  if (user) {
    const [{ n }] = await db.select({ n: count() }).from(schema.events).where(and(eq(schema.events.userId, user.id), eq(schema.events.type, "connexion_echec"), gt(schema.events.createdAt, new Date(Date.now() - FENETRE_MS))));
    if (n >= ECHECS_MAX) return { error: messageBloque };
  }
  if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) {
    const c = echecs.get(email) ?? { n: 0, debut: Date.now() };
    echecs.set(email, { n: c.n + 1, debut: c.debut });
    if (user) await logEvent({ tenantId: user.tenantId, userId: user.id, userName: user.name, type: "connexion_echec", message: "Échec de connexion" });
    return { error: "E-mail ou mot de passe incorrect" };
  }
  if (user.totpActif && user.totpSecret) {
    const code = String(form.get("code") ?? "").trim();
    if (!code) return { error: "Saisis le code à 6 chiffres de ton application d'authentification." };
    if (!verifierTotp(user.totpSecret, code)) {
      const c = echecs.get(email) ?? { n: 0, debut: Date.now() };
      echecs.set(email, { n: c.n + 1, debut: c.debut });
      await logEvent({ tenantId: user.tenantId, userId: user.id, userName: user.name, type: "connexion_echec", message: "Échec de connexion : code de vérification incorrect" });
      return { error: "Code de vérification incorrect" };
    }
  }
  echecs.delete(email);
  await createSession(user.id, user.tenantId);
  await logEvent({ tenantId: user.tenantId, userId: user.id, userName: user.name, type: "connexion", message: "Connexion" });
  redirect(suiteSure(form.get("suite")));
}

export async function logout() {
  await destroySession();
  redirect("/connexion");
}

/** Espaces de démonstration liés à un même compte (gyl@… et gyl+restauration@… : même mot de passe). */
export async function espacesLies(user: { email: string; passwordHash: string }) {
  const [local, domaine] = user.email.split("@");
  if (!domaine) return [];
  const base = local.split("+")[0];
  const rows = await db.query.users.findMany({
    where: and(eq(schema.users.passwordHash, user.passwordHash), eq(schema.users.active, true), or(eq(schema.users.email, `${base}@${domaine}`), like(schema.users.email, `${base}+%@${domaine}`))),
  });
  if (rows.length < 2) return [];
  const out: { id: string; name: string }[] = [];
  for (const r of rows) {
    const t = await db.query.tenants.findFirst({ where: eq(schema.tenants.id, r.tenantId) });
    if (t && (t.settings.company as Record<string, unknown> | undefined)?.espaceDemo === true) out.push({ id: r.id, name: t.name });
  }
  return out.length > 1 ? out : [];
}

export async function changerEspace(form: FormData) {
  const { currentUser } = await import("@/lib/auth");
  const { user } = await currentUser();
  const id = String(form.get("espace") ?? "");
  const cible = (await espacesLies(user)).find((e) => e.id === id);
  if (!cible) redirect("/app");
  const u = await db.query.users.findFirst({ where: eq(schema.users.id, id) });
  if (!u) redirect("/app");
  await createSession(u.id, u.tenantId);
  await logEvent({ tenantId: u.tenantId, userId: u.id, userName: u.name, type: "connexion", message: "Changement d'espace" });
  redirect(suiteSure(form.get("suite")));
}
