import "server-only";
import { currentPoste } from "@/lib/poste";
import { caissesFor, type CaissePrefs, type TenantSettings } from "@/lib/metiers";

/** Valeur d'un réglage de la caisse du poste en cours (ou de la première caisse). */
export async function poste_<T>(s: TenantSettings, lire: (p: CaissePrefs) => T): Promise<T | undefined> {
  const poste = await currentPoste(s);
  const c = caissesFor(s).find((x) => x.code === poste?.caisseCode) ?? caissesFor(s)[0];
  return c ? lire(c.prefs) : undefined;
}
