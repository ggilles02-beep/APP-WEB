// Partie sans base de données du critère « dimensions » (utilisable côté navigateur).
export type DimInfo = { masque: string; dimVals: Record<number, string> };
export type DimOpts = { actif: boolean; noms: string[]; nb: number; masques: { code: string; label: string; dims: number[] }[]; vals: Record<number, string[]> };
export type DimCrit = Record<string, string | undefined>;

export const hasDimCrit = (c: DimCrit) => !!c.masque || Object.entries(c).some(([k, v]) => /^dim\d$/.test(k) && v);

/** Vrai si l'article répond au masque et aux valeurs demandées (dim1 = taille M, dim2 = Noir…). */
export function matchDims(info: DimInfo | undefined, c: DimCrit) {
  if (c.masque && info?.masque !== c.masque) return false;
  for (const [k, v] of Object.entries(c)) if (/^dim\d$/.test(k) && v && info?.dimVals[Number(k.slice(3))] !== v) return false;
  return true;
}

/** Critère lu dans les paramètres d'une page (masque, dim1…dim6). */
export function dimCritFrom(sp: Record<string, string | string[] | undefined>): DimCrit {
  const c: DimCrit = {};
  for (const k of ["masque", "dim1", "dim2", "dim3", "dim4", "dim5", "dim6"]) { const v = sp[k]; if (typeof v === "string" && v) c[k] = v; }
  return c;
}
