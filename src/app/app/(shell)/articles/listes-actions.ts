"use server";

import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { LISTES_ARTICLES, fournisseursFor, listesArticlesFor, valeurListe, type Fournisseur, type ListeArticleKey } from "@/lib/societe";

type Res = { ok: true; value: string } | { ok: false; error: string };
const clean = (v: unknown, max: number) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);

/** Création rapide d'une valeur de liste (rayon, famille, marque, collection…) depuis la fiche article. Réservée au gérant. */
export async function creerValeurListe(key: string, code: string, libelle: string): Promise<Res> {
  const { user, tenant } = await requireManager();
  if (!(key in LISTES_ARTICLES)) return { ok: false, error: "Liste inconnue" };
  const k = key as ListeArticleKey;
  const c = clean(code, 12);
  const l = clean(libelle, 45);
  if (!l) return { ok: false, error: "Le libellé est obligatoire" };
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  const listes = listesArticlesFor(s);
  const value = valeurListe(c, l);
  const list = listes[k];
  const same = list.find((v) => v.toLowerCase() === value.toLowerCase());
  if (same) return { ok: true, value: same };
  if (c && list.some((v) => v.split(" - ")[0].toLowerCase() === c.toLowerCase() && v.includes(" - "))) {
    return { ok: false, error: `Le code ${c} existe déjà dans ${LISTES_ARTICLES[k].label.toLowerCase()}` };
  }
  s.company.listesArticles = { ...listes, [k]: [...list, value].slice(0, 300) };
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `${LISTES_ARTICLES[k].label} : « ${value} » créé depuis la fiche article` });
  return { ok: true, value };
}

/** Création rapide d'un fournisseur depuis la fiche article. Réservée au gérant. */
export async function creerFournisseur(data: { code: string; name: string; contact: string; email: string; phone: string; delai: string }): Promise<Res> {
  const { user, tenant } = await requireManager();
  const f: Fournisseur = {
    code: clean(data.code, 12).toUpperCase(),
    name: clean(data.name, 80),
    contact: clean(data.contact, 80),
    email: clean(data.email, 120).toLowerCase(),
    phone: clean(data.phone, 30),
    delai: data.delai.trim() && Number.isFinite(Number(data.delai)) ? Math.max(0, Math.round(Number(data.delai))) : null,
  };
  if (!f.name) return { ok: false, error: "Le nom du fournisseur est obligatoire" };
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return { ok: false, error: "E-mail incorrect" };
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  const all = fournisseursFor(s);
  const same = all.find((x) => x.name.toLowerCase() === f.name.toLowerCase());
  if (same) return { ok: true, value: same.name };
  if (f.code && all.some((x) => x.code === f.code)) return { ok: false, error: `Le code fournisseur ${f.code} existe déjà` };
  if (!f.code) {
    const max = Math.max(0, ...all.map((x) => (/^F\d+$/.test(x.code) ? Number(x.code.slice(1)) : 0)));
    f.code = "F" + String(max + 1).padStart(4, "0");
  }
  s.company.fournisseurs = [...all, f].slice(0, 1000);
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Fournisseur ${f.code} « ${f.name} » créé depuis la fiche article` });
  return { ok: true, value: f.name };
}
