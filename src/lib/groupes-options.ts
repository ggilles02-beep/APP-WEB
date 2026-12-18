/** Groupes d'options d'un article de restauration (cuisson, sauce, accompagnement…), choisis en caisse l'un après l'autre. */
export type GroupeOptions = { nom: string; obligatoire: boolean; multiple: boolean; choix: string[] };

/** Métiers de la bouche : seuls à proposer les groupes d'options. */
export const METIERS_BOUCHE = ["restauration"];
export const estMetierBouche = (metier: string) => METIERS_BOUCHE.includes(metier);

export function lireGroupes(raw: unknown): GroupeOptions[] {
  let v: unknown = raw;
  if (typeof raw === "string") { try { v = JSON.parse(raw); } catch { return []; } }
  if (!Array.isArray(v)) return [];
  return v.flatMap((g) => {
    if (!g || typeof g !== "object") return [];
    const o = g as Record<string, unknown>;
    const nom = String(o.nom ?? "").trim().slice(0, 40);
    const choix = (Array.isArray(o.choix) ? o.choix : []).map((c) => String(c).trim().slice(0, 40)).filter(Boolean).slice(0, 30);
    return nom && choix.length ? [{ nom, obligatoire: o.obligatoire !== false && !!o.obligatoire, multiple: !!o.multiple, choix }] : [];
  }).slice(0, 8);
}

export const texteChoix = (g: GroupeOptions, choisis: string[]) => `${g.nom} : ${choisis.join(", ")}`;
