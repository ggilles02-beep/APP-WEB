import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { eanInterne } from "@/lib/articles";
import { MAX_COMBINAISONS, grillesFor } from "@/lib/societe";

export type Axe = { dim: number; grille: string; values: string[] };
type Product = typeof schema.products.$inferSelect;

/** Clés de la fiche propres à chaque déclinaison (les autres viennent de la référence). */
const PROPRES = new Set(["codeBarre", "typeCodeBarre", "autresCodes", "prixPropre", "dernierAchatCents", "pmpCents", "declinaisons"]);

/** Code d'une valeur de grille : son code s'il est saisi, sinon son libellé en majuscules sans accents (6 caractères). */
export function codeValeur(items: { code: string; label: string }[] | undefined, v: string) {
  const it = items?.find((i) => i.label === v);
  const base = (it?.code || v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "");
  return base.slice(0, 6) || "X";
}

export function combinaisons(axes: Axe[]): string[][] {
  return axes.reduce<string[][]>((acc, a) => acc.flatMap((c) => a.values.map((v) => [...c, v])), [[]]);
}
export function lireAxes(profile: Record<string, unknown>): Axe[] {
  try {
    const a = JSON.parse(String(profile.declinaisons ?? "[]"));
    return Array.isArray(a) ? a.filter((x) => x && Array.isArray(x.values) && x.values.length) : [];
  } catch {
    return [];
  }
}

/** Numéro suivant pour un EAN 13 interne, d'après les codes déjà attribués. */
export async function prochainEan(tenantId: string) {
  const all = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenantId), columns: { profile: true } });
  return 1 + Math.max(0, ...all.map((x) => (typeof x.profile.codeBarre === "string" && /^2\d{12}$/.test(x.profile.codeBarre) ? Number(x.profile.codeBarre.slice(1, 12)) : 0)));
}

const childProfile = (parent: Product, own: Record<string, unknown>) => {
  const p: Record<string, string | boolean | number | null> = {};
  for (const [k, v] of Object.entries(parent.profile)) if (!PROPRES.has(k)) p[k] = v;
  for (const [k, v] of Object.entries(own)) if (PROPRES.has(k)) p[k] = v as string | boolean | number | null;
  return p;
};

/**
 * Crée les déclinaisons manquantes de la référence (une par combinaison des valeurs choisies),
 * avec un EAN 13 interne chacune ; désactive celles qui ne font plus partie des combinaisons.
 * Les déclinaisons gardent leur historique (ventes, mouvements).
 */
export async function genererDeclinaisons(parent: Product, axes: Axe[], tenuStock: boolean, by: string) {
  const combos = combinaisons(axes);
  if (!axes.length) return { created: 0, total: 0 };
  if (combos.length > MAX_COMBINAISONS) throw new Error(`Trop de combinaisons (${combos.length}) : ${MAX_COMBINAISONS} au maximum par article`);
  const existing = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, parent.tenantId), eq(schema.products.parentId, parent.id)) });
  const byKey = new Map(existing.map((c) => [c.variant?.key ?? "", c]));
  let ean = await prochainEan(parent.tenantId);
  // Code de l'article dimensionné = code du générique + code de chaque valeur (ex. TSH-M-NOIR), unique dans le commerce.
  const tenant = await db.query.tenants.findFirst({ where: eq(schema.tenants.id, parent.tenantId), columns: { settings: true, metier: true } });
  const grilles = tenant ? grillesFor(tenant.settings, tenant.metier) : [];
  const skus = new Set((await db.query.products.findMany({ where: eq(schema.products.tenantId, parent.tenantId), columns: { sku: true } })).map((x) => x.sku).filter(Boolean));
  const skuFor = (values: string[]) => {
    const base = [parent.sku || "ART", ...values.map((v, i) => codeValeur(grilles.find((g) => g.code === axes[i]?.grille)?.items, v))].join("-").slice(0, 60);
    let sku = base;
    for (let k = 2; skus.has(sku); k++) sku = `${base}-${k}`;
    skus.add(sku);
    return sku;
  };
  const keys = new Set<string>();
  const rows: (typeof schema.products.$inferInsert)[] = [];
  for (const values of combos) {
    const key = values.join("|");
    keys.add(key);
    if (byKey.has(key)) continue;
    const code = eanInterne(ean++);
    rows.push({
      tenantId: parent.tenantId,
      parentId: parent.id,
      variant: { key, values },
      name: `${parent.name} ${values.join(" / ")}`,
      sku: skuFor(values),
      type: parent.type,
      categoryId: parent.categoryId,
      priceCents: parent.priceCents,
      costCents: parent.costCents,
      vatRate: parent.vatRate,
      stock: tenuStock ? 0 : null,
      active: parent.active,
      attributes: parent.attributes,
      profile: childProfile(parent, { codeBarre: code, typeCodeBarre: "EAN 13" }),
      createdBy: by,
    });
  }
  if (rows.length) await db.insert(schema.products).values(rows);
  const gone = existing.filter((c) => !keys.has(c.variant?.key ?? "") && c.active).map((c) => c.id);
  if (gone.length) await db.update(schema.products).set({ active: false, updatedAt: new Date(), updatedBy: by }).where(inArray(schema.products.id, gone));
  const back = existing.filter((c) => keys.has(c.variant?.key ?? "") && !c.active).map((c) => c.id);
  if (back.length && parent.active) await db.update(schema.products).set({ active: true }).where(inArray(schema.products.id, back));
  return { created: rows.length, total: combos.length };
}

/** Recopie sur les déclinaisons ce qui est commun avec la référence (libellé, catégorie, TVA, prix non personnalisés…). */
export async function propager(parent: Product, by: string) {
  const kids = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, parent.tenantId), eq(schema.products.parentId, parent.id)) });
  for (const c of kids) {
    await db
      .update(schema.products)
      .set({
        name: `${parent.name} ${(c.variant?.values ?? []).join(" / ")}`,
        type: parent.type,
        categoryId: parent.categoryId,
        vatRate: parent.vatRate,
        costCents: parent.costCents,
        priceCents: c.profile.prixPropre === true ? c.priceCents : parent.priceCents,
        attributes: parent.attributes,
        profile: childProfile(parent, c.profile),
        ...(parent.active ? {} : { active: false }),
        updatedAt: new Date(),
        updatedBy: by,
      })
      .where(eq(schema.products.id, c.id));
  }
  return kids.length;
}

/** Jeu d'exemple « prêt-à-porter » : trois références déclinées en tailles / pointures et coloris, avec un peu de stock. */
export async function exemplePretAPorter(tenantId: string, userId: string, by: string) {
  const { addMovement } = await import("@/lib/stock");
  const exists = await db.query.products.findFirst({ where: and(eq(schema.products.tenantId, tenantId), eq(schema.products.sku, "PAP-TSHIRT")) });
  if (exists) return 0;
  let cat = await db.query.categories.findFirst({ where: and(eq(schema.categories.tenantId, tenantId), eq(schema.categories.name, "Prêt-à-porter")) });
  if (!cat) [cat] = await db.insert(schema.categories).values({ tenantId, name: "Prêt-à-porter", color: "#0c3558", position: 99 }).returning();
  const refs = [
    { sku: "PAP-TSHIRT", name: "T-shirt col rond", price: 1990, cost: 650, famille: "Textile", masque: "VETEMENT", axes: [{ dim: 1, grille: "TAILLES", values: ["XS", "S", "M", "L", "XL", "XXL"] }, { dim: 2, grille: "COLORIS", values: ["Noir", "Blanc", "Bleu"] }] },
    { sku: "PAP-JEAN", name: "Jean coupe droite", price: 5990, cost: 2100, famille: "Textile", masque: "VETEMENT", axes: [{ dim: 1, grille: "TAILLES", values: ["S", "M", "L", "XL"] }, { dim: 2, grille: "COLORIS", values: ["Bleu", "Noir"] }] },
    { sku: "PAP-BASKET", name: "Baskets cuir", price: 8900, cost: 3400, famille: "Chaussures", masque: "CHAUSSURE", axes: [{ dim: 5, grille: "POINTURES", values: ["38", "39", "40", "41", "42", "43", "44"] }, { dim: 2, grille: "COLORIS", values: ["Blanc", "Noir"] }] },
  ];
  let n = 0;
  for (const r of refs) {
    const [parent] = await db
      .insert(schema.products)
      .values({
        tenantId, categoryId: cat.id, name: r.name, sku: r.sku, type: "produit", priceCents: r.price, costCents: r.cost, vatRate: 2000, stock: null,
        attributes: {}, createdBy: by,
        profile: { nature: "Marchandise", rayon: "Prêt-à-porter", famille: r.famille, collection: "Été 2027", tenuStock: true, declinaisons: JSON.stringify(r.axes), masque: r.masque, remisableLigne: true, remisablePied: true, fidelite: true },
      })
      .returning();
    await genererDeclinaisons(parent, r.axes, true, by);
    const kids = await db.query.products.findMany({ where: eq(schema.products.parentId, parent.id) });
    for (const [i, k] of kids.entries()) {
      const q = [0, 2, 3, 5, 1, 4][i % 6];
      if (q) await addMovement({ tenantId, userId, productId: k.id, type: "ajustement", quantity: q, note: "Jeu d'exemple prêt-à-porter" });
    }
    n += kids.length;
  }
  return n;
}
