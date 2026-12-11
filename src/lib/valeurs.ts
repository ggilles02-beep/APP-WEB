// Listes de valeurs (grilles, listes de choix) : code, libellé, actif, dans l'ordre d'affichage.
export type ValueItem = { code: string; label: string; active: boolean };

/** « 001 - Femme », « 001;Femme » ou « Femme » → code et libellé. */
export function splitValue(v: string): { code: string; label: string } {
  const m = v.match(/^\s*([^;\t]+?)\s*(?: - |;|\t)\s*(.+)$/);
  return m ? { code: m[1].trim(), label: m[2].trim() } : { code: "", label: v.trim() };
}
export const joinValue = (x: { code: string; label: string }) => (x.code ? `${x.code} - ${x.label}` : x.label);
/** Valeurs proposées (actives) d'une liste « code - libellé ». */
export const activeStrings = (items: ValueItem[]) => items.filter((x) => x.active).map(joinValue);
export const itemsFromStrings = (vals: string[]): ValueItem[] => vals.map((v) => ({ ...splitValue(v), active: true }));

/** Lecture côté serveur de ce qu'envoie le tableau de valeurs. */
export function readValues(f: FormData, name: string, max = 300): ValueItem[] {
  const codes = f.getAll(`${name}__code`).map(String);
  const labels = f.getAll(`${name}__label`).map(String);
  const act = f.getAll(`${name}__active`).map(String);
  const seen = new Set<string>();
  return labels
    .map((l, i) => ({ code: (codes[i] ?? "").trim().slice(0, 16), label: l.trim().slice(0, 60), active: act[i] !== "0" }))
    .filter((x) => x.label && !seen.has(x.label.toLowerCase()) && seen.add(x.label.toLowerCase()))
    .slice(0, max);
}
