import { createHash } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { vatPart } from "./money";
import type { TenantSettings } from "./metiers";

export const saleInput = z.object({
  lines: z
    .array(
      z.object({
        productId: z.uuid(),
        quantity: z.number().positive().max(100000),
        discountCents: z.number().int().min(0).default(0),
        note: z.string().max(200).optional(),
      }),
    )
    .min(1, "Le panier est vide"),
  discountCents: z.number().int().min(0).default(0),
  payments: z.array(z.object({ method: z.string(), amountCents: z.number().int().positive() })).min(1),
  customerId: z.uuid().nullable().optional(),
  extra: z.record(z.string(), z.string()).default({}),
});
export type SaleInput = z.input<typeof saleInput>;

/**
 * Enregistre une vente. Les prix sont relus en base (jamais pris du navigateur),
 * le ticket reçoit un numéro séquentiel et une empreinte chaînée à la vente précédente
 * pour rendre toute modification détectable (principe d'inaltérabilité).
 */
export async function recordSale(tenantId: string, userId: string, settings: TenantSettings, raw: unknown) {
  const input = saleInput.parse(raw);

  return db.transaction(async (tx) => {
    const ids = [...new Set(input.lines.map((l) => l.productId))];
    const prods = await tx
      .select()
      .from(schema.products)
      .where(and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, ids)));
    const byId = new Map(prods.map((p) => [p.id, p]));

    // 1. Lignes brutes (avec remise ligne)
    const lines = input.lines.map((l) => {
      const p = byId.get(l.productId);
      if (!p) throw new Error("Article introuvable");
      const qty = p.type === "poids" ? Math.round(l.quantity * 1000) / 1000 : Math.round(l.quantity);
      if (qty <= 0) throw new Error("Quantité invalide");
      const gross = Math.round(p.priceCents * qty);
      const discount = Math.min(l.discountCents, gross);
      return { p, qty, gross, discount, total: gross - discount, note: l.note?.trim() || null };
    });

    // 2. Remise globale répartie au prorata (pour un calcul de TVA juste)
    const subtotal = lines.reduce((s, l) => s + l.total, 0);
    const globalDiscount = Math.min(input.discountCents, subtotal);
    let remaining = globalDiscount;
    lines.forEach((l, i) => {
      const share = i === lines.length - 1 ? remaining : Math.round((globalDiscount * l.total) / (subtotal || 1));
      const applied = Math.min(share, l.total, remaining);
      l.discount += applied;
      l.total -= applied;
      remaining -= applied;
    });

    const total = lines.reduce((s, l) => s + l.total, 0);
    const vat = lines.reduce((s, l) => s + vatPart(l.total, l.p.vatRate), 0);

    // 3. Paiements : seul l'espèces peut dépasser (rendu de monnaie)
    for (const pay of input.payments) {
      if (!settings.paymentMethods.includes(pay.method)) throw new Error("Moyen de paiement non autorisé");
    }
    const paid = input.payments.reduce((s, p) => s + p.amountCents, 0);
    if (paid < total) throw new Error("Le montant payé est insuffisant");
    let change = paid - total;
    const nonCash = input.payments.filter((p) => p.method !== "especes").reduce((s, p) => s + p.amountCents, 0);
    if (nonCash > total) throw new Error("Seul un paiement en espèces peut dépasser le total");
    const payments = input.payments.map((p) => {
      if (p.method === "especes" && change > 0) {
        const keep = Math.max(0, p.amountCents - change);
        change -= p.amountCents - keep;
        return { ...p, amountCents: keep };
      }
      return p;
    }).filter((p) => p.amountCents > 0);

    let customerId = input.customerId ?? null;
    if (customerId) {
      const c = await tx.query.customers.findFirst({
        where: and(eq(schema.customers.id, customerId), eq(schema.customers.tenantId, tenantId)),
      });
      if (!c) customerId = null;
    }

    // 4. Numéro séquentiel + empreinte chaînée (verrouille la ligne du commerce)
    const [counter] = await tx
      .update(schema.tenants)
      .set({ lastSaleNumber: sql`${schema.tenants.lastSaleNumber} + 1` })
      .where(eq(schema.tenants.id, tenantId))
      .returning({ number: schema.tenants.lastSaleNumber, prevHash: schema.tenants.lastSaleHash });
    const createdAt = new Date();
    const hash = createHash("sha256")
      .update(
        JSON.stringify({
          prev: counter.prevHash,
          tenantId,
          number: counter.number,
          total,
          vat,
          at: createdAt.toISOString(),
          lines: lines.map((l) => [l.p.id, l.qty, l.total]),
        }),
      )
      .digest("hex");

    const [sale] = await tx
      .insert(schema.sales)
      .values({
        tenantId,
        number: counter.number,
        userId,
        customerId,
        totalCents: total,
        discountCents: lines.reduce((s, l) => s + l.discount, 0),
        vatCents: vat,
        extra: input.extra,
        hash,
        createdAt,
      })
      .returning();
    await tx.update(schema.tenants).set({ lastSaleHash: hash }).where(eq(schema.tenants.id, tenantId));

    await tx.insert(schema.saleLines).values(
      lines.map((l) => ({
        saleId: sale.id,
        productId: l.p.id,
        label: l.p.name,
        quantity: l.qty,
        unitPriceCents: l.p.priceCents,
        vatRate: l.p.vatRate,
        discountCents: l.discount,
        totalCents: l.total,
        note: l.note,
      })),
    );
    await tx.insert(schema.payments).values(payments.map((p) => ({ ...p, saleId: sale.id })));

    if (settings.modules.stock) {
      for (const l of lines) {
        if (l.p.stock !== null) {
          await tx
            .update(schema.products)
            .set({ stock: sql`${schema.products.stock} - ${l.qty}` })
            .where(eq(schema.products.id, l.p.id));
        }
      }
    }
    return { id: sale.id, number: sale.number, total, change: paid - total };
  });
}

/** Totaux des ventes non clôturées (pour le Z de caisse). */
export async function openTotals(tenantId: string) {
  const open = await db
    .select({ id: schema.sales.id, total: schema.sales.totalCents })
    .from(schema.sales)
    .where(and(eq(schema.sales.tenantId, tenantId), isNull(schema.sales.closureId)));
  const ids = open.map((s) => s.id);
  const byPayment: Record<string, number> = {};
  const byVat: Record<string, { ht: number; tva: number; ttc: number }> = {};
  if (ids.length) {
    const pays = await db
      .select({ method: schema.payments.method, sum: sql<number>`sum(${schema.payments.amountCents})::int` })
      .from(schema.payments)
      .where(inArray(schema.payments.saleId, ids))
      .groupBy(schema.payments.method);
    for (const p of pays) byPayment[p.method] = p.sum;
    const lines = await db
      .select({ rate: schema.saleLines.vatRate, total: schema.saleLines.totalCents })
      .from(schema.saleLines)
      .where(inArray(schema.saleLines.saleId, ids));
    for (const l of lines) {
      const k = String(l.rate);
      byVat[k] ??= { ht: 0, tva: 0, ttc: 0 };
      const tva = vatPart(l.total, l.rate);
      byVat[k].ttc += l.total;
      byVat[k].tva += tva;
      byVat[k].ht += l.total - tva;
    }
  }
  return {
    ids,
    salesCount: ids.length,
    totalCents: open.reduce((s, o) => s + o.total, 0),
    byPayment,
    byVat,
  };
}
