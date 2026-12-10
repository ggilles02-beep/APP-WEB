"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { readValues } from "@/lib/valeurs";
import { LISTES_ARTICLES, LISTES_PARAM_ARTICLES, listesArticlesItems, sousFamillesFor, type ListeArticleKey, type SousFamille } from "@/lib/societe";

const BASE = "/app/parametres/articles";

/** Rayons, familles ou saisons (Paramètres › Articles). */
export async function enregistrerListeArticle(f: FormData) {
  const { user, tenant, ecrire } = await requireManager();
  const k = String(f.get("liste") ?? "") as ListeArticleKey;
  if (!LISTES_PARAM_ARTICLES.includes(k)) redirect(`${BASE}/rayons`);
  if (!ecrire) redirect(`${BASE}/${k}`);
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  const vals = readValues(f, k);
  if (k === "familles") {
    // Une famille qui a des sous-familles reste dans la liste (désactivée) si elle a disparu de l'envoi.
    const avant = listesArticlesItems(s).familles;
    const labels = new Set(vals.map((v) => v.label));
    for (const sf of sousFamillesFor(s)) {
      if (labels.has(sf.famille)) continue;
      const a = avant.find((x) => x.label === sf.famille);
      if (a) { vals.push({ ...a, active: false }); labels.add(a.label); }
    }
  }
  s.company.listesItems = { ...(s.company.listesItems ?? {}), [`a_${k}`]: vals };
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Paramètres › Articles : ${LISTES_ARTICLES[k].label.toLowerCase()} enregistrés (${vals.length})` });
  revalidatePath("/app", "layout");
  redirect(`${BASE}/${k}?ok=1`);
}

/** Sous-familles : chacune appartient à une famille existante ; libellé unique dans sa famille. */
export async function enregistrerSousFamilles(f: FormData) {
  const { user, tenant, ecrire } = await requireManager();
  if (!ecrire) redirect(`${BASE}/sous-familles`);
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  const familles = new Set(listesArticlesItems(s).familles.map((x) => x.label));
  const fam = f.getAll("sf_famille").map(String);
  const codes = f.getAll("sf_code").map(String);
  const act = f.getAll("sf_active").map(String);
  const seen = new Set<string>();
  const out: SousFamille[] = f.getAll("sf_label").map(String)
    .map((l, i) => ({ famille: fam[i] ?? "", code: (codes[i] ?? "").trim().slice(0, 16), label: l.trim().replace(/\s+/g, " ").slice(0, 60), active: act[i] !== "0" }))
    .filter((x) => x.label && familles.has(x.famille) && !seen.has(`${x.famille}|${x.label.toLowerCase()}`) && !!seen.add(`${x.famille}|${x.label.toLowerCase()}`))
    .slice(0, 2000);
  s.company.sousFamilles = out;
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Paramètres › Articles : sous-familles enregistrées (${out.length})` });
  revalidatePath("/app", "layout");
  redirect(`${BASE}/sous-familles?ok=1`);
}
