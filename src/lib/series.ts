import { FUSEAU } from "@/lib/fuseau";
import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { SerieEvenement } from "@/db/schema";
import type { TenantSettings } from "./metiers";

type Exec = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];
export const STATUTS_SERIE: Record<string, { label: string; color: string; bg: string }> = {
  stock: { label: "En stock", color: "#047857", bg: "#d1fae5" },
  transit: { label: "En transit", color: "#92400e", bg: "#fef3c7" },
  vendu: { label: "Vendu", color: "#1d4ed8", bg: "#dbeafe" },
  sorti: { label: "Sorti du stock", color: "#6b7280", bg: "#f3f4f6" },
};
export const seriesActives = (s: TenantSettings) => s.modules?.series === true;
const maintenant = () => new Date().toLocaleString("fr-FR", { timeZone: FUSEAU, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const evt = (type: SerieEvenement["type"], ref: string, par?: string, detail?: string): SerieEvenement => ({ date: maintenant(), type, ref, par, ...(detail ? { detail } : {}) });

/** Numéros saisis ou scannés : un par ligne (ou séparés par des virgules / points-virgules), sans doublon. */
export const lireNumeros = (t: string) => [...new Set(t.split(/[\n\r,;\t]+/).map((x) => x.trim().toUpperCase()).filter(Boolean))].map((x) => x.slice(0, 60));

/** Articles suivis par numéro de série parmi ceux donnés (case de la fiche, ou de l'article générique). */
export async function articlesSuivis(ex: Exec, tenantId: string, ids: string[]) {
  if (!ids.length) return new Set<string>();
  const prods = await ex.select({ id: schema.products.id, parentId: schema.products.parentId, profile: schema.products.profile }).from(schema.products).where(and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, ids)));
  const parentIds = prods.map((p) => p.parentId).filter((x): x is string => !!x);
  const parents = parentIds.length ? await ex.select({ id: schema.products.id, profile: schema.products.profile }).from(schema.products).where(inArray(schema.products.id, parentIds)) : [];
  const pp = new Map(parents.map((p) => [p.id, p.profile]));
  return new Set(prods.filter((p) => p.profile.suiviSerie === true || (p.parentId && pp.get(p.parentId)?.suiviSerie === true)).map((p) => p.id));
}

/** Entrée en stock de numéros (réception, import) : crée le numéro ou le remet en stock s'il était sorti. Rend les numéros refusés (déjà en stock). */
export async function entrerNumeros(ex: Exec, tenantId: string, productId: string, numeros: string[], depot: string, e: SerieEvenement) {
  const refuses: string[] = [];
  const existants = numeros.length ? await ex.select().from(schema.numerosSerie).where(and(eq(schema.numerosSerie.tenantId, tenantId), eq(schema.numerosSerie.productId, productId), inArray(schema.numerosSerie.numero, numeros))) : [];
  const parNum = new Map(existants.map((x) => [x.numero, x]));
  for (const n of numeros) {
    const x = parNum.get(n);
    if (x && (x.statut === "stock" || x.statut === "transit")) { refuses.push(n); continue; }
    if (x) await ex.update(schema.numerosSerie).set({ statut: "stock", depot, saleId: null, historique: sql`${schema.numerosSerie.historique} || ${JSON.stringify([e])}::jsonb` }).where(eq(schema.numerosSerie.id, x.id));
    else await ex.insert(schema.numerosSerie).values({ tenantId, productId, numero: n, statut: "stock", depot, historique: [e] });
  }
  return refuses;
}

/** Change le statut de numéros existants (vente, transfert, sortie…) et ajoute l'évènement à leur historique. */
export async function deplacerNumeros(ex: Exec, tenantId: string, productId: string, numeros: string[], set: { statut: string; depot?: string | null; saleId?: string | null; customerId?: string | null }, e: SerieEvenement, creerSiAbsent = false) {
  for (const n of numeros) {
    const [x] = await ex.select().from(schema.numerosSerie).where(and(eq(schema.numerosSerie.tenantId, tenantId), eq(schema.numerosSerie.productId, productId), eq(schema.numerosSerie.numero, n)));
    if (x) await ex.update(schema.numerosSerie).set({ ...set, historique: sql`${schema.numerosSerie.historique} || ${JSON.stringify([e])}::jsonb` }).where(eq(schema.numerosSerie.id, x.id));
    else if (creerSiAbsent) await ex.insert(schema.numerosSerie).values({ tenantId, productId, numero: n, statut: set.statut, depot: set.depot ?? null, saleId: set.saleId ?? null, customerId: set.customerId ?? null, historique: [e] });
  }
}

/** Numéros en stock d'un article dans un dépôt. */
export async function numerosEnStock(tenantId: string, productIds: string[], depot?: string) {
  if (!productIds.length) return [];
  return db.select({ id: schema.numerosSerie.id, productId: schema.numerosSerie.productId, numero: schema.numerosSerie.numero, depot: schema.numerosSerie.depot }).from(schema.numerosSerie)
    .where(and(eq(schema.numerosSerie.tenantId, tenantId), inArray(schema.numerosSerie.productId, productIds), eq(schema.numerosSerie.statut, "stock"), depot ? eq(schema.numerosSerie.depot, depot) : undefined))
    .orderBy(schema.numerosSerie.numero);
}
