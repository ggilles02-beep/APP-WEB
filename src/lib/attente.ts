import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { logEvent } from "./events";

/**
 * Tickets en attente (GYL 16 déc.) : ce sont des BROUILLONS (préférence « caisse_attente » de l'entreprise, partagée entre les postes).
 * Ni stock, ni chiffre d'affaires, ni numéro de ticket, ni chaîne NF525 : le ticket n'est numéroté qu'à l'encaissement.
 */
export type TicketAttente = {
  id?: string; at: string; jour?: string; caisse?: string; customerId: string; globalDiscount: number; extra: Record<string, string>;
  lines: { product: { id?: string; name: string; priceCents: number }; quantity: number; discountCents: number }[];
};

export const totalAttente = (t: TicketAttente) => Math.max(0, t.lines.reduce((s, l) => s + Math.round(l.product.priceCents * l.quantity) - l.discountCents, 0) - t.globalDiscount);

const cle = (tenantId: string) => and(eq(schema.preferences.tenantId, tenantId), eq(schema.preferences.userId, ""), eq(schema.preferences.cle, "caisse_attente"));

export async function lireAttente(tenantId: string): Promise<TicketAttente[]> {
  const r = await db.query.preferences.findFirst({ where: cle(tenantId) });
  const v = r?.valeur;
  if (!Array.isArray(v)) return [];
  const liste = v as TicketAttente[];
  // Anciens brouillons sans identifiant : on en donne un (stable) pour pouvoir les reprendre ou les abandonner.
  if (liste.some((t) => !t.id)) {
    for (const t of liste) if (!t.id) t.id = crypto.randomUUID();
    await ecrireAttente(tenantId, liste);
  }
  return liste;
}

export async function ecrireAttente(tenantId: string, liste: TicketAttente[]) {
  await db.insert(schema.preferences).values({ tenantId, userId: "", cle: "caisse_attente", valeur: JSON.parse(JSON.stringify(liste)), updatedAt: new Date() })
    .onConflictDoUpdate({ target: [schema.preferences.tenantId, schema.preferences.userId, schema.preferences.cle], set: { valeur: JSON.parse(JSON.stringify(liste)), updatedAt: new Date() } });
}

/** Brouillons qui bloquent la fermeture d'une caisse : les siens et ceux dont la caisse n'est pas connue (anciens). */
export async function attenteDeCaisse(tenantId: string, caisseCode: string) {
  return (await lireAttente(tenantId)).filter((t) => !t.caisse || t.caisse === caisseCode);
}

/** Abandon d'un brouillon : retiré de la liste et journalisé. */
export async function abandonnerBrouillon(tenant: { id: string }, user: { id: string; name: string }, id: string) {
  const liste = await lireAttente(tenant.id);
  const t = liste.find((x) => x.id === id);
  if (!t) return false;
  await ecrireAttente(tenant.id, liste.filter((x) => x.id !== id));
  const euros = (c: number) => (c / 100).toFixed(2).replace(".", ",") + " €";
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "attente", message: `Ticket en attente abandonné : ${t.at}${t.jour ? ` du ${t.jour.split("-").reverse().join("/")}` : ""}${t.extra?.table ? `, table ${t.extra.table}` : ""}, ${t.lines.length} ligne(s), ${euros(totalAttente(t))}` });
  return true;
}
