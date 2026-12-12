import "server-only";
import { and, eq, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { logEvent } from "@/lib/events";
import { PERIODES, ajouterMois, estPeriode } from "@/lib/abonnements";
import { creerDoc, aujourdhui, plusJours } from "@/lib/negoce-serveur";

const frPeriode = (d: string) => d.split("-").reverse().join("/");

/** Crée les factures dues (une par échéance échue, rattrapage compris) ; chaque échéance n'est facturée qu'une fois. */
export async function genererEcheances(tenantId: string, user: { id: string; name: string }, jusquA = aujourdhui(), seulement?: string) {
  const abos = await db.query.abonnements.findMany({
    where: and(eq(schema.abonnements.tenantId, tenantId), eq(schema.abonnements.statut, "actif"), lte(schema.abonnements.prochaine, jusquA), ...(seulement ? [eq(schema.abonnements.id, seulement)] : [])),
  });
  const cree: { abonnementId: string; docId: string; periode: string }[] = [];
  for (const a of abos) {
    let prochaine = a.prochaine, nb = a.nbFactures, dernier = a.dernier, statut = a.statut;
    const mois = estPeriode(a.periodicite) ? PERIODES[a.periodicite].mois : 1;
    for (let i = 0; i < 36 && prochaine <= jusquA; i++) {
      if (a.dateFin && prochaine > a.dateFin) { statut = "termine"; break; }
      const [claim] = await db.insert(schema.abonnementEcheances).values({ tenantId, abonnementId: a.id, periode: prochaine }).onConflictDoNothing().returning({ id: schema.abonnementEcheances.id });
      if (claim && a.lines.length) {
        const d = await creerDoc({
          tenantId, user, type: "facture", customerId: a.customerId, customerName: a.customerName, date: prochaine, dueDate: plusJours(prochaine, a.delaiJours),
          lines: a.lines, stock: true, note: `Abonnement ${a.label ? a.label + " · " : ""}échéance du ${frPeriode(prochaine)}`,
        });
        await db.update(schema.abonnementEcheances).set({ docId: d.id }).where(eq(schema.abonnementEcheances.id, claim.id));
        cree.push({ abonnementId: a.id, docId: d.id, periode: prochaine });
        nb++; dernier = prochaine;
      }
      prochaine = ajouterMois(prochaine, mois, a.jour);
    }
    if (a.dateFin && prochaine > a.dateFin) statut = "termine";
    await db.update(schema.abonnements).set({ prochaine, nbFactures: nb, dernier, statut, updatedAt: new Date() }).where(eq(schema.abonnements.id, a.id));
  }
  if (cree.length) await logEvent({ tenantId, userId: user.id, userName: user.name, type: "parametres", message: `Abonnements : ${cree.length} facture(s) générée(s)` });
  return cree;
}

