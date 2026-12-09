// Pied de pièce (GYL, 9 déc. : « pied de la grille de saisie ») : calcul partagé navigateur / serveur.
import type { Pied, PiedFrais } from "@/db/schema";
export type { Pied, PiedFrais };

export const CLES_FRAIS = ["frais", "taxes", "eco"] as const;
export type CleFrais = (typeof CLES_FRAIS)[number];

/** Montant d'un frais : fixe, ou pourcentage du HT après remise. */
const montant = (f: PiedFrais | undefined, base: number) => (!f ? 0 : f.pct ? Math.round((base * f.pct) / 100) : Math.max(0, f.montantCents ?? 0));

/**
 * Bases HT par taux de TVA (centimes, taux en centièmes de %) → totaux du pied :
 * remise globale répartie sur chaque taux, port et frais ajoutés à leur taux (ou hors TVA), acompte déduit du net à payer.
 */
export function calculPied(bases: [number, number][], pied: Pied = {}) {
  const brut = bases.reduce((a, [, b]) => a + b, 0);
  const pct = Math.min(100, Math.max(0, pied.remisePct ?? 0));
  const par = new Map<number, number>();
  for (const [taux, b] of bases) par.set(taux, (par.get(taux) ?? 0) + Math.round(b * (1 - pct / 100)));
  const apresRemise = [...par.values()].reduce((a, b) => a + b, 0);
  let horsTva = 0;
  const ajoute = (cents: number, tva: number) => { if (!cents) return; if (tva < 0) horsTva += cents; else par.set(tva, (par.get(tva) ?? 0) + cents); };
  const port = pied.portPct ? Math.round((apresRemise * pied.portPct) / 100) : Math.max(0, pied.portCents ?? 0);
  ajoute(port, pied.portTva ?? 2000);
  const frais: Record<CleFrais, number> = { frais: 0, taxes: 0, eco: 0 };
  for (const k of CLES_FRAIS) { const f = pied.frais?.[k]; frais[k] = montant(f, apresRemise); ajoute(frais[k], f?.tva ?? 2000); }
  const parTaux = [...par.entries()].sort((a, b) => a[0] - b[0]).map(([taux, base]) => ({ taux, base, tva: Math.round((base * taux) / 10000) }));
  const htNet = parTaux.reduce((a, t) => a + t.base, 0) + horsTva;
  const tva = parTaux.reduce((a, t) => a + t.tva, 0);
  const ttc = htNet + tva;
  const acompte = Math.max(0, pied.acompteCents ?? 0);
  return { brut, remiseCents: Math.round(brut * pct / 100), apresRemise, port, frais, horsTva, htNet, tva, ttc, acompte, net: ttc - acompte, parTaux };
}

/** Lecture des champs du pied dans un formulaire. */
export function lirePied(f: FormData): Pied {
  const num = (k: string) => { const x = Number(String(f.get(k) ?? "").replace(",", ".").replace(/\s/g, "")); return Number.isFinite(x) ? x : 0; };
  const p: Pied = {};
  const r = Math.min(100, Math.max(0, num("pied_remise"))); if (r) p.remisePct = Math.round(r * 100) / 100;
  const enPct = (k: string) => String(f.get(`${k}_mode`) ?? "") === "pourcent";
  if (enPct("pied_port")) { const x = num("pied_port"); if (x > 0) { p.portPct = Math.round(x * 100) / 100; p.portTva = Math.round(num("pied_port_tva")); } }
  else { const port = Math.round(num("pied_port") * 100); if (port > 0) { p.portCents = port; p.portTva = Math.round(num("pied_port_tva")) || 0; } }
  for (const k of CLES_FRAIS) {
    const x = num(`pied_${k}`);
    if (x <= 0) continue;
    const tva = f.get(`pied_${k}_tva`) == null ? 2000 : Math.round(num(`pied_${k}_tva`));
    (p.frais ??= {})[k] = enPct(`pied_${k}`) ? { pct: Math.round(x * 100) / 100, tva } : { montantCents: Math.round(x * 100), tva };
  }
  const ac = Math.round(num("pied_acompte") * 100); if (ac > 0) p.acompteCents = ac;
  return p;
}
