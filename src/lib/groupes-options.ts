/** Groupes d'options d'un article de restauration (cuisson, sauce, accompagnement…), choisis en caisse l'un après l'autre. */
export type Choix = { nom: string; supp: number };
/** min = nombre minimal de choix (0 = facultatif), max = nombre maximal (1 = un seul choix). */
export type GroupeOptions = { nom: string; min: number; max: number; choix: Choix[]; partage?: boolean;
  /** Poste (donc imprimante) où s'impriment les choix du groupe ; absent = poste de l'article. */
  poste?: "Cuisine" | "Bar";
  /** Temps d'une formule (1 = entrée, 2 = plat, 3 = dessert…) : le groupe part en cuisine avec son service. Absent = part avec la commande. */
  temps?: number };

/** Métiers de la bouche : seuls à proposer les groupes d'options. */
export const METIERS_BOUCHE = ["restauration"];
export const estMetierBouche = (metier: string) => METIERS_BOUCHE.includes(metier);

const RE_SUPP = /^(.*?)\s*\+\s*(\d+(?:[.,]\d{1,2})?)\s*€?$/;
/** « Saignant, Poivre +1,50 » → choix avec supplément éventuel (centimes). */
export function lireChoix(texte: string): Choix[] {
  return texte.split(/,(?!\d)/).map((c) => c.trim()).filter(Boolean).slice(0, 30).map((c) => {
    const m = RE_SUPP.exec(c);
    return m && m[1] ? { nom: m[1].trim().slice(0, 40), supp: Math.round(Number(m[2].replace(",", ".")) * 100) } : { nom: c.slice(0, 40), supp: 0 };
  });
}
export const texteDesChoix = (choix: Choix[]) => choix.map((c) => (c.supp ? `${c.nom} +${(c.supp / 100).toFixed(2).replace(".", ",")}` : c.nom)).join(", ");

function normaliser(o: Record<string, unknown>): GroupeOptions | null {
  const nom = String(o.nom ?? "").trim().slice(0, 40);
  const brut = Array.isArray(o.choix) ? o.choix : [];
  const choix = brut.map((c) => (typeof c === "string" ? { nom: c.trim().slice(0, 40), supp: 0 } : { nom: String((c as Choix)?.nom ?? "").trim().slice(0, 40), supp: Math.max(0, Math.round(Number((c as Choix)?.supp) || 0)) })).filter((c) => c.nom).slice(0, 30);
  if (!nom || !choix.length) return null;
  // Anciennes données : obligatoire / multiple.
  const max0 = o.max !== undefined ? Number(o.max) : o.multiple ? choix.length : 1;
  const min0 = o.min !== undefined ? Number(o.min) : o.obligatoire ? 1 : 0;
  const max = Math.max(1, Math.min(choix.length, Math.round(max0) || 1));
  const min = Math.max(0, Math.min(max, Math.round(min0) || 0));
  const poste = o.poste === "Cuisine" || o.poste === "Bar" ? o.poste : undefined;
  const t = Math.round(Number(o.temps));
  const temps = t >= 1 && t <= 4 ? t : undefined;
  return { nom, min, max, choix, ...(poste ? { poste } : {}), ...(temps ? { temps } : {}) };
}

/** Groupes partagés de la société (Administration > Articles) : une ligne par groupe « Nom : choix, choix +1,50 ; facultatif ; plusieurs ». */
export function lirePartages(texte: unknown): GroupeOptions[] {
  return String(texte ?? "").split("\n").flatMap((ligne) => {
    const [tete, ...opts] = ligne.split(";");
    const i = tete.indexOf(":");
    if (i < 1) return [];
    const mots = opts.join(" ").toLowerCase();
    const nb = (re: RegExp) => { const m = re.exec(mots); return m ? Number(m[1]) : undefined; };
    const exact = nb(/choix\s*(\d+)/);
    const choix = lireChoix(tete.slice(i + 1));
    const max = exact ?? nb(/max\s*(\d+)/) ?? (/plusieurs/.test(mots) ? choix.length : 1);
    const min = exact ?? nb(/min\s*(\d+)/) ?? (/facultatif/.test(mots) ? 0 : 1);
    const poste = /\bbar\b/.test(mots) ? "Bar" : /cuisine/.test(mots) ? "Cuisine" : undefined;
    const temps = nb(/temps\s*(\d)/);
    const g = normaliser({ nom: tete.slice(0, i), choix, min, max, poste, temps });
    return g ? [{ ...g, partage: true }] : [];
  });
}

/** Groupes d'un article : propres (JSON) ou renvoyés à un groupe partagé par son nom. */
export function lireGroupes(raw: unknown, partages: GroupeOptions[] = []): GroupeOptions[] {
  let v: unknown = raw;
  if (typeof raw === "string") { try { v = JSON.parse(raw); } catch { return []; } }
  if (!Array.isArray(v)) return [];
  return v.flatMap((g) => {
    if (!g || typeof g !== "object") return [];
    const o = g as Record<string, unknown>;
    if (typeof o.partage === "string") { const p = partages.find((x) => x.nom.toLowerCase() === o.partage!.toString().toLowerCase()); return p ? [p] : []; }
    const n = normaliser(o);
    return n ? [n] : [];
  }).slice(0, 8);
}

/** Enregistrement d'un article : groupes propres normalisés + renvois « partage » conservés. */
export function nettoyerGroupes(raw: unknown): (GroupeOptions | { partage: string })[] {
  let v: unknown = raw;
  if (typeof raw === "string") { try { v = JSON.parse(raw); } catch { return []; } }
  if (!Array.isArray(v)) return [];
  return v.flatMap((g): (GroupeOptions | { partage: string })[] => {
    if (!g || typeof g !== "object") return [];
    const o = g as Record<string, unknown>;
    if (typeof o.partage === "string" && o.partage.trim()) return [{ partage: o.partage.trim().slice(0, 40) }];
    const n = normaliser(o);
    return n ? [n] : [];
  }).slice(0, 8);
}

/** Supplément maximal possible pour un article (contrôle serveur). */
export const supplementMax = (gs: GroupeOptions[]) => gs.reduce((s, g) => s + g.choix.map((c) => c.supp).sort((a, b) => b - a).slice(0, g.max).reduce((a, b) => a + b, 0), 0);
/** Libellé du nombre de choix : « 1 choix », « 2 choix », « 1 à 3 choix », « jusqu'à 3 choix ». */
export const libelleNb = (g: GroupeOptions) => (g.min === g.max ? `${g.max} choix` : g.min === 0 ? `jusqu'à ${g.max} choix` : `${g.min} à ${g.max} choix`);
import { soc } from "./societe";
import type { TenantSettings } from "./metiers";
export const partagesDe = (settings: TenantSettings) => lirePartages(soc(settings, "articles", "groupesPartages"));
