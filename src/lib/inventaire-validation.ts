import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { addMovement } from "@/lib/stock";
import { logEvent } from "@/lib/events";
import { listeDepots, stockDesDepots } from "@/lib/inventaire-depots";

const pad = (n: number) => String(n).padStart(5, "0");

export async function stocksActuels(tenantId: string, ids: string[], depots: string[] = []) {
  if (!ids.length) return new Map<string, number>();
  if (depots.length) return new Map([...(await stockDesDepots(tenantId, ids, depots)).entries()].map(([id, v]) => [id, v.cumul] as const));
  const rows = await db.select({ id: schema.products.id, stock: schema.products.stock }).from(schema.products).where(and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, ids)));
  return new Map(rows.map((r) => [r.id, r.stock ?? 0]));
}


export type LigneInv = typeof schema.inventories.$inferSelect["lines"][number];
/**
 * Valide un inventaire : l'état passe d'abord à « validé » (une seule validation possible, même en cas de double clic),
 * puis chaque article compté reçoit son mouvement « inventaire ». Renvoie le nombre d'articles mis à jour, ou null si déjà validé.
 */
export async function appliquerValidation(user: { id: string; name: string }, tenantId: string, inv: typeof schema.inventories.$inferSelect, lines: LigneInv[], aZero: boolean) {
  const pris = await db.update(schema.inventories).set({ status: "valide", validatedAt: new Date(), validatedBy: user.name }).where(and(eq(schema.inventories.id, inv.id), eq(schema.inventories.status, "en_cours"))).returning({ id: schema.inventories.id });
  if (!pris.length) return null;
  const depots = listeDepots(inv.depot);
  const actuels = await stocksActuels(tenantId, lines.map((l) => l.productId), depots);
  for (const l of lines) l.mvt = Math.round(((actuels.get(l.productId) ?? l.expected) - l.expected) * 1000) / 1000;
  if (aZero) for (const l of lines) if (l.counted === null) l.counted = 0;
  let n = 0;
  try {
    const parDep = depots.length ? await stockDesDepots(tenantId, lines.map((l) => l.productId), depots) : null;
    const totaux = await stocksActuels(tenantId, lines.map((l) => l.productId));
    for (const l of lines) {
      if (l.counted === null) continue;
      const retenu = Math.max(0, Math.round((l.counted + (l.mvt ?? 0)) * 1000) / 1000);
      const noteBase = `Inventaire I${pad(inv.number)}`;
      const detail = l.mvt ? ` (compté ${l.counted}, mouvements depuis ${l.mvt})` : "";
      if (!parDep) {
        await addMovement({ tenantId, userId: user.id, productId: l.productId, type: "inventaire", quantity: retenu, note: noteBase + detail });
        n++;
        continue;
      }
      // Inventaire de dépôts : seul l'écart entre le retenu et le stock actuel des dépôts inventoriés est appliqué, sur ces dépôts.
      // Écart positif : au premier dépôt ; écart négatif : prélevé dépôt par dépôt dans l'ordre (sans passer sous zéro), le reste sur le premier.
      let ecart = Math.round((retenu - (actuels.get(l.productId) ?? 0)) * 1000) / 1000;
      const dep = parDep.get(l.productId)!.parDepot;
      const parts: [string, number][] = [];
      if (ecart > 0) parts.push([depots[0], ecart]);
      else if (ecart < 0) {
        for (const d of depots) { const prise = Math.min(Math.max(0, dep.get(d) ?? 0), -ecart); if (prise > 0) { parts.push([d, -prise]); ecart += prise; } if (ecart >= 0) break; }
        if (ecart < 0) parts.push([depots[0], ecart]);
      }
      let courant = totaux.get(l.productId) ?? 0;
      for (const [d, delta] of parts) {
        courant = Math.round((courant + delta) * 1000) / 1000;
        await addMovement({ tenantId, userId: user.id, productId: l.productId, type: "inventaire", quantity: courant, depot: d, note: `${noteBase} [dépôt ${d}]${detail}` });
      }
      if (!parts.length) await addMovement({ tenantId, userId: user.id, productId: l.productId, type: "inventaire", quantity: courant, depot: depots[0], note: `${noteBase} [dépôt ${depots[0]}]${detail}` });
      n++;
    }
  } catch (e) {
    await db.update(schema.inventories).set({ status: "en_cours", validatedAt: null, validatedBy: null }).where(eq(schema.inventories.id, inv.id));
    throw e;
  }
  await db.update(schema.inventories).set({ lines }).where(eq(schema.inventories.id, inv.id));
  await logEvent({ tenantId, userId: user.id, userName: user.name, type: "cloture", message: `Inventaire I${pad(inv.number)} validé : ${n} article(s) mis à jour${aZero ? " (non comptés mis à zéro)" : ""}` });
  return n;
}

