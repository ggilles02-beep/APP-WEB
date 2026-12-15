// Périmètre des écrans de Vente détail (GYL 10 déc.) : un, plusieurs ou tous les établissements,
// limité à l'établissement de travail sans le droit « ventes des autres établissements ».
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { lirePreference } from "@/app/app/preferences-actions";
import { caissesFor, type TenantSettings } from "./metiers";
import { etablissementsFor } from "./societe";
import { betweenDays } from "./periode";
import { etabVente } from "./ventes-etab";
import type { Droits } from "./droits";

export type Perimetre = {
  etablissements: { code: string; name: string }[];
  /** Établissements que l'utilisateur peut voir. */
  visibles: { code: string; name: string }[];
  /** Établissements choisis ; vide = tous les visibles. */
  choix: string[];
  autres: boolean;
  /** Valeur du paramètre etab à reprendre dans les liens. */
  param: string;
  garde: (etab: string) => boolean;
  /** Caisses proposées et caisse choisie (code ; vide = toutes) : un magasin peut en avoir plusieurs (GYL 15 déc.). */
  caisses: { code: string; label: string }[];
  caisse: string;
};

export async function perimetreVentes(s: TenantSettings, d: Droits, etabParam?: string, caisseParam?: string): Promise<Perimetre> {
  const { etablissements } = etablissementsFor(s);
  const autres = d.gerant || d.action("ventesAutres");
  const pref = (await lirePreference("etablissement")) as string | null;
  const mien = etablissements.find((e) => e.code === pref)?.code ?? etablissements[0]?.code ?? "E01";
  const visibles = autres ? etablissements : etablissements.filter((e) => e.code === mien);
  const demande = (etabParam ?? "").split(",").map((x) => x.trim()).filter((c) => visibles.some((e) => e.code === c));
  const choix = autres ? (demande.length === visibles.length ? [] : demande) : [mien];
  const connu = (c: string) => etablissements.some((e) => e.code === c);
  const garde = (etab: string) => (choix.length ? choix.includes(etab) : visibles.some((e) => e.code === etab) || (autres && !connu(etab)));
  const caisses = caissesFor(s).map((c) => ({ code: c.code, label: c.label }));
  const caisse = caisses.some((c) => c.code === caisseParam) ? caisseParam! : "";
  return { etablissements, visibles, choix, autres, param: autres ? choix.join(",") : "", garde, caisses, caisse };
}

/** Tickets de la période dans le périmètre (null = pas de restriction : tous les établissements). */
export async function ticketsDuPerimetre(tenantId: string, s: TenantSettings, p: Perimetre, du: string, au: string): Promise<string[] | null> {
  if (p.autres && !p.choix.length && !p.caisse) return null;
  const caisses = caissesFor(s);
  const rows = await db
    .select({ id: schema.sales.id, extra: schema.sales.extra, caisseCode: schema.days.caisseCode })
    .from(schema.sales)
    .leftJoin(schema.days, eq(schema.days.id, schema.sales.dayId))
    .where(and(eq(schema.sales.tenantId, tenantId), betweenDays(schema.sales.createdAt, du, au)));
  return rows
    .filter((r) => {
      const caisse = r.caisseCode ?? caisses.find((c) => c.label === r.extra.caisse)?.code ?? "";
      return p.garde(etabVente(s, r.extra, caisse)) && (!p.caisse || caisse === p.caisse);
    })
    .map((r) => r.id);
}
