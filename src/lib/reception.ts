import type { Pied } from "@/lib/pied";
import "server-only";
import type { InfosPiece } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { addMovement } from "@/lib/stock";
import { logEvent } from "@/lib/events";
import { prixCalcule } from "@/lib/articles";
import type { ReceptionLine } from "@/db/schema";
import { ajouterLotReception } from "@/lib/etiquettes-file";
import { amorcerPrix, enregistrerPrix } from "@/lib/prix-historique";

const pad = (n: number) => String(n).padStart(5, "0");

/** Enregistre une réception : entrées en stock, dernier prix et PMP, avancement de la commande. Rend le numéro. */
export async function enregistrerReception(p: {
  tenantId: string; user: { id: string; name: string }; order?: typeof schema.purchaseOrders.$inferSelect;
  supplier: string; deliveryNote: string | null; lines: ReceptionLine[]; majPrixAchat: boolean;
  annonce?: typeof schema.annonces.$inferSelect; infos?: InfosPiece; pied?: Pied;
}) {
  const { tenantId, user, order, supplier, deliveryNote, lines } = p;
  // Tout ou rien (A6 de l'audit) : entrées en stock, prix, réception et avancement de la commande dans une seule transaction.
  // Historique de départ des articles AVANT la transaction : l'écrire dedans, sur une autre connexion, bloquait la réception (verrou sur l'article).
  await amorcerPrix(tenantId, lines.map((l) => l.productId));
  const number = await db.transaction(async (tx) => {
    const [r] = await tx.select({ n: sql<number>`coalesce(max(${schema.receptions.number}), 0)::int` }).from(schema.receptions).where(eq(schema.receptions.tenantId, tenantId));
    const number = (r?.n ?? 0) + 1;
    const refTxt = `R${pad(number)}${order ? ` (commande C${pad(order.number)})` : ""}`;
    for (const l of lines) {
      const prod = await tx.query.products.findFirst({ where: and(eq(schema.products.id, l.productId), eq(schema.products.tenantId, tenantId)) });
      await addMovement({ tenantId, userId: user.id, productId: l.productId, type: "entree", quantity: l.qty, note: `Réception ${refTxt} — ${supplier}${deliveryNote ? ` — BL ${deliveryNote}` : ""}`, etabDepot: p.infos?.etablissement }, tx);
      if (prod && l.unitCostCents != null) {
        // Dernier prix d'achat et prix moyen pondéré (PMP) de la fiche article.
        const onHand = Math.max(0, prod.stock ?? 0);
        const oldPmp = typeof prod.profile.pmpCents === "number" ? prod.profile.pmpCents : prod.costCents ?? l.unitCostCents;
        const pmpCents = Math.round((onHand * oldPmp + l.qty * l.unitCostCents) / (onHand + l.qty || 1));
        const profile = { ...prod.profile, dernierAchatCents: l.unitCostCents, pmpCents };
        const set: Partial<typeof schema.products.$inferInsert> = { profile };
        if (p.majPrixAchat) {
          set.costCents = l.unitCostCents;
          const coef = typeof prod.profile.coef === "number" ? prod.profile.coef : 0;
          if (prod.profile.recalcAuto === true && coef > 0 && prod.profile.coefBase !== "revient") {
            set.priceCents = prixCalcule(l.unitCostCents, coef, prod.vatRate, String(prod.profile.arrondi ?? ""));
          }
        }
        await tx.update(schema.products).set(set).where(eq(schema.products.id, prod.id));
        await enregistrerPrix(tenantId, [prod.id], "reception", refTxt, tx);
      }
    }
    await tx.insert(schema.receptions).values({ tenantId, number, orderId: order?.id ?? null, annonceId: p.annonce?.id ?? null, supplier, deliveryNote, lines, createdBy: user.name, infos: p.infos ?? {}, pied: p.pied ?? {} });
    if (p.annonce) {
      // Annonce de livraison : quantités reçues et statut (partiellement reçue / reçue).
      const got = new Map<string, number>();
      for (const l of lines) got.set(l.productId, (got.get(l.productId) ?? 0) + l.qty);
      const maj = p.annonce.lines.map((l) => { const g = Math.min(got.get(l.productId) ?? 0, Math.max(0, l.qty - l.recu)); got.set(l.productId, (got.get(l.productId) ?? 0) - g); return { ...l, recu: Math.round((l.recu + g) * 1000) / 1000 }; });
      const toutRecu = maj.every((l) => l.recu >= l.qty);
      await tx.update(schema.annonces).set({ lines: maj, status: toutRecu ? "recue" : "partielle" }).where(eq(schema.annonces.id, p.annonce.id));
    }
    if (order) {
      const got = new Map<string, number>();
      for (const l of lines) got.set(l.productId, (got.get(l.productId) ?? 0) + l.qty);
      // Répartition ligne par ligne : chaque ligne reçoit au plus son reste ; l'éventuel surplus va sur la dernière ligne de l'article.
      const dernier = new Map<string, number>();
      order.lines.forEach((l, i) => dernier.set(l.productId, i));
      const updated = order.lines.map((l, i) => {
        const dispo = got.get(l.productId) ?? 0;
        const reste = Math.max(0, l.qty - l.received);
        const g = dernier.get(l.productId) === i ? dispo : Math.min(dispo, reste);
        got.set(l.productId, dispo - g);
        return { ...l, received: Math.round((l.received + g) * 1000) / 1000 };
      });
      const done = updated.every((l) => l.received >= l.qty);
      await tx.update(schema.purchaseOrders).set({ lines: updated, status: done ? "recue" : "partielle", updatedAt: new Date() }).where(eq(schema.purchaseOrders.id, order.id));
    }
    return number;
  });
  const refTxt = `R${pad(number)}${order ? ` (commande C${pad(order.number)})` : ""}`;
  await logEvent({ tenantId, userId: user.id, userName: user.name, type: "import", message: `Réception ${refTxt} : ${lines.length} article(s) entrés en stock` });
  // Étiquettes des articles reçus, prêtes à imprimer (Data › Étiquettes), si l'option est active.
  await ajouterLotReception(tenantId, number, supplier, lines).catch(() => false);
  return number;
}

/** Dernier prix d'achat et prix moyen pondéré d'un article, avant l'entrée de `qty` pièces au coût `unitCostCents` (réception ou facture sans réception). */
export async function majPrixEntree(tenantId: string, productId: string, qty: number, unitCostCents: number, majCout = false, tx: Pick<typeof db, "query" | "update" | "insert" | "select"> = db) {
  const prod = await tx.query.products.findFirst({ where: and(eq(schema.products.id, productId), eq(schema.products.tenantId, tenantId)) });
  if (!prod || !(unitCostCents > 0)) return;
  await amorcerPrix(tenantId, [prod.id]);
  const onHand = Math.max(0, prod.stock ?? 0);
  const oldPmp = typeof prod.profile.pmpCents === "number" ? prod.profile.pmpCents : prod.costCents ?? unitCostCents;
  const pmpCents = Math.round((onHand * oldPmp + qty * unitCostCents) / (onHand + qty || 1));
  const set: Partial<typeof schema.products.$inferInsert> = { profile: { ...prod.profile, dernierAchatCents: unitCostCents, pmpCents } };
  if (majCout) set.costCents = unitCostCents;
  await tx.update(schema.products).set(set).where(eq(schema.products.id, prod.id));
  await enregistrerPrix(tenantId, [prod.id], "facture", "Facture sans réception", tx);
}
