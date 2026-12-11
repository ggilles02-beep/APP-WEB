import "server-only";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { openTotals } from "./sales";
import { logEvent } from "./events";

export const openDays = (tenantId: string) =>
  db.query.days.findMany({ where: and(eq(schema.days.tenantId, tenantId), eq(schema.days.status, "open")), orderBy: schema.days.openedAt });

/**
 * Clôture Z : regroupe toutes les ventes non clôturées (toutes caisses) et rattache
 * les journées fermées depuis le dernier Z. counted = espèces comptées hors fonds de caisse.
 */
export async function makeZ(tenantId: string, user: { id: string; name: string }, counted: number | null) {
  let number = 0;
  await db.transaction(async (tx) => {
    const [counter] = await tx
      .update(schema.tenants)
      .set({ lastClosureNumber: sql`${schema.tenants.lastClosureNumber} + 1` })
      .where(eq(schema.tenants.id, tenantId))
      .returning({ number: schema.tenants.lastClosureNumber });
    const t = await openTotals(tenantId);
    if (!t.salesCount) throw new Error("Aucune vente à clôturer");
    const [closure] = await tx
      .insert(schema.closures)
      .values({ tenantId, number: counter.number, userId: user.id, salesCount: t.salesCount, totalCents: t.totalCents, totals: { byPayment: t.byPayment, byVat: t.byVat, counted } })
      .returning();
    number = counter.number;
    await tx
      .update(schema.sales)
      .set({ closureId: closure.id })
      .where(and(eq(schema.sales.tenantId, tenantId), isNull(schema.sales.closureId), inArray(schema.sales.id, t.ids)));
    await tx
      .update(schema.days)
      .set({ closureId: closure.id })
      .where(and(eq(schema.days.tenantId, tenantId), eq(schema.days.status, "closed"), isNull(schema.days.closureId)));
  });
  await logEvent({ tenantId, userId: user.id, userName: user.name, type: "cloture", message: `Clôture de caisse Z N° ${number}` });
  return number;
}

/** Espèces comptées (hors fonds) des journées fermées et pas encore passées en Z. */
export async function countedSinceLastZ(tenantId: string) {
  const rows = await db.query.days.findMany({ where: and(eq(schema.days.tenantId, tenantId), eq(schema.days.status, "closed"), isNull(schema.days.closureId)) });
  const counted = rows.filter((d) => d.countedCashCents !== null);
  if (!counted.length) return null;
  return counted.reduce((s, d) => s + d.countedCashCents! - d.openingFundCents, 0);
}

/** Opérations de caisse d'une journée et leur effet sur les espèces du tiroir (entrées − sorties réglées en espèces). */
export async function operationsDuJour(tenantId: string, dayId: string) {
  const rows = await db.query.operationsCaisse.findMany({ where: and(eq(schema.operationsCaisse.tenantId, tenantId), eq(schema.operationsCaisse.dayId, dayId)), orderBy: schema.operationsCaisse.createdAt });
  const signe = (r: { sens: string; amountCents: number }) => (r.sens === "sortie" ? -r.amountCents : r.amountCents);
  const especes = rows.filter((r) => r.reglement === "especes").reduce((s, r) => s + signe(r), 0);
  const parReglement: Record<string, number> = {};
  for (const r of rows) parReglement[r.reglement] = (parReglement[r.reglement] ?? 0) + signe(r);
  return { rows, especes, parReglement, signe };
}
