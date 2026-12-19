import { finDuJour } from "@/lib/fuseau";
import "server-only";
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import { db, schema } from "@/db";

/**
 * Historique daté des prix d'achat et de revient (GYL 12 déc.).
 * Une ligne = l'état complet des prix d'un article à un instant (fiche : prix d'achat et revient de base ; stock : dernier achat,
 * dernier revient, prix moyen pondéré d'achat). Un stock « à date » est valorisé avec la dernière ligne antérieure ou égale à cette date.
 *
 * Alimentation : réception, facture sans réception, calcul de revient, enregistrement de la fiche article (enregistrerPrix).
 * Reconstitution du passé (reconstituerPrix) : une ligne de départ à la création de l'article avec les valeurs actuelles de la fiche
 * (valeur la plus ancienne connue, marquée « reconstitué »), puis une ligne par réception passée (dernier achat et PMP recalculés
 * dans l'ordre des réceptions) ; les revient datés viennent des calculs de revient des réceptions.
 */
type Tx = Pick<typeof db, "query" | "insert" | "select">;
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

type Instantane = { paFiche: number | null; prFiche: number | null; dernierPa: number | null; dernierPr: number | null; pmpPa: number | null };
const instantane = (p: { costCents: number | null; profile: Record<string, unknown> }): Instantane => ({
  paFiche: p.costCents ?? null, prFiche: n(p.profile.revientCents), dernierPa: n(p.profile.dernierAchatCents), dernierPr: n(p.profile.dernierRevientCents), pmpPa: n(p.profile.pmpCents),
});
const egal = (a: Instantane, b: Instantane) => a.paFiche === b.paFiche && a.prFiche === b.prFiche && a.dernierPa === b.dernierPa && a.dernierPr === b.dernierPr && a.pmpPa === b.pmpPa;

/** Enregistre l'état actuel des prix des articles s'il a changé depuis la dernière ligne d'historique (à appeler après toute mise à jour de prix). */
export async function enregistrerPrix(tenantId: string, productIds: string[], source: string, ref = "", tx: Tx = db) {
  const ids = [...new Set(productIds)].filter(Boolean);
  if (!ids.length) return;
  const prods = await tx.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, ids)), columns: { id: true, costCents: true, profile: true } });
  for (const p of prods) {
    const cur = instantane(p);
    const [dern] = await tx.select().from(schema.prixHistorique).where(and(eq(schema.prixHistorique.tenantId, tenantId), eq(schema.prixHistorique.productId, p.id))).orderBy(sql`${schema.prixHistorique.dateEffet} desc`).limit(1);
    if (dern && egal(cur, { paFiche: dern.paFiche, prFiche: dern.prFiche, dernierPa: dern.dernierPa, dernierPr: dern.dernierPr, pmpPa: dern.pmpPa })) continue;
    await tx.insert(schema.prixHistorique).values({ tenantId, productId: p.id, ...cur, source, ref });
  }
}

/** Reconstitue le passé des articles sans historique (idempotent) : ligne de départ + une ligne par réception passée. */
export async function reconstituerPrix(tenantId: string, seulement?: string[]) {
  const sans = await db.execute(sql`select p.id from products p where p.tenant_id = ${tenantId} and not exists (select 1 from prix_historique h where h.product_id = p.id)`);
  const filtre = seulement ? new Set(seulement) : null;
  const ids = (sans.rows as { id: string }[]).map((r) => r.id).filter((id) => !filtre || filtre.has(id));
  if (!ids.length) return 0;
  const [prods, recs] = await Promise.all([
    db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, ids)), columns: { id: true, costCents: true, profile: true, createdAt: true } }),
    db.query.receptions.findMany({ where: eq(schema.receptions.tenantId, tenantId), orderBy: asc(schema.receptions.createdAt), columns: { number: true, createdAt: true, lines: true } }),
  ]);
  const aFaire = new Set(ids);
  const lignes: (typeof schema.prixHistorique.$inferInsert)[] = [];
  const parId = new Map(prods.map((p) => [p.id, p]));
  for (const p of prods) {
    const cur = instantane(p);
    // Départ : valeurs actuelles de la fiche, sans dernier achat ni PMP (inconnus avant la première réception).
    lignes.push({ tenantId, productId: p.id, dateEffet: p.createdAt, ...cur, dernierPa: null, dernierPr: null, pmpPa: null, source: "reconstitue", ref: "Valeur connue la plus ancienne", reconstitue: true });
  }
  const cumul = new Map<string, { q: number; v: number }>();
  for (const r of recs) {
    for (const l of Array.isArray(r.lines) ? r.lines : []) {
      if (!aFaire.has(l.productId) || l.unitCostCents == null || !(l.qty > 0)) continue;
      const x = cumul.get(l.productId) ?? { q: 0, v: 0 };
      x.q += l.qty; x.v += l.qty * l.unitCostCents; cumul.set(l.productId, x);
      const p = parId.get(l.productId)!;
      lignes.push({ tenantId, productId: l.productId, dateEffet: r.createdAt, ...instantane(p), dernierPa: l.unitCostCents, dernierPr: null, pmpPa: Math.round(x.v / x.q), source: "reception", ref: `R${String(r.number).padStart(5, "0")}`, reconstitue: true });
    }
  }
  for (let i = 0; i < lignes.length; i += 500) await db.insert(schema.prixHistorique).values(lignes.slice(i, i + 500));
  return ids.length;
}

/** À appeler AVANT de modifier des prix : fige l'état d'avant (ligne de départ) pour les articles qui n'ont pas encore d'historique. */
export const amorcerPrix = (tenantId: string, productIds: string[]) => reconstituerPrix(tenantId, productIds);

export type PrixADate = { paFiche: number | null; prFiche: number | null; dernierPa: number | null; dernierPr: number | null; pmpPa: number | null; reconstitue: boolean };

/** Prix de chaque article tels qu'ils étaient à la fin du jour `date` (AAAA-MM-JJ). Sans ligne antérieure : la plus ancienne connue. */
export async function prixADate(tenantId: string, date: string): Promise<Map<string, PrixADate>> {
  await reconstituerPrix(tenantId);
  const fin = finDuJour(date);
  const rows = await db.select().from(schema.prixHistorique).where(and(eq(schema.prixHistorique.tenantId, tenantId))).orderBy(asc(schema.prixHistorique.dateEffet));
  const res = new Map<string, PrixADate>();
  const premiere = new Map<string, PrixADate>();
  for (const h of rows) {
    const v: PrixADate = { paFiche: h.paFiche, prFiche: h.prFiche, dernierPa: h.dernierPa, dernierPr: h.dernierPr, pmpPa: h.pmpPa, reconstitue: h.reconstitue };
    if (!premiere.has(h.productId)) premiere.set(h.productId, v);
    if (h.dateEffet <= fin) res.set(h.productId, v);
  }
  for (const [id, v] of premiere) if (!res.has(id)) res.set(id, v);
  return res;
}
void lte;
