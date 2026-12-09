// Pied de pièce (GYL, 9 déc. : « pied de la grille de saisie ») : calcul partagé navigateur / serveur.
import type { Pied } from "@/db/schema";
export type { Pied };

/**
 * Bases HT par taux de TVA (centimes, taux en centièmes de %) → totaux du pied :
 * remise globale répartie sur chaque taux, port HT ajouté à son taux, acompte déduit du net à payer.
 */
export function calculPied(bases: [number, number][], pied: Pied = {}) {
  const brut = bases.reduce((a, [, b]) => a + b, 0);
  const pct = Math.min(100, Math.max(0, pied.remisePct ?? 0));
  const par = new Map<number, number>();
  for (const [taux, b] of bases) par.set(taux, (par.get(taux) ?? 0) + Math.round(b * (1 - pct / 100)));
  const port = Math.max(0, pied.portCents ?? 0);
  if (port) par.set(pied.portTva ?? 2000, (par.get(pied.portTva ?? 2000) ?? 0) + port);
  const parTaux = [...par.entries()].sort((a, b) => a[0] - b[0]).map(([taux, base]) => ({ taux, base, tva: Math.round((base * taux) / 10000) }));
  const htNet = parTaux.reduce((a, t) => a + t.base, 0);
  const tva = parTaux.reduce((a, t) => a + t.tva, 0);
  const ttc = htNet + tva;
  const acompte = Math.max(0, pied.acompteCents ?? 0);
  return { brut, remiseCents: Math.round(brut * pct / 100), port, htNet, tva, ttc, acompte, net: ttc - acompte, parTaux };
}

/** Lecture des champs du pied dans un formulaire. */
export function lirePied(f: FormData): Pied {
  const num = (k: string) => { const x = Number(String(f.get(k) ?? "").replace(",", ".").replace(/\s/g, "")); return Number.isFinite(x) ? x : 0; };
  const p: Pied = {};
  const r = Math.min(100, Math.max(0, num("pied_remise"))); if (r) p.remisePct = Math.round(r * 100) / 100;
  const port = Math.round(num("pied_port") * 100); if (port > 0) { p.portCents = port; p.portTva = Math.round(num("pied_port_tva")) || 0; }
  const ac = Math.round(num("pied_acompte") * 100); if (ac > 0) p.acompteCents = ac;
  return p;
}
