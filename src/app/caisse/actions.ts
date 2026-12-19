"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentUser } from "@/lib/auth";
import { POSTE_COOKIE, caissesFor } from "@/lib/metiers";
import { cookieSecurise } from "@/lib/cookie-securise";

/** Lien direct /caisse : lie cet appareil à une caisse (poste de front office) puis ouvre l'écran de caisse. Gérant, ou profil ayant le choix de la caisse. */
export async function lierPoste(f: FormData) {
  const { user, tenant, d } = await currentUser("/caisse");
  if (!d.gerant && !d.action("choixCaisse")) redirect("/caisse?refus=1");
  const s = structuredClone(tenant.settings);
  const caisses = caissesFor(s).filter((c) => !c.unavailable);
  const code = String(f.get("caisseCode") ?? "");
  if (!caisses.some((c) => c.code === code)) redirect("/caisse");
  const now = new Date().toISOString();
  const id = randomUUID();
  s.postes = [...(s.postes ?? []), { id, name: `Caisse ${code}`, caisseCode: code, createdAt: now, createdBy: user.name, updatedAt: now, updatedBy: user.name }];
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  (await cookies()).set(POSTE_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: cookieSecurise(), path: "/", maxAge: 60 * 60 * 24 * 365 * 5 });
  redirect("/app/caisse");
}

/** Gérant : cet appareil quitte le mode caisse (le cookie du poste est retiré ; le poste reste déclaré dans Paramètres) et retrouve tout le back office. */
export async function quitterPoste() {
  const { d } = await currentUser("/app");
  if (!d.gerant) redirect("/app?refus=1");
  (await cookies()).delete(POSTE_COOKIE);
  redirect("/app");
}
