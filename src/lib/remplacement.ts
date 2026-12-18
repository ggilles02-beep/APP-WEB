import "server-only";
import { createHash } from "node:crypto";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { cancelSaleTx } from "./sales";
import { corpsEmpreinte, VERSION_EMPREINTE } from "./empreinte";
import { prochainNumeroCaisse, enregistrerEmpreinteCaisse } from "./numerotation-caisse";
import { ajusterDepot, principalDe } from "./transferts";
import { flag } from "./articles";
import { logEvent } from "./events";
import type { TenantSettings } from "./metiers";

/**
 * « Modifier une vente » = annulation puis nouveau ticket (décision GYL, 18 déc. 2026). Le ticket d'origine n'est jamais modifié :
 * un ticket d'annulation l'annule, puis un nouveau ticket reprend ses lignes avec le client et/ou les moyens de règlement corrigés.
 * Les deux entrent dans la journée OUVERTE de la caisse, chaînés comme les autres, dans une seule transaction.
 */
export async function remplacerTicket(p: {
  tenantId: string; userId: string; userName: string; saleId: string; settings: TenantSettings; motif: string;
  customerId?: string | null; // undefined = client inchangé, null = client retiré
  reglements?: { id: string; method: string }[];
}) {
  const res = await db.transaction(async (tx) => {
    const original = await tx.query.sales.findFirst({ where: and(eq(schema.sales.id, p.saleId), eq(schema.sales.tenantId, p.tenantId)) });
    if (!original) throw new Error("Ticket introuvable");
    if (original.cancelsSaleId) throw new Error("Un ticket d'annulation ne peut pas être remplacé.");
    if (String(original.extra.bons ?? "")) throw new Error("Ce ticket est réglé en partie par bon d'avoir : annule-le, puis refais la vente en caisse.");
    if (original.extra.reservationId) throw new Error("Ce ticket solde une réservation : annule-le, puis refais la vente en caisse.");
    const serie = await tx.select({ id: schema.numerosSerie.id }).from(schema.numerosSerie).where(and(eq(schema.numerosSerie.tenantId, p.tenantId), eq(schema.numerosSerie.saleId, p.saleId))).limit(1);
    if (serie.length) throw new Error("Ce ticket contient des numéros de série : annule-le, puis refais la vente en caisse.");
    const customerId = p.customerId === undefined ? original.customerId : p.customerId;
    if (customerId) {
      const c = await tx.query.customers.findFirst({ where: and(eq(schema.customers.id, customerId), eq(schema.customers.tenantId, p.tenantId)), columns: { id: true } });
      if (!c) throw new Error("Client introuvable");
    }
    const lignes = await tx.query.saleLines.findMany({ where: eq(schema.saleLines.saleId, original.id) });
    const pays = await tx.query.payments.findMany({ where: eq(schema.payments.saleId, original.id) });
    const nouveaux = pays.map((x) => {
      const ch = p.reglements?.find((r) => r.id === x.id);
      if (ch && ch.method !== x.method && !p.settings.paymentMethods.includes(ch.method)) throw new Error("Moyen de paiement non autorisé");
      return { method: ch?.method ?? x.method, amountCents: x.amountCents };
    });
    if (customerId === original.customerId && nouveaux.every((x, i) => x.method === pays[i].method)) throw new Error("Rien à corriger : ni le client ni les règlements ne changent.");

    const annulation = await cancelSaleTx(tx, p.tenantId, p.userId, original.id, `Remplacé : ${p.motif || "correction"}`, p.settings);

    // Fidélité : points du ticket pour le nouveau client (ceux de l'ancien ont été retirés par l'annulation).
    let points = 0;
    const fid = p.settings.loyalty;
    if (customerId && fid?.enabled) {
      const ids = lignes.map((l) => l.productId).filter((x): x is string => !!x);
      const prods = ids.length ? await tx.query.products.findMany({ where: and(eq(schema.products.tenantId, p.tenantId), inArray(schema.products.id, ids)), columns: { id: true, profile: true } }) : [];
      const ok = new Set(prods.filter((x) => ids.includes(x.id) && flag(x.profile, "fidelite")).map((x) => x.id));
      const base = lignes.filter((l) => l.productId && ok.has(l.productId)).reduce((s, l) => s + l.totalCents, 0);
      points = Math.max(0, Math.floor((base / 100) * fid.pointsPerEuro));
      if (points > 0) await tx.update(schema.customers).set({ loyaltyPoints: sql`${schema.customers.loyaltyPoints} + ${points}` }).where(eq(schema.customers.id, customerId));
    }

    const [counter] = await tx.update(schema.tenants).set({ lastSaleNumber: sql`${schema.tenants.lastSaleNumber} + 1` }).where(eq(schema.tenants.id, p.tenantId)).returning({ number: schema.tenants.lastSaleNumber });
    const codeCaisse = annulation.caisse;
    const sc = await prochainNumeroCaisse(tx, p.tenantId, codeCaisse);
    const createdAt = new Date();
    const hash = createHash("sha256").update(corpsEmpreinte(
      { prev: sc.prev, tenantId: p.tenantId, caisse: codeCaisse, number: sc.n, total: original.totalCents, vat: original.vatCents, at: createdAt.toISOString(), lines: lignes.map((l) => [l.productId, l.quantity, l.totalCents]) },
      { customer: customerId, arrondi: Number(original.extra.arrondi) || 0, payments: nouveaux.map((x) => [x.method, x.amountCents]) },
    )).digest("hex");
    const extra: Record<string, string> = { ...Object.fromEntries(Object.entries(original.extra).filter(([k]) => k !== "points")), remplace: `Ticket N° ${original.number}`, ...(points > 0 ? { points: String(points) } : {}) };
    const [sale] = await tx.insert(schema.sales).values({
      tenantId: p.tenantId, number: counter.number, caisse: codeCaisse, caisseNumber: sc.n, prevHash: sc.prev, hashVersion: VERSION_EMPREINTE,
      userId: original.userId, customerId, totalCents: original.totalCents, discountCents: original.discountCents, vatCents: original.vatCents,
      extra, hash, dayId: annulation.dayId, createdAt,
    }).returning();
    await enregistrerEmpreinteCaisse(tx, p.tenantId, codeCaisse, hash);
    if (lignes.length) await tx.insert(schema.saleLines).values(lignes.map(({ id: _id, saleId: _s, ...l }) => ({ ...l, saleId: sale.id })));
    await tx.insert(schema.payments).values(nouveaux.map((x) => ({ saleId: sale.id, method: x.method, amountCents: x.amountCents })));
    // Le stock remis par l'annulation ressort avec le nouveau ticket.
    for (const l of lignes) {
      if (!l.productId) continue;
      const [after] = await tx.update(schema.products).set({ stock: sql`${schema.products.stock} - ${l.quantity}` }).where(and(eq(schema.products.id, l.productId), isNotNull(schema.products.stock))).returning({ stock: schema.products.stock });
      if (after && original.extra.depot) await ajusterDepot(tx, p.tenantId, principalDe(p.settings), l.productId, original.extra.depot, -l.quantity);
      if (after) await tx.insert(schema.stockMovements).values({ tenantId: p.tenantId, productId: l.productId, type: "vente", quantity: -l.quantity, stockAfter: after.stock, saleId: sale.id, userId: p.userId, note: `Ticket N° ${sale.number} (remplace le ticket N° ${original.number})` });
    }
    return { original, annulation, sale };
  });
  await logEvent({ tenantId: p.tenantId, userId: p.userId, userName: p.userName, type: "annulation", message: `Ticket N° ${res.original.number} remplacé : annulé par le ticket N° ${res.annulation.number}, nouveau ticket N° ${res.sale.number}${p.motif ? ` (${p.motif})` : ""}` });
  return res;
}
