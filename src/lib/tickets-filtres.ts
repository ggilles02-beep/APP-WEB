import { FUSEAU } from "@/lib/fuseau";
// Critères de sélection des tickets communs aux écrans de Vente détail (GYL 11 déc.) :
// période (jour par défaut), établissements, caisse, vendeur, client, n° de ticket.
import { FUSEAU } from "@/lib/fuseau";
import { refTicket } from "@/lib/numerotation-caisse";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { betweenDays } from "./periode";
import { caissesFor, type TenantSettings } from "./metiers";
import { etabVente } from "./ventes-etab";
import { perimetreVentes, type Perimetre } from "./ventes-perimetre";
import type { Droits } from "./droits";

const jourParis = () => new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU });
const valide = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export type CriteresTickets = {
  du: string;
  au: string;
  per: Perimetre;
  caisses: { code: string; label: string }[];
  caisse: string;
  vendeurs: { id: string; name: string }[];
  vendeur: string;
  client: string;
  q: string;
  /** Réglages actifs, à reprendre dans les liens. */
  params: Record<string, string>;
};

export async function lireCriteresTickets(tenantId: string, s: TenantSettings, d: Droits, sp: Record<string, string | undefined>): Promise<CriteresTickets> {
  const du = valide(sp.du) ?? jourParis();
  const au0 = valide(sp.au) ?? du;
  const au = au0 < du ? du : au0;
  const per = await perimetreVentes(s, d, sp.etab);
  const caisses = caissesFor(s).map((c) => ({ code: c.code, label: c.label }));
  const caisse = caisses.some((c) => c.code === sp.caisse) ? sp.caisse! : "";
  const vendeurs = await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(eq(schema.users.tenantId, tenantId)).orderBy(schema.users.name);
  const vendeur = vendeurs.some((v) => v.id === sp.vendeur) ? sp.vendeur! : "";
  const client = (sp.client ?? "").trim();
  const q = (sp.q ?? "").trim();
  const params = Object.fromEntries(Object.entries({ du, au, etab: per.param, caisse, vendeur, client, q }).filter(([, v]) => v));
  return { du, au, per, caisses, caisse, vendeurs, vendeur, client, q, params };
}

/** Tickets de la période qui répondent aux critères, du plus récent au plus ancien. */
export async function ticketsSelonCriteres(tenantId: string, s: TenantSettings, c: CriteresTickets) {
  const caisses = caissesFor(s);
  const rows = await db
    .select({
      id: schema.sales.id,
      number: schema.sales.number,
      caisseS: schema.sales.caisse,
      caisseNumber: schema.sales.caisseNumber,
      createdAt: schema.sales.createdAt,
      total: schema.sales.totalCents,
      cancels: schema.sales.cancelsSaleId,
      extra: schema.sales.extra,
      caisseCode: schema.days.caisseCode,
      sellerId: schema.sales.userId,
      seller: schema.users.name,
      customerId: schema.sales.customerId,
      customer: schema.customers.name,
      customerCode: schema.customers.code,
    })
    .from(schema.sales)
    .leftJoin(schema.days, eq(schema.days.id, schema.sales.dayId))
    .leftJoin(schema.users, eq(schema.users.id, schema.sales.userId))
    .leftJoin(schema.customers, eq(schema.customers.id, schema.sales.customerId))
    .where(and(eq(schema.sales.tenantId, tenantId), betweenDays(schema.sales.createdAt, c.du, c.au)))
    .orderBy(desc(schema.sales.number))
    .limit(20000);
  const clientQ = norm(c.client);
  const q = norm(c.q);
  const annules = new Set(rows.map((r) => r.cancels).filter(Boolean) as string[]);
  return rows
    .map((r) => {
      const caisse = r.caisseCode ?? caisses.find((x) => x.label === r.extra.caisse)?.code ?? "";
      return { ...r, caisse, etab: etabVente(s, r.extra, caisse), annule: annules.has(r.id) };
    })
    .filter((r) => c.per.garde(r.etab))
    .filter((r) => !c.caisse || r.caisse === c.caisse)
    .filter((r) => !c.vendeur || r.sellerId === c.vendeur)
    .filter((r) => !clientQ || (clientQ === "-" ? !r.customerId : norm(`${r.customerCode ?? ""} ${r.customer ?? ""}`).includes(clientQ)))
    .filter((r) => !q || norm(`${r.number} ${refTicket({ number: r.number, caisse: r.caisseS, caisseNumber: r.caisseNumber })} ${r.customer ?? ""} ${r.seller ?? ""}`).includes(q));
}

/** Vrai quand un critère autre que la période et les établissements restreint la liste. */
export const criteresFins = (c: CriteresTickets) => !!(c.caisse || c.vendeur || c.client || c.q);

/** Tickets à retenir pour une synthèse (null = tous ceux de la période). */
export async function idsSelonCriteres(tenantId: string, s: TenantSettings, c: CriteresTickets): Promise<string[] | null> {
  if (!criteresFins(c) && c.per.autres && !c.per.choix.length) return null;
  return (await ticketsSelonCriteres(tenantId, s, c)).map((r) => r.id);
}
