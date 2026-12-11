import { eur, fmt } from "./previsionnel";

/** Classe de couleur d'un taux d'atteinte (vert ≥ 100 %, orange ≥ 90 %, rouge en dessous ; inversé pour les coûts). */
export function couleur(pct: number | null, inverse = false) {
  if (pct === null) return "";
  const p = inverse ? 200 - pct : pct;
  return p >= 100 ? "prev-ok" : p >= 90 ? "prev-moyen" : "prev-ko";
}
export const pctTxt = (p: number | null) => (p === null ? "—" : `${p.toFixed(0)} %`);
export const ecartTxt = (indic: string, r: number, o: number) => (o || r ? `${r - o >= 0 ? "+" : ""}${fmt(indic, r - o)}` : "—");
export { eur, fmt };
