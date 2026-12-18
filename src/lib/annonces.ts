import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";

export const STATUTS_AL: Record<string, { label: string; color: string; bg: string }> = {
  annoncee: { label: "Annoncée", color: "#1d4ed8", bg: "#dbeafe" },
  partielle: { label: "Partiellement reçue", color: "#92400e", bg: "#fef3c7" },
  recue: { label: "Reçue", color: "#047857", bg: "#d1fae5" },
  annulee: { label: "Annulée", color: "#991b1b", bg: "#fee2e2" },
};
export const refAl = (n: number) => "AL" + String(n).padStart(5, "0");
/** La nature « Annonce de livraison » est active sauf si le gérant l'a décochée (Natures de pièces). */
export const annoncesActives = (company: Record<string, unknown> | undefined) => company?.annoncesLivraison !== false;

/** Quantités annoncées et pas encore reçues, par article (stock attendu). */
export async function stockAttendu(tenantId: string) {
  const rows = await db.select({ lines: schema.annonces.lines }).from(schema.annonces).where(and(eq(schema.annonces.tenantId, tenantId), inArray(schema.annonces.status, ["annoncee", "partielle"])));
  const m = new Map<string, number>();
  for (const r of rows) for (const l of r.lines) { const reste = l.qty - l.recu; if (reste > 0) m.set(l.productId, Math.round(((m.get(l.productId) ?? 0) + reste) * 1000) / 1000); }
  return m;
}
