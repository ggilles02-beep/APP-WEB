import "server-only";
import { caissesFor } from "./metiers";
import type { TenantSettings } from "./metiers";
import { currentPoste } from "./poste";
import { depotsInfo } from "./transferts";
import { etabTravail } from "./transferts-demande";

/**
 * Périmètre d'un inventaire fait depuis la caisse : le dépôt et le magasin de la caisse liée à cet appareil (jamais un autre).
 * Le dépôt de la caisse est repéré par son code ou son nom ; à défaut, le dépôt principal de l'établissement de travail.
 */
export async function perimetreCaisse(settings: TenantSettings, prefEtab: string | null) {
  const poste = await currentPoste(settings);
  const caisse = poste ? caissesFor(settings).find((c) => c.code === poste.caisseCode) : undefined;
  const depots = depotsInfo(settings).filter((d) => !d.ferme);
  const voulu = (caisse?.depot ?? "").trim().toLowerCase();
  const dep = voulu ? depots.find((d) => d.code.toLowerCase() === voulu || d.name.toLowerCase() === voulu) : undefined;
  if (dep) return { etab: dep.etablissement, etabName: dep.etabName, depot: dep.code, caisse: caisse?.code ?? "" };
  const etab = etabTravail(settings, prefEtab);
  const siens = depots.filter((d) => d.etablissement === etab);
  const d0 = siens.find((d) => d.principal) ?? siens[0];
  return { etab, etabName: d0?.etabName ?? etab, depot: d0?.code ?? "", caisse: caisse?.code ?? "" };
}
