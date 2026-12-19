import { jourLocal } from "@/lib/fuseau";
// Fiche article : listes de valeurs, cases à cocher, calculs de prix et de marge.

export type ArticleProfile = Record<string, string | boolean | number | null | undefined>;

export const NATURES = ["Marchandise", "Matière première", "Service", "Prestation", "Frais", "Emballage", "Consigne"];
export const BARCODE_TYPES = ["EAN 13", "EAN 8", "UPC-A", "Code 128", "Code interne"];
export const UNITES_DEFAUT = ["Pièce", "Kg", "Litre", "Mètre", "Heure", "Lot"];

/** Cases de la fiche article. applied = réellement pris en compte par le logiciel aujourd'hui. */
export const CASES: { key: string; label: string; def: boolean; applied: boolean; hint?: string }[] = [
  { key: "tenuStock", label: "Tenu en stock", def: true, applied: true, hint: "Le stock de l'article est suivi." },
  { key: "escomptable", label: "Escomptable", def: true, applied: false },
  { key: "commissionnable", label: "Article commissionnable", def: false, applied: false },
  { key: "remisablePied", label: "Remisable en pied de ticket", def: true, applied: true, hint: "Reçoit sa part d'une remise sur le total." },
  { key: "remisableLigne", label: "Remisable en ligne", def: true, applied: true, hint: "Accepte une remise sur sa ligne." },
  { key: "fidelite", label: "Utilisable pour la fidélité", def: true, applied: true, hint: "Rapporte des points au client." },
  { key: "indices", label: "Compté dans les indices", def: true, applied: false, hint: "Panier moyen, articles par ticket." },
  { key: "exclureReassort", label: "Exclure du réassort", def: false, applied: true, hint: "Jamais proposé au réassortiment." },
  { key: "suiviSerie", label: "Suivi par numéro de série", def: false, applied: true, hint: "Numéro saisi à la réception, au transfert et à la vente (module Numéros de série)." },
  { key: "perissable", label: "Périssable (DLC)", def: false, applied: true, hint: "Lots datés à chaque réception, alerte avant la date de fin (Stock › Dates de péremption)." },
  { key: "temporaire", label: "Article temporaire", def: false, applied: false },
  { key: "gratuitCaisse", label: "Article gratuit en caisse", def: false, applied: false },
  { key: "gratuitHors", label: "Article gratuit hors encaissement", def: false, applied: false },
];

export function flag(profile: unknown, key: string): boolean {
  const p = (profile ?? {}) as ArticleProfile;
  const v = p[key];
  if (typeof v === "boolean") return v;
  return CASES.find((c) => c.key === key)?.def ?? false;
}

/** Article proposé à la vente aujourd'hui (ni suspendu, ni fermé, ni supprimé). */
export function enVente(profile: unknown, today = jourLocal()): boolean {
  const p = (profile ?? {}) as ArticleProfile;
  if (p.suspendu === true || p.ferme === true) return false;
  if (typeof p.supprimeLe === "string" && p.supprimeLe && p.supprimeLe <= today) return false;
  return true;
}

export const ARRONDIS: { key: string; label: string }[] = [
  { key: "", label: "Aucun" },
  { key: "0.05", label: "Aux 5 centimes" },
  { key: "0.10", label: "Aux 10 centimes" },
  { key: "0.50", label: "Aux 50 centimes" },
  { key: "1", label: "À l'euro" },
  { key: "x.90", label: "Finir en ,90" },
  { key: "x.99", label: "Finir en ,99" },
];

/** Arrondit un prix en centimes (toujours vers le haut, pour ne pas rogner la marge). */
export function arrondir(cents: number, mode: string): number {
  if (!mode) return Math.round(cents);
  if (mode === "x.90" || mode === "x.99") {
    const end = mode === "x.90" ? 90 : 99;
    const base = Math.floor(cents / 100) * 100 + end;
    return base >= cents ? base : base + 100;
  }
  const step = Math.round(Number(mode) * 100);
  return step > 0 ? Math.ceil(Math.round(cents) / step) * step : Math.round(cents);
}

/** Prix TTC calculé : base HT × coefficient, TVA ajoutée, puis arrondi. */
export function prixCalcule(baseCents: number, coef: number, vatRate: number, mode: string): number {
  return arrondir(baseCents * coef * (1 + vatRate / 10000), mode);
}

export function htFromTtc(ttc: number, vatRate: number) {
  return Math.round(ttc / (1 + vatRate / 10000));
}

/** Marge HT, taux de marque (marge / prix HT) et coefficient (TTC / achat). */
export function marge(ttc: number, vatRate: number, coutCents: number | null) {
  const ht = htFromTtc(ttc, vatRate);
  if (coutCents == null || coutCents <= 0) return { ht, marge: null as number | null, taux: null as number | null, coef: null as number | null };
  const m = ht - coutCents;
  return { ht, marge: m, taux: ht > 0 ? (m * 100) / ht : null, coef: ttc / coutCents };
}

// ---- Codes-barres EAN ----
export function eanCheck(digits: string): number {
  const d = digits.split("").map(Number).reverse();
  const s = d.reduce((a, n, i) => a + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (s % 10)) % 10;
}
export function eanValide(code: string, type: string): boolean {
  const len = type === "EAN 13" ? 13 : type === "EAN 8" ? 8 : type === "UPC-A" ? 12 : 0;
  if (!len) return true;
  if (!new RegExp(`^\\d{${len}}$`).test(code)) return false;
  return eanCheck(code.slice(0, -1)) === Number(code.slice(-1));
}
/** EAN 13 interne au magasin (préfixe 2, réservé à l'usage interne). */
export function eanInterne(n: number): string {
  const body = "2" + String(n).padStart(11, "0").slice(-11);
  return body + eanCheck(body);
}
