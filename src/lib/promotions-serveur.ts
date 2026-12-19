// Promotions : accès à la base (chargement, contexte du ticket). Le calcul est dans lib/promotions.ts.
import { and, asc, eq } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { flag } from "./articles";
import { reglePropre, type AttrsP, type LigneP, type PromoDef, type ReglagesPromo } from "./promotions";

type Prod = typeof schema.products.$inferSelect;
type Row = typeof schema.promotions.$inferSelect;

export const versDef = (r: Row): PromoDef => ({ id: r.id, number: r.number, nom: r.nom, actif: r.actif, debut: r.debut, fin: r.fin, regle: reglePropre(r.regle) });

/** Promotions du commerce (actives seulement avec `actives`), par numéro. */
export async function chargerPromos(tenantId: string, opts: { actives?: boolean; tx?: Tx } = {}): Promise<PromoDef[]> {
  const x = opts.tx ?? db;
  const rows = await x
    .select()
    .from(schema.promotions)
    .where(and(eq(schema.promotions.tenantId, tenantId), ...(opts.actives ? [eq(schema.promotions.actif, true)] : [])))
    .orderBy(asc(schema.promotions.number));
  return rows.map(versDef);
}

/** Attributs servant aux cibles : ceux de l'article, sinon ceux de son générique (article décliné). */
export function attrsProduit(p: Prod, parent?: Prod | null): AttrsP {
  const v = (k: string) => {
    const x = p.profile[k];
    const y = parent?.profile[k];
    return typeof x === "string" && x ? x : typeof y === "string" ? y : "";
  };
  return { categoryId: p.categoryId ?? parent?.categoryId ?? null, famille: v("famille"), rayon: v("rayon"), marque: v("marque"), fournisseur: v("fournisseur"), collection: v("collection") };
}

/** Ligne du moteur à partir d'un article. */
export function ligneP(key: string, p: Prod, parent: Prod | null | undefined, qty: number, manuelCents: number): LigneP {
  return {
    key, productId: p.id, parentId: p.parentId ?? null, qty, prixCents: p.priceCents, poids: p.type === "poids",
    remisableLigne: flag(p.profile, "remisableLigne"), remisablePied: flag(p.profile, "remisablePied"), manuelCents, attrs: attrsProduit(p, parent),
  };
}

/** Client fidèle au sens des réglages : titulaire d'une carte, ou client qui a des points. */
export function estFidele(c: { loyaltyCard: string | null; loyaltyPoints: number } | null | undefined, r: ReglagesPromo) {
  if (!c) return false;
  return r.fideles === "points" ? c.loyaltyPoints > 0 : !!c.loyaltyCard?.trim();
}

/** Valeurs proposées pour les cibles : listes de choix, fournisseurs connus et valeurs déjà saisies dans les fiches articles. */
export async function valeursCibles(tenantId: string, s: import("./metiers").TenantSettings) {
  const { listesArticlesFor } = await import("./societe");
  const { knownSuppliers } = await import("./achats");
  const [prods, cats, fourn] = await Promise.all([
    db.select({ id: schema.products.id, sku: schema.products.sku, name: schema.products.name, parentId: schema.products.parentId, profile: schema.products.profile, active: schema.products.active, priceCents: schema.products.priceCents, costCents: schema.products.costCents, vatRate: schema.products.vatRate })
      .from(schema.products).where(eq(schema.products.tenantId, tenantId)).orderBy(asc(schema.products.name)),
    db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenantId), orderBy: asc(schema.categories.position) }),
    knownSuppliers(tenantId),
  ]);
  const listes = listesArticlesFor(s);
  const depuis = (k: string) => prods.map((p) => p.profile[k]).filter((v): v is string => typeof v === "string" && !!v.trim()).map((v) => v.trim());
  const tri = (a: string[]) => [...new Set(a)].sort((x, y) => x.localeCompare(y, "fr"));
  return {
    // Prix de vente TTC, prix d'achat HT et prix de revient (GYL 10 déc. : les voir en choisissant l'article à mettre en promotion).
    articles: prods.filter((p) => !p.parentId).map((p) => ({
      id: p.id, sku: p.sku ?? "", name: p.name, actif: p.active, pv: p.priceCents, tva: p.vatRate,
      pa: p.costCents ?? null as number | null,
      pr: typeof p.profile.revientCents === "number" ? p.profile.revientCents : typeof p.profile.dernierRevientCents === "number" ? p.profile.dernierRevientCents : null as number | null,
    })),
    categorie: cats.map((c) => ({ id: c.id, name: c.name })),
    famille: tri([...listes.familles, ...depuis("famille")]),
    rayon: tri([...listes.rayons, ...depuis("rayon")]),
    marque: tri([...listes.marques, ...depuis("marque")]),
    collection: tri([...listes.collections, ...depuis("collection")]),
    fournisseur: tri([...fourn, ...depuis("fournisseur")]),
  };
}
export type ValeursCibles = Awaited<ReturnType<typeof valeursCibles>>;
