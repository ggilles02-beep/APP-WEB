// Données de la recherche multicritère des articles (Gestion > Articles et écran de vente).
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { TenantSettings } from "@/lib/metiers";
import { PRODUCT_TYPES } from "@/lib/metiers";
import { dimensionsFor, grillesFor, listesArticlesFor, socNum } from "@/lib/societe";
import { knownSuppliers } from "@/lib/achats";
import { enVente } from "@/lib/articles";
import { lireAxes } from "@/lib/declinaisons";
import { dimOptions, type DimOpts } from "@/lib/dimfiltre";

export type ArticleRow = {
  id: string; parentId: string | null; sku: string; name: string; codes: string[]; type: string; typeLabel: string;
  categoryId: string; category: string; fournisseur: string; collection: string; rayon: string; famille: string; marque: string;
  sousFamille: string; saison: string;
  nature: string; division: string; unite: string; origine: string; tarif: string; motsCles: string;
  priceCents: number; costCents: number | null; stock: number | null; seuil: number;
  active: boolean; enVente: boolean; suspendu: boolean; ferme: boolean; temporaire: boolean;
  created: string; updated: string; values: string[]; dimVals: Record<number, string>; nbDecl: number; masque: string; nbMatch?: number;
};
export type SearchConf = {
  listes: ReturnType<typeof listesArticlesFor>;
  suppliers: string[];
  categories: { id: string; name: string }[];
  types: { key: string; label: string }[];
  dims: { actif: boolean; nb: number; noms: string[] };
  grilles: { code: string; dim: number; values: string[] }[];
  dimOpts: DimOpts;
};

const S = (v: unknown) => (typeof v === "string" ? v : "");

export async function articleRows(tenantId: string, s: TenantSettings, metier: string): Promise<{ rows: ArticleRow[]; conf: SearchConf }> {
  const [prods, cats, suppliers] = await Promise.all([
    db.query.products.findMany({ where: eq(schema.products.tenantId, tenantId), orderBy: asc(schema.products.name) }),
    db.query.categories.findMany({ where: and(eq(schema.categories.tenantId, tenantId)), orderBy: asc(schema.categories.position) }),
    knownSuppliers(tenantId),
  ]);
  const catName = new Map(cats.map((c) => [c.id, c.name]));
  const seuil = socNum(s, "stock", "seuilAlerte");
  const kids = new Map<string, typeof prods>();
  for (const k of prods) if (k.parentId) kids.set(k.parentId, [...(kids.get(k.parentId) ?? []), k]);
  const byId = new Map(prods.map((p) => [p.id, p]));
  const rows: ArticleRow[] = prods.map((p) => {
    const pr = p.profile;
    const axes = p.parentId ? lireAxes(byId.get(p.parentId)?.profile ?? {}) : [];
    const dimVals: Record<number, string> = {};
    (p.variant?.values ?? []).forEach((v, i) => { if (axes[i]) dimVals[axes[i].dim] = v; });
    const mq = (p.parentId ? byId.get(p.parentId)?.profile.masque : pr.masque);
    const ks = (kids.get(p.id) ?? []).filter((k) => k.active);
    const codes = [S(pr.codeBarre) || S(p.attributes.code_barre), ...S(pr.autresCodes).split(/\s+/)].filter(Boolean);
    return {
      id: p.id, parentId: p.parentId, sku: p.sku ?? "", name: p.name, codes, type: p.type, typeLabel: PRODUCT_TYPES[p.type as keyof typeof PRODUCT_TYPES] ?? p.type,
      categoryId: p.categoryId ?? "", category: catName.get(p.categoryId ?? "") ?? "", fournisseur: S(pr.fournisseur), collection: S(pr.collection),
      rayon: S(pr.rayon), famille: S(pr.famille), sousFamille: S(pr.sousFamille), saison: S(pr.saison), marque: S(pr.marque) || S(p.attributes.marque), nature: S(pr.nature), division: S(pr.division),
      unite: S(pr.unite), origine: S(pr.origine), tarif: S(pr.categorieTarif), motsCles: `${S(pr.motsCles)} ${S(pr.libelle2)}`.trim(),
      priceCents: p.priceCents, costCents: p.costCents,
      stock: ks.length ? ks.reduce((n, k) => n + (k.stock ?? 0), 0) : p.stock,
      seuil: typeof pr.seuilAlerte === "number" ? pr.seuilAlerte : seuil,
      active: p.active, enVente: p.active && enVente(pr), suspendu: pr.suspendu === true, ferme: pr.ferme === true, temporaire: pr.temporaire === true,
      created: p.createdAt.toISOString().slice(0, 10), updated: (p.updatedAt ?? p.createdAt).toISOString().slice(0, 10),
      values: p.variant?.values ?? [], dimVals, nbDecl: ks.length, masque: typeof mq === "string" ? mq : "",
    };
  });
  return {
    rows,
    conf: {
      listes: listesArticlesFor(s),
      suppliers,
      categories: cats.map((c) => ({ id: c.id, name: c.name })),
      types: s.productTypes.map((t) => ({ key: t, label: PRODUCT_TYPES[t] })),
      dims: dimensionsFor(s, metier),
      grilles: grillesFor(s, metier).map((g) => ({ code: g.code, dim: g.dim, values: g.values })),
      dimOpts: dimOptions(s, metier),
    },
  };
}
