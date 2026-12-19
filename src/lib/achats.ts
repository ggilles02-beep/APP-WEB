import { tarifsParFournisseur } from "./referencement";
import { dimInfos } from "@/lib/dimfiltre";
import { fournisseursDe } from "@/lib/tiers";
import { estTypeFf, refPieceFf, signeFf } from "@/lib/factures-fournisseurs";
import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { stockList } from "@/lib/stock";
import { socNum } from "@/lib/societe";
import { enVente, flag } from "@/lib/articles";
import { db, schema } from "@/db";

export const ORDER_STATUS: Record<string, { label: string; color: string; bg: string }> = {
  brouillon: { label: "Brouillon", color: "#475467", bg: "#f2f4f7" },
  envoyee: { label: "Envoyée", color: "#1d4ed8", bg: "#dbeafe" },
  partielle: { label: "Reçue en partie", color: "#92400e", bg: "#fef3c7" },
  recue: { label: "Reçue", color: "#047857", bg: "#d1fae5" },
  annulee: { label: "Annulée", color: "#991b1b", bg: "#fee2e2" },
  soldee: { label: "Soldée", color: "#5b21b6", bg: "#ede9fe" },
};
export const INV_STATUS: Record<string, { label: string; color: string; bg: string }> = {
  en_cours: { label: "En cours", color: "#1d4ed8", bg: "#dbeafe" },
  valide: { label: "Validé", color: "#047857", bg: "#d1fae5" },
  abandonne: { label: "Abandonné", color: "#475467", bg: "#f2f4f7" },
};
export const ref = (prefix: string, n: number) => `${prefix}${String(n).padStart(5, "0")}`;

/** Articles proposés dans les lignes de commande / réception. */
export async function productsForLines(tenantId: string) {
  const rows = await db.query.products.findMany({
    where: and(eq(schema.products.tenantId, tenantId), eq(schema.products.active, true)),
    columns: { id: true, name: true, sku: true, costCents: true, vatRate: true, stock: true, parentId: true, categoryId: true, profile: true, attributes: true },
    orderBy: asc(schema.products.name),
  });
  // Une référence déclinée se commande et se reçoit par déclinaison (taille, couleur…).
  const parents = new Set(rows.map((r) => r.parentId).filter(Boolean));
  const di = await dimInfos(tenantId);
  const ecoDe = (pr: unknown) => { const v = (pr as Record<string, unknown> | null)?.ecoCents; return typeof v === "number" && v > 0 ? v : null; };
  const par = new Map(rows.map((r) => [r.id, r]));
  return rows.filter((r) => !parents.has(r.id)).map(({ parentId, profile, attributes, ...r }) => ({ ...r, cl: { p: parentId, c: r.categoryId, f: typeof profile.famille === "string" ? profile.famille : null }, ...codesArticle(profile, attributes), four: tarifsParFournisseur(profile), dim: di.get(r.id), gen: parentId ? { id: parentId, sku: par.get(parentId)?.sku ?? "", name: par.get(parentId)?.name ?? "" } : undefined, ecoCents: ecoDe(profile) ?? (parentId ? ecoDe(par.get(parentId)?.profile) : null) }));
}

/** Fournisseurs déjà utilisés (pour la saisie). */
export async function knownSuppliers(tenantId: string) {
  const rows = await db.selectDistinct({ s: schema.purchaseOrders.supplier }).from(schema.purchaseOrders).where(eq(schema.purchaseOrders.tenantId, tenantId));
  const rec = await db.selectDistinct({ s: schema.receptions.supplier }).from(schema.receptions).where(eq(schema.receptions.tenantId, tenantId));
  const fichier = (await fournisseursDe(tenantId)).filter((f) => !f.closed).map((f) => f.name);
  return [...new Set([...fichier, ...[...rows, ...rec].map((r) => r.s)].filter((s) => s && s !== "À préciser"))].sort((a, b) => a.localeCompare(b, "fr"));
}

/** Quantités en commande non encore reçues, par article. */
export async function onOrder(tenantId: string) {
  const orders = await db.query.purchaseOrders.findMany({ where: eq(schema.purchaseOrders.tenantId, tenantId) });
  const m = new Map<string, number>();
  for (const o of orders) {
    if (!["envoyee", "partielle", "brouillon"].includes(o.status)) continue;
    for (const l of o.lines) m.set(l.productId, (m.get(l.productId) ?? 0) + Math.max(0, l.qty - l.received));
  }
  return m;
}

// ---------- Tarifs d'achat par fournisseur (products.profile.tarifsAchat) ----------
export type TarifAchat = { ref?: string; paCents: number | null };
export function tarifsDe(profile: Record<string, unknown>): Record<string, TarifAchat> {
  // Stocké en texte JSON dans la fiche (profile.tarifsAchat).
  try {
    const t = typeof profile.tarifsAchat === "string" ? JSON.parse(profile.tarifsAchat) : null;
    return t && typeof t === "object" ? (t as Record<string, TarifAchat>) : {};
  } catch {
    return {};
  }
}
/** Prix d'achat d'un article chez un fournisseur : tarif propre, sinon prix d'achat de la fiche. */
export function prixAchatChez(p: { costCents?: number | null; cost?: number | null; profile: Record<string, unknown> }, fournisseur: string) {
  const t = tarifsDe(p.profile)[fournisseur];
  if (t && t.paCents != null) return t.paCents;
  return p.costCents ?? p.cost ?? null;
}
export const fournisseurDe = (profile: Record<string, unknown>) => (typeof profile.fournisseur === "string" && profile.fournisseur.trim()) || "";

/** Propositions de réassort regroupées par fournisseur principal de l'article. */
export async function propositionsParFournisseur(tenant: { id: string; settings: Parameters<typeof socNum>[0] }) {
  const seuil = socNum(tenant.settings, "stock", "seuilAlerte");
  const [rows, ordered] = await Promise.all([stockList(tenant.id), onOrder(tenant.id)]);
  const groupes = new Map<string, { productId: string; name: string; sku: string | null; stock: number; ordered: number; qty: number; costCents: number | null }[]>();
  for (const r of rows) {
    const own = typeof r.profile.seuilAlerte === "number" ? r.profile.seuilAlerte : null;
    const s = own ?? seuil;
    const maxi = typeof r.profile.seuilMaxi === "number" ? r.profile.seuilMaxi : socNum(tenant.settings, "stock", "seuilMaxi");
    const target = maxi > 0 ? Math.min(Math.max(1, s * 2), maxi) : Math.max(1, s * 2);
    const enCde = ordered.get(r.id) ?? 0;
    if (!r.active || !enVente(r.profile) || flag(r.profile, "exclureReassort") || (r.stock ?? 0) + enCde > s) continue;
    const f = fournisseurDe(r.profile) || "À préciser";
    const qty = Math.max(1, Math.ceil(target - (r.stock ?? 0) - enCde));
    const l = { productId: r.id, name: r.name, sku: r.sku, stock: r.stock ?? 0, ordered: enCde, qty, costCents: prixAchatChez(r, f) };
    groupes.set(f, [...(groupes.get(f) ?? []), l]);
  }
  return [...groupes.entries()].sort((a, b) => (a[0] === "À préciser" ? 1 : b[0] === "À préciser" ? -1 : a[0].localeCompare(b[0], "fr"))).map(([fournisseur, lignes]) => ({ fournisseur, lignes }));
}

/** Pièces d'achat (commandes et réceptions) réunies pour la consultation. */
export type Piece = { id: string; type: "commande" | "reception" | "annonce" | "facture" | "retour" | "avoir_stock" | "avoir"; ref: string; date: Date; supplier: string; etab: string; status: string; nb: number; qty: number; montant: number; orderRef?: string; orderId?: string | null; note?: string | null; modifiable?: boolean };
/** Toutes les pièces d'achat (GYL 10 déc. : la consultation montre aussi annonces, factures et avoirs fournisseurs). */
export async function piecesAchat(tenantId: string): Promise<Piece[]> {
  const [orders, recs, ans, ffs] = await Promise.all([
    db.query.purchaseOrders.findMany({ where: eq(schema.purchaseOrders.tenantId, tenantId) }),
    db.query.receptions.findMany({ where: eq(schema.receptions.tenantId, tenantId) }),
    db.query.annonces.findMany({ where: eq(schema.annonces.tenantId, tenantId) }),
    db.query.facturesFournisseurs.findMany({ where: eq(schema.facturesFournisseurs.tenantId, tenantId) }),
  ]);
  const num = new Map(orders.map((o) => [o.id, o.number]));
  const ls = <T,>(x: T[] | null | undefined) => (Array.isArray(x) ? x : []);
  const tot = (l: { qty: number; unitCostCents?: number | null }[]) => ls(l).reduce((s, x) => s + Math.round((Number(x?.qty) || 0) * (x?.unitCostCents ?? 0)), 0);
  const qte = (l: { qty: number }[]) => ls(l).reduce((s, x) => s + (Number(x?.qty) || 0), 0);
  return [
    ...orders.map((o): Piece => ({ id: o.id, type: "commande", ref: ref("C", o.number), date: o.createdAt, supplier: o.supplier, etab: o.infos?.etablissement ?? "", status: o.status, nb: ls(o.lines).length, qty: qte(o.lines), montant: tot(o.lines), note: o.note, modifiable: o.status === "brouillon" || o.status === "envoyee" })),
    ...recs.map((r): Piece => ({ id: r.id, type: "reception", ref: ref("R", r.number), date: r.createdAt, supplier: r.supplier, etab: r.infos?.etablissement ?? "", status: "recue", nb: ls(r.lines).length, qty: qte(r.lines), montant: tot(r.lines), orderId: r.orderId, orderRef: r.orderId && num.get(r.orderId) ? ref("C", num.get(r.orderId)!) : undefined, note: r.deliveryNote })),
    ...ans.map((a): Piece => ({ id: a.id, type: "annonce", ref: ref("AL", a.number), date: a.createdAt, supplier: a.supplier, etab: a.infos?.etablissement ?? "", status: a.status, nb: ls(a.lines).length, qty: qte(a.lines), montant: tot(a.lines), orderId: a.orderId, orderRef: a.orderId && num.get(a.orderId) ? ref("C", num.get(a.orderId)!) : undefined, modifiable: a.status === "annoncee" && ls(a.lines).every((l) => !(l as { recu?: number }).recu) })),
    ...ffs.map((f): Piece => {
      const sg = signeFf(f.type);
      return { id: f.id, type: estTypeFf(f.type) ? f.type : "facture", ref: refPieceFf(f.type, f.number), date: f.createdAt, supplier: f.supplier, etab: f.infos?.etablissement ?? "", status: f.status, nb: ls(f.lines).length, qty: sg * qte(f.lines), montant: sg * tot(f.lines), note: f.supplierRef,
        // Modifiable (GYL 11 déc.) : facture ou avoir financier saisi à la ligne, pas encore payé ; un avoir sur stock a déjà sorti la marchandise.
        modifiable: f.status === "a_payer" && f.type !== "avoir_stock" && f.type !== "retour" && ls(f.lines).every((l) => !l.receptionId) };
    }),
  ].sort((a, b) => b.date.getTime() - a.date.getTime());
}

/** Code-barres et autres codes d'un article (saisie à la ligne par code). */
export function codesArticle(profile: Record<string, unknown>, attributes?: Record<string, unknown>) {
  const cb = typeof profile.codeBarre === "string" && profile.codeBarre.trim() ? profile.codeBarre : attributes?.code_barre;
  const ean = typeof cb === "string" && cb.trim() ? cb.trim() : null;
  const autres = typeof profile.autresCodes === "string" ? profile.autresCodes.split(/[\s,;]+/).filter(Boolean) : [];
  // Codes-barres fournisseurs du référencement : ils retrouvent aussi l'article au scan.
  let fournisseurs: string[] = [];
  try {
    const cf = JSON.parse(typeof profile.codesFournisseurs === "string" ? profile.codesFournisseurs : "{}") as Record<string, { codes?: string[] }>;
    fournisseurs = Object.values(cf).flatMap((x) => (Array.isArray(x?.codes) ? x.codes.map(String) : []));
  } catch { /* référencement illisible : ignoré */ }
  return { ean, codes: [...new Set([...autres, ...fournisseurs])] };
}
