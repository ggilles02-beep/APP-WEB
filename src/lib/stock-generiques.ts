// Affichage des listes de stock : tous les articles, génériques seulement (stock cumulé de leurs articles dimensionnés) ou dimensionnés seulement.
export const AFFICHAGES = [
  { v: "tous", label: "Tous" },
  { v: "generiques", label: "Génériques seulement" },
  { v: "dimensionnes", label: "Dimensionnés seulement" },
] as const;
export type Affichage = (typeof AFFICHAGES)[number]["v"];
export const estAffichage = (v: unknown): v is Affichage => AFFICHAGES.some((a) => a.v === v);

/**
 * Regroupe les lignes d'articles dimensionnés sous leur générique (une ligne par générique, quantités et valeurs cumulées).
 * `parentDe` donne le générique d'un article (undefined pour un article simple, qui reste tel quel) ; `fusion` construit la ligne cumulée.
 */
export function regrouperParGenerique<T extends { id: string }>(lignes: T[], parentDe: (id: string) => string | undefined, fusion: (parentId: string, enfants: T[]) => T): T[] {
  const groupes = new Map<string, T[]>();
  const out: (T | string)[] = [];
  for (const l of lignes) {
    const pid = parentDe(l.id);
    if (!pid) { out.push(l); continue; }
    if (!groupes.has(pid)) { groupes.set(pid, []); out.push(pid); }
    groupes.get(pid)!.push(l);
  }
  return out.map((x) => (typeof x === "string" ? fusion(x, groupes.get(x)!) : x));
}

// ---- Affichage par cases à cocher (GYL 12 déc.) : articles simples, génériques (ligne cumulée), dimensionnés (une ligne par déclinaison) ----
export type SelAff = { simples: boolean; generiques: boolean; dimensionnes: boolean };
export const CASES_AFF: { k: keyof SelAff; label: string }[] = [
  { k: "simples", label: "Articles simples" },
  { k: "generiques", label: "Articles génériques" },
  { k: "dimensionnes", label: "Articles dimensionnés" },
];
const DEFAUT_AFF: SelAff = { simples: true, generiques: false, dimensionnes: true };
/** Sélection lue dans l'adresse (cases « af », repère « affm »), sinon celle mémorisée (anciennes valeurs tous/generiques/dimensionnes comprises), sinon simples + dimensionnés. */
export function lireSelAff(sp: Record<string, string | string[] | undefined>, stocke: string[] | undefined): { sel: SelAff; aChange: boolean; valeurs: string[] } {
  if (sp.affm !== undefined) {
    const l = ([] as string[]).concat((sp.af as string[] | string | undefined) ?? []);
    const sel = { simples: l.includes("simples"), generiques: l.includes("generiques"), dimensionnes: l.includes("dimensionnes") };
    return { sel, aChange: true, valeurs: CASES_AFF.filter((c) => sel[c.k]).map((c) => c.k) };
  }
  if (typeof sp.aff === "string" && estAffichage(sp.aff)) stocke = [sp.aff];
  let sel = DEFAUT_AFF;
  if (stocke?.length) {
    if (stocke.length === 1 && estAffichage(stocke[0])) sel = stocke[0] === "generiques" ? { simples: true, generiques: true, dimensionnes: false } : stocke[0] === "dimensionnes" ? { simples: false, generiques: false, dimensionnes: true } : DEFAUT_AFF;
    else sel = { simples: stocke.includes("simples"), generiques: stocke.includes("generiques"), dimensionnes: stocke.includes("dimensionnes") };
  }
  return { sel, aChange: false, valeurs: CASES_AFF.filter((c) => sel[c.k]).map((c) => c.k) };
}
/** Mode unique pour les écrans à lignes de mouvements (un mouvement porte toujours sur un article précis). */
export const modeAff = (s: SelAff): Affichage => (s.generiques && !s.dimensionnes ? "generiques" : s.dimensionnes && !s.generiques && !s.simples ? "dimensionnes" : "tous");

/**
 * Compose les lignes selon les cases : simples inchangés, dimensionnés en détail, génériques en une ligne cumulée (placée avant ses déclinaisons si elles sont aussi affichées).
 * `parentDe` donne le générique d'une déclinaison ; `fusion` construit la ligne cumulée (appelée seulement si « génériques » est coché).
 */
export function composer<T extends { id: string }>(lignes: T[], sel: SelAff, parentDe: (id: string) => string | undefined, fusion: (parentId: string, enfants: T[]) => T): T[] {
  const groupes = new Map<string, T[]>();
  const ordre: (T | string)[] = [];
  for (const l of lignes) {
    const pid = parentDe(l.id);
    if (!pid) { if (sel.simples) ordre.push(l); continue; }
    if (!groupes.has(pid)) { groupes.set(pid, []); ordre.push(pid); }
    groupes.get(pid)!.push(l);
  }
  return ordre.flatMap((x) => {
    if (typeof x !== "string") return [x];
    const kids = groupes.get(x)!;
    return [...(sel.generiques ? [fusion(x, kids)] : []), ...(sel.dimensionnes ? kids : [])];
  });
}
