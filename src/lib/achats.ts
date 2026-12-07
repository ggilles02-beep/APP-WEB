import { dimInfos } from "@/lib/dimfiltre";
import { fournisseursFor } from "@/lib/societe";
import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";

export const ORDER_STATUS: Record<string, { label: string; color: string; bg: string }> = {
  brouillon: { label: "Brouillon", color: "#475467", bg: "#f2f4f7" },
  envoyee: { label: "Envoyée", color: "#1d4ed8", bg: "#dbeafe" },
  partielle: { label: "Reçue en partie", color: "#92400e", bg: "#fef3c7" },
  recue: { label: "Reçue", color: "#047857", bg: "#d1fae5" },
  annulee: { label: "Annulée", color: "#991b1b", bg: "#fee2e2" },
};
export const INV_STATUS: Record<string, { label: string; color: string; bg: string }> = {
  en_cours: { label: "En cours", color: "#1d4ed8", bg: "#dbeafe" },
  valide: { label: "Validé", color: "#047857", bg: "#d1fae5" },
  abandonne: { label: "Abandonné", color: "#475467", bg: "#f2f4f7" },
};
export const ref = (prefix: string, n: number) => `${prefix}${String(n).padStart(5, "0")}`;

/** Articles proposés dans les lignes de commande / réception. */
export async function productsForLines(tenantId: string) {
  const rows = await db.query.products.findMany({
    where: and(eq(schema.products.tenantId, tenantId), eq(schema.products.active, true)),
    columns: { id: true, name: true, sku: true, costCents: true, stock: true, parentId: true },
    orderBy: asc(schema.products.name),
  });
  // Une référence déclinée se commande et se reçoit par déclinaison (taille, couleur…).
  const parents = new Set(rows.map((r) => r.parentId).filter(Boolean));
  const di = await dimInfos(tenantId);
  return rows.filter((r) => !parents.has(r.id)).map(({ parentId: _p, ...r }) => ({ ...r, dim: di.get(r.id) }));
}

/** Fournisseurs déjà utilisés (pour la saisie). */
export async function knownSuppliers(tenantId: string) {
  const rows = await db.selectDistinct({ s: schema.purchaseOrders.supplier }).from(schema.purchaseOrders).where(eq(schema.purchaseOrders.tenantId, tenantId));
  const rec = await db.selectDistinct({ s: schema.receptions.supplier }).from(schema.receptions).where(eq(schema.receptions.tenantId, tenantId));
  const t = await db.query.tenants.findFirst({ where: eq(schema.tenants.id, tenantId), columns: { settings: true } });
  const fichier = t ? fournisseursFor(t.settings).map((f) => f.name) : [];
  return [...new Set([...fichier, ...[...rows, ...rec].map((r) => r.s)].filter((s) => s && s !== "À préciser"))].sort((a, b) => a.localeCompare(b, "fr"));
}

/** Quantités en commande non encore reçues, par article. */
export async function onOrder(tenantId: string) {
  const orders = await db.query.purchaseOrders.findMany({ where: eq(schema.purchaseOrders.tenantId, tenantId) });
  const m = new Map<string, number>();
  for (const o of orders) {
    if (!["envoyee", "partielle", "brouillon"].includes(o.status)) continue;
    for (const l of o.lines) m.set(l.productId, (m.get(l.productId) ?? 0) + Math.max(0, l.qty - l.received));
  }
  return m;
}
