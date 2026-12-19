import { FUSEAU } from "@/lib/fuseau";
import "server-only";
import { and, eq, like, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { DocData } from "./documents";
import { emetteurDe } from "./documents";
import type { getSaleDetail } from "./sale-detail";
import { libellePaiement } from "./modes-paiement";
import { refTicket } from "./numerotation-caisse";
import { vatPart } from "./money";
import { logEvent } from "./events";
import { libelleGarantie } from "./garanties";
import { libelleLigne } from "./ticket";
import type { TenantSettings } from "./metiers";

type Tenant = { id: string; name: string; settings: TenantSettings };
type Detail = NonNullable<Awaited<ReturnType<typeof getSaleDetail>>>;
type Client = typeof schema.customers.$inferSelect;

/**
 * Facture A4 d'un ticket (GYL 16 déc.) : c'est le MÊME ticket, avec le même numéro, imprimé avec le modèle « Facture » au lieu du modèle ticket.
 * Rien n'est écrit sur le ticket, aucune nouvelle numérotation ni table : seules les impressions sont journalisées (type « facture »).
 */
const marque = (sale: Detail["sale"]) => `Facture A4 · ticket ${refTicket(sale)} · impression n° `;

/** Un ticket d'annulation, ou un ticket déjà annulé, ne s'imprime pas en facture. */
export async function motifRefus(tenantId: string, sale: { id: string; cancelsSaleId: string | null }): Promise<string | null> {
  if (sale.cancelsSaleId) return "Ce ticket est un ticket d'annulation : il ne peut pas être imprimé en facture.";
  const annule = await db.query.sales.findFirst({ where: and(eq(schema.sales.tenantId, tenantId), eq(schema.sales.cancelsSaleId, sale.id)) });
  return annule ? "Ce ticket a été annulé : il ne peut pas être imprimé en facture." : null;
}

/** Coordonnées nécessaires à l'en-tête : nom, adresse, code postal, ville. */
export const coordonnees = (c: Pick<Client, "name" | "profile">) => {
  const p = c.profile ?? {};
  return { nom: c.name, adresse1: p.address1 ?? "", adresse2: p.address2 ?? "", zip: p.zip ?? "", city: p.city ?? "", country: p.country ?? "", tva: p.nif ?? "", siret: p.siret ?? "" };
};
export const clientComplet = (c: Pick<Client, "name" | "profile">) => { const k = coordonnees(c); return !!(k.nom.trim() && k.adresse1.trim() && k.zip.trim() && k.city.trim()); };

/** Journalise une impression et renvoie son rang : 1 = original, 2 et plus = DUPLICATA. */
export async function journaliserImpression(tenant: Tenant, user: { id: string; name: string }, sale: Detail["sale"], client: string) {
  const m = marque(sale);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.events).where(and(eq(schema.events.tenantId, tenant.id), eq(schema.events.type, "facture"), like(schema.events.message, `${m}%`)));
  const rang = n + 1;
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "facture", message: `${m}${rang}${rang > 1 ? " (DUPLICATA)" : ""} · ${client}` });
  return rang;
}

/** Données du modèle « Facture » à partir du ticket (prix TTC du ticket ramenés en HT par ligne ; totaux par taux de TVA). */
export function donneesFactureTicket(tenant: Tenant, d: Detail & { aff?: { libelleCourt: boolean; codeArticle: boolean; barresArticle: boolean }; refs?: Map<string, { sku: string; court: string; barres: string }> }, client: Client, rang: number, conditions: string[] = []): DocData {
  const { emetteur } = emetteurDe(tenant as never);
  const jj = (x: Date) => x.toLocaleDateString("fr-FR", { timeZone: FUSEAU });
  const c = coordonnees(client);
  const lignes = d.lines.map((l) => {
    const r = l.vatRate;
    const brut = l.unitPriceCents * l.quantity;
    const ll = d.aff && d.refs ? libelleLigne({ aff: d.aff, refs: d.refs }, l) : { label: l.label, ref: "", barres: "" };
    return { code: ll.ref, designation: ll.label + (ll.barres ? ` — CB ${ll.barres}` : "") + (libelleGarantie(l) ? ` — ${libelleGarantie(l)}` : ""), qte: l.quantity, puCents: Math.round(l.unitPriceCents / (1 + r / 10000)), remisePct: brut > 0 && l.discountCents > 0 ? Math.round((l.discountCents / brut) * 10000) / 100 : undefined, tvaRate: r, htCents: l.totalCents - vatPart(l.totalCents, r), ttcCents: l.totalCents };
  });
  const parTaux = Object.entries(d.vat).map(([taux, x]) => ({ taux: Number(taux), baseCents: x.ht, tvaCents: x.tva }));
  const notes = [
    d.payments.length ? `Réglée par : ${d.payments.map((p) => `${libellePaiement(tenant.settings, p.method)} ${(p.amountCents / 100).toFixed(2).replace(".", ",")} €`).join(", ")}. Aucun solde restant dû.` : "",
    d.user ? `Vendeur : ${d.user.name}.` : "",
    rang > 1 ? `DUPLICATA n° ${rang - 1} : réimpression de la facture issue du ticket n° ${refTicket(d.sale)}.` : "",
  ].filter(Boolean);
  const adresse = [c.adresse1, c.adresse2, [c.zip, c.city].filter(Boolean).join(" "), c.country].filter((x): x is string => !!x);
  if (c.siret) adresse.push(`SIRET ${c.siret}`);
  if (c.tva) adresse.push(`TVA ${c.tva}`);
  return {
    nature: "facture", numero: rang > 1 ? `${refTicket(d.sale)} · DUPLICATA` : refTicket(d.sale), date: jj(d.sale.createdAt), echeance: jj(d.sale.createdAt), reference: `Ticket n° ${refTicket(d.sale)}`,
    emetteur, destinataire: { nom: c.nom, code: client.code ?? undefined, adresse }, lignes,
    totaux: { htCents: parTaux.reduce((a, x) => a + x.baseCents, 0), tvaCents: parTaux.reduce((a, x) => a + x.tvaCents, 0), ttcCents: d.sale.totalCents, parTaux },
    notes,
    mentions: conditions,
  };
}
