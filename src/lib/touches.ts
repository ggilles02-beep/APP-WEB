import type { PosLayout } from "@/lib/metiers";

/** Clé des touches d'une catégorie (« tout » pour la page sans catégorie). */
export const cleTouches = (cat: string | null | undefined) => cat || "tout";

/**
 * Touches d'articles affichées pour une catégorie (GYL 10 déc.) : d'abord l'ordre choisi dans le paramétrage
 * (null = touche vide), puis les articles de la catégorie pas encore placés (création automatique), sauf ceux retirés.
 */
export function touchesDe<P extends { id: string }>(layout: Pick<PosLayout, "touches">, cat: string | null | undefined, defauts: P[], tous: P[]): (P | null)[] {
  const conf = layout.touches?.[cleTouches(cat)];
  if (!conf) return defauts;
  const parId = new Map(tous.map((p) => [p.id, p]));
  const vus = new Set<string>();
  const out: (P | null)[] = [];
  for (const id of conf.ordre) {
    if (id === null) { out.push(null); continue; }
    const p = parId.get(id);
    if (p && !vus.has(id)) { vus.add(id); out.push(p); }
  }
  const masques = new Set(conf.masques ?? []);
  for (const p of defauts) if (!vus.has(p.id) && !masques.has(p.id)) out.push(p);
  while (out.length && out[out.length - 1] === null) out.pop();
  return out;
}

/** Lecture sûre des touches envoyées par le formulaire. */
export function lireTouches(v: unknown): Record<string, { ordre: (string | null)[]; masques?: string[] }> {
  const out: Record<string, { ordre: (string | null)[]; masques?: string[] }> = {};
  if (!v || typeof v !== "object") return out;
  const id = (x: unknown) => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x);
  for (const [k, c] of Object.entries(v as Record<string, unknown>).slice(0, 200)) {
    if (k !== "tout" && !id(k)) continue;
    const o = (c ?? {}) as Record<string, unknown>;
    const ordre = (Array.isArray(o.ordre) ? o.ordre : []).slice(0, 400).map((x) => (id(x) ? (x as string) : null));
    const masques = (Array.isArray(o.masques) ? o.masques : []).filter(id).slice(0, 400) as string[];
    out[k] = { ordre, ...(masques.length ? { masques } : {}) };
  }
  return out;
}

/** Nouvelle configuration des touches d'une page : ordre donné (null = touche vide), articles à retirer ou à remettre. */
export function ecrireTouches(
  touches: Record<string, { ordre: (string | null)[]; masques?: string[] }>, k: string,
  l: ({ id: string } | null)[], masquer: string[] = [], demasquer: string[] = [],
) {
  const m = new Set([...(touches[k]?.masques ?? []), ...masquer]);
  for (const id of demasquer) m.delete(id);
  return { ...touches, [k]: { ordre: l.map((p) => p?.id ?? null), masques: [...m] } };
}
