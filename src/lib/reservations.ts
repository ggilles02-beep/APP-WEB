import { and, eq, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { todayParis } from "@/lib/encaissements";
import { operationsCaisse, modesOperation, OPERATIONS_TYPES } from "@/lib/modes-paiement";
import type { TenantSettings } from "@/lib/metiers";

/** Une réservation dont la date de retrait est dépassée n'est plus active : son stock est libéré, ses arrhes restent à régler (gardées ou remboursées). */
export async function expirerReservations(tenantId: string) {
  await db
    .update(schema.reservationsClients)
    .set({ status: "expiree", updatedAt: new Date() })
    .where(and(eq(schema.reservationsClients.tenantId, tenantId), eq(schema.reservationsClients.status, "active"), lt(schema.reservationsClients.retraitLe, todayParis())));
}

/** Quantité réservée par article (réservations actives seulement) : elle n'est plus disponible à la vente, le stock physique ne bouge pas. */
export async function reservesParProduit(tenantId: string, exclureId?: string): Promise<Map<string, number>> {
  const rows = await db.query.reservationsClients.findMany({
    where: and(eq(schema.reservationsClients.tenantId, tenantId), eq(schema.reservationsClients.status, "active")),
    columns: { id: true, lines: true },
  });
  const m = new Map<string, number>();
  for (const r of rows) {
    if (r.id === exclureId) continue;
    for (const l of r.lines) m.set(l.productId, (m.get(l.productId) ?? 0) + l.quantity);
  }
  return m;
}

export async function prochainNumeroReservation(tenantId: string) {
  const [r] = await db.select({ n: sql<number>`coalesce(max(${schema.reservationsClients.number}), 0)::int` }).from(schema.reservationsClients).where(eq(schema.reservationsClients.tenantId, tenantId));
  return (r?.n ?? 0) + 1;
}

/** Définition de l'opération d'arrhes (VA versement, RA remboursement) : celle de la fiche Opérations de caisse, sinon la liste type. */
export function operationArrhes(settings: TenantSettings, abrev: "VA" | "RA") {
  const trouvee = operationsCaisse(settings).find((o) => (o.abrev === abrev || o.code === abrev) && o.actif);
  if (trouvee) {
    const modes = modesOperation(settings, trouvee);
    return { code: trouvee.code, label: trouvee.label, sens: trouvee.sens, mode: modes[0] ?? trouvee.mode, modes, libre: modes.length > 1 };
  }
  const t = OPERATIONS_TYPES.find((o) => o.abrev === abrev)!;
  return { code: abrev, label: t.label, sens: t.sens, mode: t.mode, modes: t.libre ? [...new Set([t.mode, ...settings.paymentMethods])] : [t.mode], libre: t.libre };
}
