import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { ALLERGENES, calculerCout, type Cout } from "./recettes-calc";

export type FicheLigne = { ingredientId: string; qte: number; unite: string };
export type FicheDonnees = {
  rendement: number; uniteRendement: string; pertePct: number; minutes: number; tauxHoraireCents: number; fraisCents: number; margeCiblePct: number | null;
  lignes: FicheLigne[];
};
export type Ingredient = { id: string; label: string; unite: string; coutCents: number; fabrique: boolean };
export type Analyse = {
  cout: Cout; allergenes: string[]; ecartPct: number | null; coutEnregistreCents: number;
};

const codesAllergenes = new Set<string>(ALLERGENES.map(([c]) => c));
export function lireAllergenes(profile: Record<string, unknown> | null | undefined): string[] {
  const v = profile?.allergenes14;
  return (typeof v === "string" ? v.split(",") : []).map((x) => x.trim()).filter((x) => codesAllergenes.has(x));
}

/** Charge tout ce qu'il faut pour calculer les fiches de l'espace (les espaces de restauration sont de petite taille). */
export async function chargerRecettes(tenantId: string) {
  const [prods, fiches, lignes] = await Promise.all([
    db.select().from(schema.products).where(eq(schema.products.tenantId, tenantId)),
    db.select().from(schema.fichesTechniques).where(eq(schema.fichesTechniques.tenantId, tenantId)),
    db.select().from(schema.ficheLignes).where(eq(schema.ficheLignes.tenantId, tenantId)),
  ]);
  const parProduit = new Map(prods.map((p) => [p.id, p]));
  const ficheDe = new Map(fiches.map((f) => [f.productId, f]));
  const lignesDe = new Map<string, typeof lignes>();
  for (const l of [...lignes].sort((a, b) => a.position - b.position)) lignesDe.set(l.ficheId, [...(lignesDe.get(l.ficheId) ?? []), l]);
  const memoCout = new Map<string, { coutCents: number; unite: string }>();
  const memoAll = new Map<string, Set<string>>();

  const uniteArticle = (id: string) => String((parProduit.get(id)?.profile as Record<string, unknown> | undefined)?.unite ?? "").trim() || "pièce";

  /** Coût d'une unité de l'article : coût de revient de la fiche si elle existe, sinon prix d'achat. */
  function coutUnitaire(id: string, pile: string[] = []): { coutCents: number; unite: string } {
    const m = memoCout.get(id); if (m) return m;
    const f = ficheDe.get(id);
    let r: { coutCents: number; unite: string };
    if (f && !pile.includes(id)) {
      const ls = (lignesDe.get(f.id) ?? []).map((l) => { const c = coutUnitaire(l.ingredientId, [...pile, id]); return { coutUnitaireCents: c.coutCents, uniteIngredient: c.unite, qte: l.qte, unite: l.unite }; });
      r = { coutCents: calculerCout({ rendement: f.rendement, pertePct: f.pertePct, minutes: f.minutes, tauxHoraireCents: f.tauxHoraireCents, fraisCents: f.fraisCents }, ls).parUniteCents, unite: f.uniteRendement };
    } else {
      r = { coutCents: parProduit.get(id)?.costCents ?? 0, unite: uniteArticle(id) };
    }
    if (!pile.length) memoCout.set(id, r);
    return r;
  }
  function allergenesDe(id: string, pile: string[] = []): Set<string> {
    const m = memoAll.get(id); if (m) return m;
    const out = new Set(lireAllergenes(parProduit.get(id)?.profile as Record<string, unknown>));
    const f = ficheDe.get(id);
    if (f && !pile.includes(id)) for (const l of lignesDe.get(f.id) ?? []) for (const a of allergenesDe(l.ingredientId, [...pile, id])) out.add(a);
    if (!pile.length) memoAll.set(id, out);
    return out;
  }
  function analyser(id: string): Analyse | null {
    const f = ficheDe.get(id); if (!f) return null;
    const ls = (lignesDe.get(f.id) ?? []).map((l) => { const c = coutUnitaire(l.ingredientId, [id]); return { coutUnitaireCents: c.coutCents, uniteIngredient: c.unite, qte: l.qte, unite: l.unite }; });
    const cout = calculerCout({ rendement: f.rendement, pertePct: f.pertePct, minutes: f.minutes, tauxHoraireCents: f.tauxHoraireCents, fraisCents: f.fraisCents }, ls);
    const ref = f.coutEnregistreCents;
    return { cout, allergenes: ALLERGENES.map(([c]) => c).filter((c) => allergenesDe(id).has(c)), coutEnregistreCents: ref, ecartPct: ref > 0 ? ((cout.parUniteCents - ref) / ref) * 100 : null };
  }
  return { prods, parProduit, ficheDe, lignesDe, coutUnitaire, allergenesDe, analyser, uniteArticle };
}

export async function ingredientsPossibles(tenantId: string, sauf?: string): Promise<Ingredient[]> {
  const r = await chargerRecettes(tenantId);
  return r.prods.filter((p) => p.id !== sauf && p.active && !p.parentId && p.type !== "prestation").map((p) => {
    const c = r.coutUnitaire(p.id); return { id: p.id, label: (p.sku ? `${p.sku} · ` : "") + p.name, unite: c.unite, coutCents: c.coutCents, fabrique: r.ficheDe.has(p.id) };
  }).sort((a, b) => a.label.localeCompare(b.label, "fr"));
}

export async function ficheDeProduit(tenantId: string, productId: string): Promise<FicheDonnees | null> {
  const f = await db.query.fichesTechniques.findFirst({ where: and(eq(schema.fichesTechniques.tenantId, tenantId), eq(schema.fichesTechniques.productId, productId)) });
  if (!f) return null;
  const ls = await db.select().from(schema.ficheLignes).where(eq(schema.ficheLignes.ficheId, f.id));
  return { rendement: f.rendement, uniteRendement: f.uniteRendement, pertePct: f.pertePct, minutes: f.minutes, tauxHoraireCents: f.tauxHoraireCents, fraisCents: f.fraisCents, margeCiblePct: f.margeCiblePct,
    lignes: ls.sort((a, b) => a.position - b.position).map((l) => ({ ingredientId: l.ingredientId, qte: l.qte, unite: l.unite })) };
}

/** Enregistre (ou supprime, si aucune ligne) la fiche d'un article ; refuse une recette qui se contient elle-même. Renvoie le coût par unité. */
export async function enregistrerFiche(tenantId: string, productId: string, d: FicheDonnees): Promise<number | null> {
  const lignes = d.lignes.filter((l) => l.ingredientId && l.qte > 0);
  const existante = await db.query.fichesTechniques.findFirst({ where: eq(schema.fichesTechniques.productId, productId) });
  if (!lignes.length) {
    if (existante) await db.delete(schema.fichesTechniques).where(eq(schema.fichesTechniques.id, existante.id));
    return null;
  }
  if (lignes.some((l) => l.ingredientId === productId)) throw new Error("Une recette ne peut pas contenir l'article qu'elle fabrique.");
  const ids = lignes.map((l) => l.ingredientId);
  const ok = await db.select({ id: schema.products.id }).from(schema.products).where(and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, ids)));
  if (ok.length !== new Set(ids).size) throw new Error("Ingrédient inconnu.");
  // Cycle : un ingrédient fabriqué dont la recette contient (directement ou non) cet article.
  const r = await chargerRecettes(tenantId);
  const contient = (id: string, cible: string, vu = new Set<string>()): boolean => {
    if (id === cible) return true; if (vu.has(id)) return false; vu.add(id);
    const f = r.ficheDe.get(id); if (!f) return false;
    return (r.lignesDe.get(f.id) ?? []).some((l) => contient(l.ingredientId, cible, vu));
  };
  if (ids.some((i) => contient(i, productId))) throw new Error("Cette recette créerait une boucle : un de ses ingrédients contient déjà cet article.");
  const rendement = d.rendement > 0 ? d.rendement : 1;
  const vals = { rendement, uniteRendement: d.uniteRendement.trim() || "portion", pertePct: Math.min(Math.max(d.pertePct, 0), 95), minutes: Math.max(0, Math.round(d.minutes)), tauxHoraireCents: Math.max(0, Math.round(d.tauxHoraireCents)), fraisCents: Math.max(0, Math.round(d.fraisCents)), margeCiblePct: d.margeCiblePct };
  const id = await db.transaction(async (tx) => {
    let fid = existante?.id;
    if (fid) { await tx.update(schema.fichesTechniques).set({ ...vals, enregistreLe: new Date() }).where(eq(schema.fichesTechniques.id, fid)); await tx.delete(schema.ficheLignes).where(eq(schema.ficheLignes.ficheId, fid)); }
    else { const [n] = await tx.insert(schema.fichesTechniques).values({ tenantId, productId, ...vals }).returning({ id: schema.fichesTechniques.id }); fid = n.id; }
    await tx.insert(schema.ficheLignes).values(lignes.map((l, i) => ({ tenantId, ficheId: fid!, ingredientId: l.ingredientId, qte: l.qte, unite: l.unite, position: i })));
    return fid!;
  });
  const apres = await chargerRecettes(tenantId);
  const a = apres.analyser(productId)!;
  await db.update(schema.fichesTechniques).set({ coutEnregistreCents: a.cout.parUniteCents }).where(eq(schema.fichesTechniques.id, id));
  return a.cout.parUniteCents;
}
