import "server-only";
import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { vatPart } from "./money";
import { logEvent } from "./events";

// Clôtures périodiques NF525 (mensuelles et annuelles) avec grand total perpétuel. Elles s'AJOUTENT : elles ne modifient ni les tickets
// ni leur chaîne d'empreintes. Chaque clôture est chaînée à la précédente du même type (prev_hash -> hash) et ne se refait jamais.
const paris = (d: Date) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit" }).format(d).slice(0, 7); // AAAA-MM
export const moisCourant = () => paris(new Date());

export type Totaux = { byPayment: Record<string, number>; byVat: Record<string, { ht: number; tva: number; ttc: number }> };
type Vente = { id: string; total: number; mois: string };

async function ventesDuTenant(tenantId: string): Promise<Vente[]> {
  const rows = await db.select({ id: schema.sales.id, total: schema.sales.totalCents, at: schema.sales.createdAt }).from(schema.sales).where(eq(schema.sales.tenantId, tenantId)).orderBy(asc(schema.sales.createdAt));
  return rows.map((r) => ({ id: r.id, total: r.total, mois: paris(r.at) }));
}

async function totauxDe(ids: string[]): Promise<Totaux> {
  const byPayment: Totaux["byPayment"] = {}, byVat: Totaux["byVat"] = {};
  for (let i = 0; i < ids.length; i += 500) {
    const part = ids.slice(i, i + 500);
    for (const p of await db.select({ m: schema.payments.method, a: schema.payments.amountCents }).from(schema.payments).where(inArray(schema.payments.saleId, part))) byPayment[p.m] = (byPayment[p.m] ?? 0) + p.a;
    for (const l of await db.select({ r: schema.saleLines.vatRate, t: schema.saleLines.totalCents }).from(schema.saleLines).where(inArray(schema.saleLines.saleId, part))) {
      const k = String(l.r); byVat[k] ??= { ht: 0, tva: 0, ttc: 0 };
      const tva = vatPart(l.t, l.r); byVat[k].ttc += l.t; byVat[k].tva += tva; byVat[k].ht += l.t - tva;
    }
  }
  return { byPayment, byVat };
}

export type Ligne = { type: "mois" | "annee"; periode: string; nb: number; total: number; statut: "faite" | "ouvrable" | "bloquee" | "en_cours"; raison?: string; cloture?: typeof schema.cloturesPeriodiques.$inferSelect };

/** Périodes ayant des tickets, et leur état (faite, ouvrable, bloquée par une période antérieure non clôturée, en cours). */
export async function periodes(tenantId: string): Promise<{ lignes: Ligne[]; clotures: (typeof schema.cloturesPeriodiques.$inferSelect)[] }> {
  const ventes = await ventesDuTenant(tenantId);
  const clotures = await db.select().from(schema.cloturesPeriodiques).where(eq(schema.cloturesPeriodiques.tenantId, tenantId)).orderBy(desc(schema.cloturesPeriodiques.createdAt));
  const faite = new Map(clotures.map((c) => [`${c.type}:${c.periode}`, c]));
  const mois = [...new Set(ventes.map((v) => v.mois))].sort();
  const courant = moisCourant();
  const lignes: Ligne[] = [];
  let bloque = "";
  for (const m of mois) {
    const vs = ventes.filter((v) => v.mois === m);
    const c = faite.get(`mois:${m}`);
    const l: Ligne = { type: "mois", periode: m, nb: vs.length, total: vs.reduce((s, v) => s + v.total, 0), statut: c ? "faite" : m >= courant ? "en_cours" : bloque ? "bloquee" : "ouvrable", cloture: c };
    if (l.statut === "bloquee") l.raison = `Clôturer d'abord ${bloque}`;
    if (!c && m < courant && !bloque) bloque = m;
    lignes.push(l);
  }
  const annees = [...new Set(mois.map((m) => m.slice(0, 4)))].sort();
  for (const a of annees) {
    const lm = lignes.filter((l) => l.periode.startsWith(a));
    const c = faite.get(`annee:${a}`);
    const passee = a < courant.slice(0, 4);
    const tousFaits = lm.every((l) => l.statut === "faite");
    lignes.push({ type: "annee", periode: a, nb: lm.reduce((s, l) => s + l.nb, 0), total: lm.reduce((s, l) => s + l.total, 0), cloture: c,
      statut: c ? "faite" : !passee ? "en_cours" : tousFaits ? "ouvrable" : "bloquee", raison: !c && passee && !tousFaits ? "Clôturer d'abord tous les mois de l'année" : undefined });
  }
  return { lignes, clotures };
}

export async function cloturerPeriode(tenantId: string, user: { name: string }, type: "mois" | "annee", periode: string) {
  const { lignes } = await periodes(tenantId);
  const l = lignes.find((x) => x.type === type && x.periode === periode);
  if (!l) throw new Error("Aucun ticket sur cette période");
  if (l.statut === "faite") throw new Error("Période déjà clôturée : une clôture ne se refait pas");
  if (l.statut !== "ouvrable") throw new Error(l.raison ?? "Période pas encore terminée");
  const ventes = await ventesDuTenant(tenantId);
  const dans = ventes.filter((v) => (type === "mois" ? v.mois === periode : v.mois.startsWith(periode)));
  const finPeriode = type === "mois" ? periode : `${periode}-12`;
  const jusque = ventes.filter((v) => v.mois <= finPeriode);
  const totaux = await totauxDe(dans.map((v) => v.id));
  const ventesC = dans.filter((v) => v.total > 0).reduce((s, v) => s + v.total, 0);
  const annulC = dans.filter((v) => v.total < 0).reduce((s, v) => s + v.total, 0);
  const grand = jusque.reduce((s, v) => s + v.total, 0);
  await db.transaction(async (tx) => {
    const [prec] = await tx.select({ hash: schema.cloturesPeriodiques.hash }).from(schema.cloturesPeriodiques).where(and(eq(schema.cloturesPeriodiques.tenantId, tenantId), eq(schema.cloturesPeriodiques.type, type))).orderBy(desc(schema.cloturesPeriodiques.createdAt)).limit(1);
    const prev = prec?.hash ?? "";
    const corps = { prev, tenantId, type, periode, nb: dans.length, ventes: ventesC, annulations: annulC, total: ventesC + annulC, grand, totaux };
    const hash = createHash("sha256").update(JSON.stringify(corps)).digest("hex");
    await tx.insert(schema.cloturesPeriodiques).values({ tenantId, type, periode, nbTickets: dans.length, ventesCents: ventesC, annulationsCents: annulC, totalCents: ventesC + annulC, grandTotalCents: grand, totals: totaux, prevHash: prev, hash, createdBy: user.name });
  });
  await logEvent({ tenantId, userId: null, userName: user.name, type: "cloture", message: `Clôture ${type === "mois" ? "mensuelle" : "annuelle"} ${periode} : ${dans.length} ticket(s), grand total ${(grand / 100).toFixed(2).replace(".", ",")} €` });
}
