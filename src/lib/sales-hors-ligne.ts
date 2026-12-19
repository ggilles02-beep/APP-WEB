import { corpsEmpreinte, type BaseEmpreinte, type ChampsV2 } from "./empreinte";
import { garantieLigne } from "./sales";
import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { caissesFor, type TenantSettings } from "./metiers";
import { depotCaisse, etablissementDeCaisse } from "./depots-caisse";
import { ajusterDepot, principalDe } from "./transferts";
import { enregistrerEmpreinteCaisse } from "./numerotation-caisse";

// Vente faite sur une caisse coupée du serveur (GYL 14 déc. : « le ticket de la caisse fait foi »).
// Le ticket est enregistré tel que remis au client : prix, remises, totaux et empreinte viennent de la caisse.
// Le serveur vérifie la séquence (numéro suivant, empreinte précédente), recalcule l'empreinte et les totaux,
// et signale un écart de prix sans jamais modifier le ticket.
export const venteHorsLigne = z.object({
  clientId: z.string().min(8).max(64), // identifiant unique du ticket côté caisse (rejeu sans doublon)
  caisseCode: z.string().min(1).max(10),
  number: z.number().int().positive(),
  prev: z.string().max(100),
  hash: z.string().length(64),
  version: z.number().int().min(1).max(2).default(1), // formule d'empreinte (lib/empreinte.ts) ; absent = tickets en file d'avant la version 2
  createdAt: z.string().max(40),
  lines: z.array(z.object({
    productId: z.uuid(),
    label: z.string().max(200),
    quantity: z.number().positive().max(100000),
    unitPriceCents: z.number().int(),
    vatRate: z.number().int().min(0).max(10000),
    discountCents: z.number().int().min(0).default(0),
    totalCents: z.number().int(),
    note: z.string().max(200).optional(),
    options: z.string().max(300).optional(),
  })).min(1),
  payments: z.array(z.object({ method: z.string(), amountCents: z.number().int().positive() })).min(1),
  totalCents: z.number().int(),
  vatCents: z.number().int(),
  customerId: z.uuid().nullable().optional(),
  extra: z.record(z.string(), z.string()).default({}),
});
export type VenteHorsLigne = z.infer<typeof venteHorsLigne>;

/** Empreinte d'un ticket : même formule que la vente en ligne (voir lib/sales.ts). */
export function empreinteTicket(p: BaseEmpreinte, v2?: ChampsV2) {
  return createHash("sha256").update(corpsEmpreinte(p, v2)).digest("hex");
}

export async function enregistrerVenteHorsLigne(tenantId: string, userId: string, settings: TenantSettings, raw: unknown): Promise<{ ok: true; id: string; number: number; deja: boolean; ecarts: number } | { ok: false; error: string; code: "sequence" | "invalide" | "journee" }> {
  const v = venteHorsLigne.safeParse(raw);
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? "Ticket invalide", code: "invalide" };
  const t = v.data;
  const caisse = caissesFor(settings).find((c) => c.code === t.caisseCode);
  if (!caisse) return { ok: false, error: "Caisse inconnue", code: "invalide" };
  if (t.lines.reduce((s, l) => s + l.totalCents, 0) !== t.totalCents) return { ok: false, error: "Total du ticket incohérent", code: "invalide" };
  // Arrondi des espèces décidé sur le poste (ticket fait foi) : borné à 50 centimes.
  const arrondi = Math.max(-50, Math.min(50, Math.round(Number(t.extra.arrondi) || 0)));
  if (t.payments.reduce((s, p) => s + p.amountCents, 0) < t.totalCents + arrondi) return { ok: false, error: "Montant payé insuffisant", code: "invalide" };
  const hash = empreinteTicket({ prev: t.prev, tenantId, caisse: t.caisseCode, number: t.number, total: t.totalCents, vat: t.vatCents, at: new Date(t.createdAt).toISOString(), lines: t.lines.map((l) => [l.productId, l.quantity, l.totalCents]) },
    t.version >= 2 ? { customer: t.customerId ?? null, arrondi: Number(t.extra.arrondi) || 0, payments: t.payments.map((p) => [p.method, p.amountCents] as [string, number]) } : undefined);
  if (hash !== t.hash) return { ok: false, error: "Empreinte du ticket incorrecte", code: "invalide" };

  return db.transaction(async (tx) => {
    // Déjà reçu (rejeu après une coupure) : on répond comme la première fois.
    const deja = await tx.query.sales.findFirst({ where: and(eq(schema.sales.tenantId, tenantId), eq(schema.sales.caisse, t.caisseCode), eq(schema.sales.caisseNumber, t.number)) });
    if (deja) return deja.extra.clientId === t.clientId ? { ok: true as const, id: deja.id, number: deja.number, deja: true, ecarts: 0 } : { ok: false as const, error: "Numéro de ticket déjà utilisé par un autre ticket", code: "sequence" as const };

    // Séquence : le ticket doit suivre exactement le dernier de cette caisse (compteur verrouillé).
    await tx.execute(sql`INSERT INTO caisse_compteurs (tenant_id, caisse, last_number, last_hash) VALUES (${tenantId}, ${t.caisseCode}, 0, (SELECT last_sale_hash FROM tenants WHERE id = ${tenantId})) ON CONFLICT (tenant_id, caisse) DO NOTHING`);
    const r = await tx.execute(sql`SELECT last_number, last_hash FROM caisse_compteurs WHERE tenant_id = ${tenantId} AND caisse = ${t.caisseCode} FOR UPDATE`);
    const c = (r.rows ?? r)[0] as { last_number: number; last_hash: string };
    if (t.number !== c.last_number + 1) return { ok: false as const, error: `Ticket hors séquence : attendu ${c.last_number + 1}, reçu ${t.number}`, code: "sequence" as const };
    if (t.prev !== c.last_hash) return { ok: false as const, error: "Chaîne d'empreintes rompue : l'empreinte précédente ne correspond pas", code: "sequence" as const };

    const day = await tx.query.days.findFirst({ where: and(eq(schema.days.tenantId, tenantId), eq(schema.days.caisseCode, t.caisseCode), eq(schema.days.status, "open")) });
    if (!day) return { ok: false as const, error: "Aucune journée ouverte sur cette caisse : ouvre-la pour recevoir les tickets", code: "journee" as const };

    // Écart de prix avec le fichier actuel : signalé, jamais corrigé.
    const prods = await tx.select({ id: schema.products.id, price: schema.products.priceCents, stock: schema.products.stock, profile: schema.products.profile }).from(schema.products).where(and(eq(schema.products.tenantId, tenantId), sql`${schema.products.id} IN (${sql.join(t.lines.map((l) => sql`${l.productId}`), sql`, `)})`));
    const parId = new Map(prods.map((p) => [p.id, p]));
    if (parId.size !== new Set(t.lines.map((l) => l.productId)).size) return { ok: false as const, error: "Article inconnu dans ce ticket", code: "invalide" as const };
    const ecarts = t.lines.filter((l) => parId.get(l.productId)!.price !== l.unitPriceCents).length;

    const [numero] = await tx.update(schema.tenants).set({ lastSaleNumber: sql`${schema.tenants.lastSaleNumber} + 1` }).where(eq(schema.tenants.id, tenantId)).returning({ number: schema.tenants.lastSaleNumber });
    const [sale] = await tx.insert(schema.sales).values({
      tenantId, number: numero.number, caisse: t.caisseCode, caisseNumber: t.number, prevHash: t.prev, hashVersion: t.version, userId,
      customerId: t.customerId ?? null, totalCents: t.totalCents, discountCents: t.lines.reduce((s, l) => s + l.discountCents, 0), vatCents: t.vatCents,
      extra: { ...t.extra, clientId: t.clientId, horsLigne: "true", ...(ecarts ? { ecartPrix: String(ecarts) } : {}), depot: depotCaisse(settings, caisse), etablissement: etablissementDeCaisse(settings, caisse) },
      hash, dayId: day.id, createdAt: new Date(t.createdAt),
    }).returning();
    await enregistrerEmpreinteCaisse(tx, tenantId, t.caisseCode, hash);
    await tx.insert(schema.saleLines).values(t.lines.map((l) => ({ saleId: sale.id, productId: l.productId, label: l.label, quantity: l.quantity, unitPriceCents: l.unitPriceCents, vatRate: l.vatRate, discountCents: l.discountCents, totalCents: l.totalCents, note: l.note ?? null, options: l.options ?? null, promos: null, ...garantieLigne(parId.get(l.productId)?.profile ?? {}, settings, sale.createdAt) })));
    await tx.insert(schema.payments).values(t.payments.map((p) => ({ method: p.method, amountCents: p.amountCents, saleId: sale.id })));
    await tx.execute(sql`UPDATE caisse_compteurs SET last_number = ${t.number} WHERE tenant_id = ${tenantId} AND caisse = ${t.caisseCode}`);

    if (settings.modules.stock) {
      for (const l of t.lines) {
        if (parId.get(l.productId)!.stock === null) continue;
        const [after] = await tx.update(schema.products).set({ stock: sql`${schema.products.stock} - ${l.quantity}` }).where(eq(schema.products.id, l.productId)).returning({ stock: schema.products.stock });
        await ajusterDepot(tx, tenantId, principalDe(settings), l.productId, depotCaisse(settings, caisse), -l.quantity);
        await tx.insert(schema.stockMovements).values({ tenantId, productId: l.productId, type: "vente", quantity: -l.quantity, stockAfter: after.stock, saleId: sale.id, userId, note: `Ticket N° ${t.caisseCode}-${String(t.number).padStart(6, "0")} (hors connexion)` });
      }
    }
    return { ok: true as const, id: sale.id, number: sale.number, deja: false, ecarts };
  });
}
