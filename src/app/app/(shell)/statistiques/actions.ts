"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { aLeDroit } from "@/lib/societe";
import { logEvent } from "@/lib/events";
import { MODELES, modeleDepuis, type Modele } from "@/lib/analyses-modeles";

/** Enregistre l'analyse affichée comme modèle du commerce (nouveau, ou mise à jour d'un modèle perso). */
export async function enregistrerModele(f: FormData) {
  const { user, tenant } = await requireUser();
  if (!aLeDroit(user.role, tenant.settings, "gestion")) redirect("/app/statistiques");
  const s = structuredClone(tenant.settings);
  const mes = s.analyses ?? [];
  const sp = JSON.parse(String(f.get("config") ?? "{}")) as Record<string, string>;
  const remplace = String(f.get("remplace") ?? "");
  const baseId = String(f.get("base") ?? "");
  const base = mes.find((m) => m.id === (remplace || baseId)) ?? MODELES.find((m) => m.id === baseId);
  if (!base) redirect("/app/statistiques");
  const nom = String(f.get("nom") ?? "").trim().slice(0, 80) || base.nom;
  const conf = modeleDepuis(base, sp);
  const id = remplace && mes.some((m) => m.id === remplace) ? remplace : `perso-${Date.now().toString(36)}`;
  const neuf: Modele = { ...conf, id, nom, perso: true, base: base.perso ? base.base : base.id, description: String(f.get("description") ?? "").trim().slice(0, 200) || base.description };
  s.analyses = mes.some((m) => m.id === id) ? mes.map((m) => (m.id === id ? neuf : m)) : [...mes, neuf];
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Modèle d'analyse « ${nom} » enregistré` });
  revalidatePath("/app/statistiques");
  redirect(`/app/statistiques/analyse?modele=${id}&ok=1`);
}

export async function supprimerModele(f: FormData) {
  const { user, tenant } = await requireUser();
  if (!aLeDroit(user.role, tenant.settings, "gestion")) redirect("/app/statistiques");
  const id = String(f.get("id") ?? "");
  const s = structuredClone(tenant.settings);
  const m = (s.analyses ?? []).find((x) => x.id === id);
  s.analyses = (s.analyses ?? []).filter((x) => x.id !== id);
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  if (m) await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Modèle d'analyse « ${m.nom} » supprimé` });
  revalidatePath("/app/statistiques");
  redirect("/app/statistiques?supprime=1");
}
