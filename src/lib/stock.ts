import type { TenantSettings } from "./metiers";
import { quantitesEtab } from "./stock-etab";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ajusterDepot, depotDePiece, principalDe } from "@/lib/transferts";

export const MOVEMENT_LABELS: Record<string, string> = {
  vente: "Vente",
  annulation: "Annulation de vente",
  entree: "Entrée (réception)",
  sortie: "Sortie (casse, perte…)",
  inventaire: "Inventaire",
  ajustement: "Ajustement fiche article",
};

/** Seuil d'alerte « stock faible ». */
export const LOW_STOCK = 5;

/**
 * Enregistre un mouvement manuel. Pour un inventaire, `quantity` est le stock compté :
 * le mouvement enregistre l'écart.
 */
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export async function addMovement(input: {
  tenantId: string;
  userId: string;
  productId: string;
  type: "entree" | "sortie" | "inventaire" | "ajustement";
  quantity: number;
  note?: string;
  piece?: string;
  motif?: string;
  etablissement?: string;
  /** Dépôt qui reçoit ou perd la quantité (vide = dépôt principal). Le stock total, lui, change toujours. */
  depot?: string;
  /** Établissement de la pièce : le mouvement va dans son dépôt (l'établissement du mouvement exceptionnel sert aussi). */
  etabDepot?: string | null;
}, outer?: Tx) {
  const run = async (tx: Tx) => {
    const [p] = await tx
      .select()
      .from(schema.products)
      .where(and(eq(schema.products.id, input.productId), eq(schema.products.tenantId, input.tenantId)))
      .for("update");
    if (!p) throw new Error("Article introuvable");
    const current = p.stock ?? 0;
    let delta: number;
    if (input.type === "inventaire" || input.type === "ajustement") delta = input.quantity - current;
    else if (input.type === "sortie") delta = -Math.abs(input.quantity);
    else delta = Math.abs(input.quantity);
    const after = Math.round((current + delta) * 1000) / 1000;
    await tx.update(schema.products).set({ stock: after }).where(eq(schema.products.id, p.id));
    const etabPiece = input.etabDepot ?? input.etablissement;
    if ((input.depot || etabPiece) && delta !== 0) {
      const [t] = await tx.select({ settings: schema.tenants.settings }).from(schema.tenants).where(eq(schema.tenants.id, input.tenantId));
      if (t) await ajusterDepot(tx, input.tenantId, principalDe(t.settings), p.id, input.depot || depotDePiece(t.settings, etabPiece), delta);
    }
    if (delta !== 0 || input.type === "inventaire") {
      await tx.insert(schema.stockMovements).values({
        tenantId: input.tenantId,
        productId: p.id,
        type: input.type,
        quantity: delta,
        stockAfter: after,
        userId: input.userId,
        note: input.note || null,
        piece: input.piece || null,
        motif: input.motif || null,
        etablissement: input.etablissement || null,
      });
    }
    return { delta, after };
  };
  return outer ? run(outer) : db.transaction(run);
}

/** Articles suivis en stock, avec leur valeur. */
export async function stockList(tenantId: string, opts: { etab?: string[]; settings?: TenantSettings } = {}) {
  const rows = await db
    .select({
      id: schema.products.id,
      name: schema.products.name,
      sku: schema.products.sku,
      type: schema.products.type,
      stock: schema.products.stock,
      price: schema.products.priceCents,
      vatRate: schema.products.vatRate,
      cost: schema.products.costCents,
      active: schema.products.active,
      profile: schema.products.profile,
      category: schema.categories.name,
      color: schema.categories.color,
    })
    .from(schema.products)
    .leftJoin(schema.categories, eq(schema.categories.id, schema.products.categoryId))
    .where(and(eq(schema.products.tenantId, tenantId), sql`${schema.products.stock} is not null`))
    .orderBy(schema.products.name);
  // Un ou plusieurs établissements choisis : le stock est celui de leurs dépôts.
  if (opts.etab?.length && opts.settings) {
    const parEtab = await quantitesEtab(tenantId, opts.settings, opts.etab);
    for (const r of rows) r.stock = parEtab.get(r.id) ?? 0;
  }
  return rows.map((r) => {
    const qty = Math.max(0, r.stock ?? 0);
    const priceHt = Math.round(r.price / (1 + r.vatRate / 10000));
    return { ...r, valueCost: r.cost != null ? Math.round(qty * r.cost) : null, valueSale: Math.round(qty * priceHt) };
  });
}
