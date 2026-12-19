import "server-only";
import { etablissementsFor } from "@/lib/societe";
import type { TenantSettings } from "@/lib/metiers";
import { depotsInfo } from "@/lib/transferts";

/**
 * Établissements dont on peut voir ou faire les inventaires (GYL 12 déc.) : sans le droit « stockAutres », seulement le sien ;
 * avec, ceux dont le stock est visible (le gérant voit tout). `mien` = établissement de travail (préférence), sinon le premier ouvert.
 */
export function etablissementsInventaire(s: TenantSettings, opts: { gerant: boolean; autres: boolean; pref: string | null }) {
  const ouverts = etablissementsFor(s).etablissements.filter((e) => !e.closed);
  const mien = ouverts.find((e) => e.code === opts.pref)?.code ?? ouverts[0]?.code ?? "E01";
  const liste = opts.autres ? ouverts.filter((e) => e.code === mien || opts.gerant || e.profile?.stockVisible !== "non") : ouverts.filter((e) => e.code === mien);
  return { mien, liste };
}
/** Codes des dépôts d'un établissement. */
export const depotsDeEtab = (s: TenantSettings, etab: string) => depotsInfo(s).filter((d) => d.etablissement === etab).map((d) => d.code);
