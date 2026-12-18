"use server";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { motDePasseOk } from "@/lib/reauth";
import { nouveauSecret, verifierTotp } from "@/lib/totp";

const BASE = "/app/parametres/securite";

/** Prépare l'activation : génère un secret (inactif tant qu'un code valide n'a pas été saisi). */
export async function preparerTotp() {
  const { user } = await requireUser();
  await db.update(schema.users).set({ totpSecret: nouveauSecret(), totpActif: false }).where(eq(schema.users.id, user.id));
  redirect(BASE);
}

export async function activerTotp(fd: FormData) {
  const { user, tenant } = await requireUser();
  const row = await db.query.users.findFirst({ where: eq(schema.users.id, user.id), columns: { totpSecret: true } });
  if (!row?.totpSecret || !verifierTotp(row.totpSecret, String(fd.get("code") ?? ""))) redirect(`${BASE}?err=code`);
  await db.update(schema.users).set({ totpActif: true }).where(eq(schema.users.id, user.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "securite", message: "Double authentification activée" });
  redirect(`${BASE}?ok=active`);
}

export async function desactiverTotp(fd: FormData) {
  const { user, tenant } = await requireUser();
  const row = await db.query.users.findFirst({ where: eq(schema.users.id, user.id), columns: { totpSecret: true } });
  if (!row?.totpSecret || !verifierTotp(row.totpSecret, String(fd.get("code") ?? ""))) redirect(`${BASE}?err=code`);
  if (!(await motDePasseOk({ id: user.id, name: user.name, tenantId: tenant.id }, String(fd.get("mdp") ?? ""), "désactivation de la double authentification"))) redirect(`${BASE}?err=mdp`);
  await db.update(schema.users).set({ totpActif: false, totpSecret: null }).where(eq(schema.users.id, user.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "securite", message: "Double authentification désactivée" });
  redirect(`${BASE}?ok=inactive`);
}
