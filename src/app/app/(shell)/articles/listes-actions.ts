"use server";

import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { joinValue } from "@/lib/valeurs";
import { enregistrerFournisseur, fournisseursDe } from "@/lib/tiers";
import { codeAuxFinal, confFournisseur, prochainsCodesFournisseurs } from "@/lib/codes";
import { LISTES_ARTICLES, MAX_DIMENSIONS, dimensionsFor, familleDe, grillesFor, listesArticlesItems, masquesFor, sousFamillesFor, valeurListe, type Fournisseur, type ListeArticleKey, type Masque } from "@/lib/societe";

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
  const items = listesArticlesItems(s)[k];
  const value = valeurListe(c, l);
  const same = items.find((v) => joinValue(v).toLowerCase() === value.toLowerCase() || v.label.toLowerCase() === l.toLowerCase());
  if (same) {
    same.active = true;
    s.company.listesItems = { ...(s.company.listesItems ?? {}), [`a_${k}`]: items };
    await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
    return { ok: true, value: joinValue(same) };
  }
  if (c && items.some((v) => v.code.toLowerCase() === c.toLowerCase())) {
    return { ok: false, error: `Le code ${c} existe déjà dans ${LISTES_ARTICLES[k].label.toLowerCase()}` };
  }
  s.company.listesItems = { ...(s.company.listesItems ?? {}), [`a_${k}`]: [...items, { code: c, label: l, active: true }].slice(0, 300) };
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `${LISTES_ARTICLES[k].label} : « ${value} » créé depuis la fiche article` });
  return { ok: true, value };
}

/** Création rapide d'une sous-famille de la famille choisie, depuis la fiche article. Réservée au gérant. */
export async function creerSousFamille(familleValue: string, code: string, libelle: string): Promise<Res> {
  const { user, tenant } = await requireManager();
  const c = clean(code, 16);
  const l = clean(libelle, 60);
  if (!l) return { ok: false, error: "Le libellé est obligatoire" };
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  const fam = familleDe(familleValue, listesArticlesItems(s).familles);
  if (!fam) return { ok: false, error: "Choisis d'abord une famille enregistrée" };
  const liste = sousFamillesFor(s);
  const same = liste.find((x) => x.famille === fam.label && x.label.toLowerCase() === l.toLowerCase());
  if (same) {
    same.active = true;
    s.company.sousFamilles = liste;
    await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
    return { ok: true, value: joinValue(same) };
  }
  if (c && liste.some((x) => x.famille === fam.label && x.code.toLowerCase() === c.toLowerCase())) {
    return { ok: false, error: `Le code ${c} existe déjà dans la famille ${fam.label}` };
  }
  s.company.sousFamilles = [...liste, { famille: fam.label, code: c, label: l, active: true }].slice(0, 2000);
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  const value = valeurListe(c, l);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Sous-famille « ${value} » (famille ${fam.label}) créée depuis la fiche article` });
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
  const all = await fournisseursDe(tenant.id);
  const same = all.find((x) => x.name.toLowerCase() === f.name.toLowerCase());
  if (same) return { ok: true, value: same.name };
  if (confFournisseur(tenant.settings).auto) f.code = (await prochainsCodesFournisseurs(tenant.id, tenant.settings))[0];
  else if (!f.code) return { ok: false, error: "Le code fournisseur est obligatoire (mode manuel)" };
  if (all.some((x) => x.code === f.code)) return { ok: false, error: `Le code fournisseur ${f.code} existe déjà` };
  const rAux = await codeAuxFinal(tenant.id, tenant.settings, "fournisseur", f.code, "");
  if (rAux.error) return { ok: false, error: rAux.error };
  if (rAux.aux) f.profile = { ...(f.profile ?? {}), codeAux: rAux.aux };
  await enregistrerFournisseur(tenant.id, f, user.name);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Fournisseur ${f.code} « ${f.name} » créé depuis la fiche article` });
  return { ok: true, value: f.name };
}

// ---- Dimensions depuis la fiche article (gérant) : valeurs de grille, nouvelle grille, nouveau masque ----
type GrilleRes = { ok: true; grille: { code: string; label: string; dim: number; values: string[] } } | { ok: false; error: string };
const codeOf = (v: string) => clean(v, 16).toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
const splitVals = (t: string) => t.split(/\r?\n|;|,(?!\d)/).map((x) => clean(x, 40)).filter(Boolean);

async function loadDims() {
  const ctx = await requireManager();
  const s = structuredClone(ctx.tenant.settings);
  s.company ??= {};
  return { ...ctx, s, grilles: grillesFor(s, ctx.tenant.metier) };
}

/** Ajoute des valeurs (une ou plusieurs, séparées par des virgules ou des retours) à une grille. */
export async function ajouterValeursGrille(code: string, texte: string): Promise<GrilleRes> {
  const { user, tenant, s, grilles } = await loadDims();
  const g = grilles.find((x) => x.code === code);
  if (!g) return { ok: false, error: "Grille inconnue" };
  const vals = splitVals(texte);
  if (!vals.length) return { ok: false, error: "Saisis au moins une valeur" };
  const items = [...(g.items ?? [])];
  for (const v of vals) {
    const same = items.find((i) => i.label.toLowerCase() === v.toLowerCase());
    if (same) same.active = true;
    else items.push({ code: "", label: v, active: true });
  }
  g.items = items.slice(0, 200);
  s.company!.grilles = grilles.map((x) => ({ code: x.code, label: x.label, dim: x.dim, values: x.items!.filter((i) => i.active).map((i) => i.label), items: x.items }));
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Grille ${g.label} : ${vals.join(", ")} ajouté(s) depuis la fiche article` });
  return { ok: true, grille: { code: g.code, label: g.label, dim: g.dim, values: g.items.filter((i) => i.active).map((i) => i.label) } };
}

/** Crée une grille de valeurs pour une dimension. */
export async function creerGrille(dim: number, libelle: string, texte: string): Promise<GrilleRes> {
  const { user, tenant, s, grilles } = await loadDims();
  const dims = dimensionsFor(s, tenant.metier);
  if (!Number.isInteger(dim) || dim < 1 || dim > dims.nb) return { ok: false, error: "Dimension inconnue" };
  const label = clean(libelle, 40);
  if (!label) return { ok: false, error: "Le nom de la grille est obligatoire" };
  let code = codeOf(label) || "GRILLE";
  if (grilles.some((g) => g.label.toLowerCase() === label.toLowerCase())) return { ok: false, error: `La grille « ${label} » existe déjà` };
  for (let i = 2; grilles.some((g) => g.code === code); i++) code = (codeOf(label) || "GRILLE").slice(0, 13) + "_" + i;
  const vals = [...new Set(splitVals(texte))];
  if (!vals.length) return { ok: false, error: "Saisis au moins une valeur" };
  const items = vals.map((v) => ({ code: "", label: v, active: true }));
  s.company!.grilles = [...grilles.map((x) => ({ code: x.code, label: x.label, dim: x.dim, values: x.values, items: x.items })), { code, label, dim, values: vals, items }];
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Grille « ${label} » créée depuis la fiche article` });
  return { ok: true, grille: { code, label, dim, values: vals } };
}

/** Enregistre les grilles choisies comme masque réutilisable. */
export async function creerMasque(libelle: string, codes: string[]): Promise<{ ok: true; masque: Masque } | { ok: false; error: string }> {
  const { user, tenant, s, grilles } = await loadDims();
  const label = clean(libelle, 60);
  if (!label) return { ok: false, error: "Le nom du masque est obligatoire" };
  const masques = masquesFor(s, tenant.metier);
  if (masques.some((m) => m.label.toLowerCase() === label.toLowerCase())) return { ok: false, error: `Le masque « ${label} » existe déjà` };
  const dimsVues = new Set<number>();
  const gs = codes.filter((c) => { const g = grilles.find((x) => x.code === c); return g && !dimsVues.has(g.dim) && dimsVues.add(g.dim); }).slice(0, MAX_DIMENSIONS);
  if (!gs.length) return { ok: false, error: "Choisis au moins une grille" };
  let code = codeOf(label) || "MASQUE";
  for (let i = 2; masques.some((m) => m.code === code); i++) code = (codeOf(label) || "MASQUE").slice(0, 13) + "_" + i;
  const masque = { code, label, grilles: gs };
  s.company!.masques = [...masques, masque];
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Masque « ${label} » créé depuis la fiche article` });
  return { ok: true, masque };
}
