// Établissement d'une vente (GYL 10 déc. : tickets de tous les magasins, ventes par établissement).
import { caissesFor, type TenantSettings } from "./metiers";
import { etablissementsFor } from "./societe";
import { etablissementDeCaisse } from "./depots-caisse";

/** Établissement enregistré sur le ticket, sinon celui du dépôt ou de la caisse de la journée (anciens tickets). */
export function etabVente(s: TenantSettings, extra: Record<string, string>, caisseCode: string | null | undefined): string {
  if (extra.etablissement) return extra.etablissement;
  const { etablissements, depots } = etablissementsFor(s);
  if (extra.depot) {
    const d = depots.find((x) => x.code === extra.depot || x.name === extra.depot);
    if (d?.etablissement) return d.etablissement;
  }
  const c = caisseCode ? caissesFor(s).find((x) => x.code === caisseCode) : undefined;
  if (c) return etablissementDeCaisse(s, c);
  return etablissements[0]?.code ?? "E01";
}
