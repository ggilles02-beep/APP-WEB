import { FUSEAU } from "@/lib/fuseau";
import "server-only";
import { codesArticle } from "./achats";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { InfosPiece, NegoceLine, Pied } from "@/db/schema";
import { addMovement } from "@/lib/stock";
import { finGarantie, garantieMoisDe } from "@/lib/garanties";
import { withModuleDefaults } from "@/lib/metiers";
import { STOCK, TYPES, refDoc, statutInitial, totaux, type TypeDoc } from "@/lib/negoce";

export type Doc = typeof schema.salesDocs.$inferSelect;

/** Articles vendables en négoce (les génériques se vendent par article dimensionné). */
export async function produitsNegoce(tenantId: string) {
  const rows = await db.query.products.findMany({
    where: and(eq(schema.products.tenantId, tenantId), eq(schema.products.active, true)),
    columns: { id: true, name: true, sku: true, priceCents: true, vatRate: true, stock: true, parentId: true, categoryId: true, profile: true, attributes: true },
    orderBy: asc(schema.products.name),
  });
  const parents = new Set(rows.map((r) => r.parentId).filter(Boolean));
  const par = new Map(rows.map((r) => [r.id, r]));
  const di = await (await import("./dimfiltre")).dimInfos(tenantId);
  return rows.filter((r) => !parents.has(r.id)).map((r) => ({ dim: di.get(r.id), gen: r.parentId ? { id: r.parentId, sku: par.get(r.parentId)?.sku ?? "", name: par.get(r.parentId)?.name ?? "" } : undefined, id: r.id, name: r.name, sku: r.sku, ...codesArticle(r.profile, r.attributes), vatRate: r.vatRate, stock: r.stock, prixHtCents: Math.round(r.priceCents / (1 + r.vatRate / 10000)), cl: { p: r.parentId, c: r.categoryId, f: typeof r.profile.famille === "string" ? r.profile.famille : null } }));
}

export async function clientsNegoce(tenantId: string) {
  const rows = await db.query.customers.findMany({ where: and(eq(schema.customers.tenantId, tenantId), eq(schema.customers.type, "client")), columns: { id: true, name: true, code: true, closed: true, anonymizedAt: true }, orderBy: asc(schema.customers.name) });
  return rows.filter((c) => !c.closed && !c.anonymizedAt);
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
async function prochainNumero(tenantId: string, type: TypeDoc, tx: Tx | typeof db = db) {
  const [r] = await tx.select({ n: sql<number>`coalesce(max(${schema.salesDocs.number}), 0)::int` }).from(schema.salesDocs).where(and(eq(schema.salesDocs.tenantId, tenantId), eq(schema.salesDocs.type, type)));
  return (r?.n ?? 0) + 1;
}

export const aujourdhui = () => new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU });
export const plusJours = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

/** Crée une pièce. Avec stock = true, une livraison ou une facture fait sortir le stock, un retour le fait entrer. */
export async function creerDoc(p: {
  tenantId: string; user: { id: string; name: string }; type: TypeDoc; customerId: string | null; customerName: string; customerRef?: string | null;
  date?: string; dueDate?: string | null; lines: NegoceLine[]; sourceIds?: string[]; note?: string | null; stock: boolean; pied?: Pied; infos?: InfosPiece;
}) {
  // Tout ou rien (A6 de l'audit) : numéro, pièce et mouvement de stock dans une seule transaction.
  return db.transaction(async (tx) => {
    const number = await prochainNumero(p.tenantId, p.type, tx);
    const t = totaux(p.lines, p.pied);
    let date = p.date || aujourdhui();
    if (p.type === "facture" || p.type === "avoir" || p.type === "acompte") {
      // Numérotation continue ET chronologique : jamais de date antérieure à la dernière pièce de la même nature.
      const [der] = await tx.select({ d: sql<string | null>`max(${schema.salesDocs.date})` }).from(schema.salesDocs).where(and(eq(schema.salesDocs.tenantId, p.tenantId), eq(schema.salesDocs.type, p.type)));
      if (der?.d && date < der.d) date = der.d;
    }
    // Garantie figée à la création d'un bon de livraison ou d'une facture : durée de l'article ce jour-là, début = date de la pièce.
    let lignes = p.lines;
    if (p.type === "livraison" || p.type === "facture") {
      const ids = [...new Set(p.lines.map((l) => l.productId).filter(Boolean))];
      const [ten] = await tx.select({ settings: schema.tenants.settings, metier: schema.tenants.metier }).from(schema.tenants).where(eq(schema.tenants.id, p.tenantId));
      const prods = ids.length ? await tx.select({ id: schema.products.id, profile: schema.products.profile }).from(schema.products).where(and(eq(schema.products.tenantId, p.tenantId), inArray(schema.products.id, ids))) : [];
      const profils = new Map(prods.map((x) => [x.id, (x.profile ?? {}) as Record<string, unknown>]));
      const reglages = ten ? withModuleDefaults(ten.settings, ten.metier) : null;
      if (reglages) lignes = p.lines.map((l) => {
        if (l.garantieDebut) return l;
        const mois = garantieMoisDe(profils.get(l.productId), reglages);
        return mois ? { ...l, garantieMois: mois, garantieDebut: date, garantieFin: finGarantie(date, mois) } : l;
      });
    }
    const [d] = await tx.insert(schema.salesDocs).values({
      tenantId: p.tenantId, type: p.type, number, status: statutInitial[p.type], customerId: p.customerId, customerName: p.customerName, customerRef: p.customerRef ?? null,
      date, dueDate: p.type === "facture" || p.type === "acompte" ? p.dueDate || plusJours(date, 30) : p.dueDate ?? null, lines: lignes.map((l) => ({ ...l, done: 0 })),
      totalHtCents: t.ht, totalTvaCents: t.tva, totalTtcCents: t.ttc, sourceIds: p.sourceIds ?? [], note: p.note ?? null, createdBy: p.user.name, pied: p.pied ?? {}, infos: { origine: "negoce", ...(p.infos ?? {}) },
    }).returning();
    const sens = STOCK[p.type];
    if (p.stock && sens) await mouvementStock(p.tenantId, p.user.id, p.lines, sens, `${TYPES[p.type].court} ${refDoc(p.type, number)} — ${p.customerName}`, p.infos?.etablissement, tx);
    return d;
  });
}

export async function mouvementStock(tenantId: string, userId: string, lines: NegoceLine[], sens: "sortie" | "entree", note: string, etab?: string | null, tx?: Tx) {
  const ids = [...new Set(lines.map((l) => l.productId).filter(Boolean))];
  if (!ids.length) return;
  const suivis = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, ids)), columns: { id: true, stock: true } });
  const ok = new Set(suivis.filter((x) => x.stock !== null).map((x) => x.id));
  for (const l of lines) if (ok.has(l.productId) && l.qty > 0) await addMovement({ tenantId, userId, productId: l.productId, type: sens, quantity: l.qty, note, etabDepot: etab }, tx);
}

/** Lignes envoyées par le formulaire, relues en base (nom, code, TVA de l'article). */
export async function lireLignes(f: FormData, tenantId: string): Promise<NegoceLine[]> {
  const num = (v: unknown) => { const x = Number(String(v ?? "").replace(",", ".").replace(/\s/g, "")); return Number.isFinite(x) ? x : 0; };
  const ids = f.getAll("line_product").map(String);
  const qtys = f.getAll("line_qty"), prix = f.getAll("line_price"), rem = f.getAll("line_remise");
  const valid = ids.map((id, i) => ({ id, qty: Math.round(num(qtys[i]) * 1000) / 1000, price: Math.round(num(prix[i]) * 100), remise: Math.min(100, Math.max(0, num(rem[i]))) })).filter((l) => l.id && l.qty > 0);
  if (!valid.length) return [];
  const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, valid.map((l) => l.id))) });
  const by = new Map(prods.map((p) => [p.id, p]));
  return valid.filter((l) => by.has(l.id)).map((l) => {
    const p = by.get(l.id)!;
    return { productId: p.id, name: p.name, sku: p.sku, qty: l.qty, priceCents: l.price, vatRate: p.vatRate, remisePct: l.remise };
  });
}
