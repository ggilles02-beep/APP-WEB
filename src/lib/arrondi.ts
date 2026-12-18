import { reglage } from "./reglages-caisse";
import type { CaissePrefs } from "./metiers";
/** Arrondi des espèces (fiche caisse > Remises > Arrondi) : seule la part payée en espèces est arrondie, jamais la carte ni les titres.
 *  Les lignes, la TVA et le total du ticket (donc l'empreinte NF525) restent exacts ; l'écart est gardé à part (extra.arrondi, en centimes). */
export const pasArrondi = (v: unknown): number => { const n = Number(v); return n === 5 || n === 10 || n === 100 ? n : 0; };
/** Écart (en centimes, + ou −) pour arrondir au pas le reste dû en espèces. */
export const arrondiSur = (resteCents: number, pas: number): number => (pas > 0 && resteCents > 0 ? Math.round(resteCents / pas) * pas - resteCents : 0);
export const libelleArrondi = (c: number) => `${c > 0 ? "+" : "−"}${(Math.abs(c) / 100).toFixed(2).replace(".", ",")} €`;

/** Pas d'arrondi d'une caisse : 0 tant que l'interrupteur « Arrondi des espèces » (fiche caisse) est éteint. */
export const pasCaisse = (prefs: CaissePrefs | undefined): number => (reglage<boolean>(prefs, "arrondiActif") === true ? pasArrondi(reglage<string>(prefs, "arrondi")) : 0);
