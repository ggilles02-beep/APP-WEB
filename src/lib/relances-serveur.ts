import "server-only";
import type { schema } from "@/db";
import type { TenantSettings } from "@/lib/metiers";
import { euros } from "@/lib/money";
import { joursRetard, lireModelesRelance, remplirRelance } from "@/lib/abonnements";
import { refDoc } from "@/lib/negoce";
import { aujourdhui } from "@/lib/negoce-serveur";

const fr = (d?: string | null) => (d ? d.split("-").reverse().join("/") : "");

/** Texte du courrier d'un niveau pour une facture : champs {client}, {numero}, {montant}, {retard}… remplis. */
export async function courrierRelance(tenant: { id: string; name: string; settings: TenantSettings }, d: typeof schema.salesDocs.$inferSelect, niveau: number, nbRelances: number) {
  const m = lireModelesRelance(tenant.settings.company?.relances)[niveau];
  const j = aujourdhui();
  const v = {
    client: d.customerName, numero: refDoc(d.type, d.number), date: fr(d.date), echeance: fr(d.dueDate ?? d.date), montant: euros(d.totalTtcCents),
    retard: String(joursRetard(d.dueDate ?? d.date, j)), societe: tenant.settings.shop?.legalName || tenant.name, relances: String(nbRelances),
  };
  return { objet: remplirRelance(m.objet, v), corps: remplirRelance(m.corps, v) };
}
