import "server-only";
import { etablissementsFor } from "./societe";
import type { TenantSettings } from "./metiers";
import { depotsInfo } from "./transferts";

/** Établissement de travail : la préférence de l'utilisateur, sinon le premier établissement ouvert. */
export function etabTravail(s: TenantSettings, pref: string | null) {
  const ouverts = etablissementsFor(s).etablissements.filter((e) => !e.closed);
  return ouverts.find((e) => e.code === pref)?.code ?? ouverts[0]?.code ?? "E01";
}
/** Dépôts auxquels un magasin peut demander des articles : ceux des autres établissements dont le stock est visible (le dépôt central l'est toujours). Le gérant voit tout. */
export function fournisseursDemande(s: TenantSettings, mien: string, gerant: boolean) {
  return depotsInfo(s).filter((d) => !d.ferme && d.etablissement !== mien && (gerant || d.central || d.visible));
}
/** Qui traite une demande : le gérant, ou un utilisateur travaillant dans l'établissement du dépôt qui expédie. */
export const peutTraiter = (s: TenantSettings, depotFrom: string, mien: string, gerant: boolean) =>
  gerant || depotsInfo(s).find((d) => d.code === depotFrom)?.etablissement === mien;
