// Devises et taux (GYL 10 déc. : « faire apparaître toutes les devises », « pouvoir changer le taux d'une devise »).
// Toutes les devises ISO 4217 connues du système ; le commerce choisit celles qu'il utilise et fixe leurs taux.
import type { TenantSettings } from "./metiers";
import { soc } from "./societe";

/** Réglage d'une devise : utilisée, acceptée en caisse, taux = combien de cette devise pour 1 unité de la devise de tenue. */
export type DeviseReglee = { active: boolean; caisse?: boolean; taux?: number; majLe?: string; majPar?: string };
export type HistoTaux = { code: string; taux: number; le: string; par: string };
export type InfoDevise = { code: string; nom: string; symbole: string; decimales: number };

/** Devises proposées avant la rubrique (en-têtes de pièces) : actives par défaut. */
const ACTIVES_DEFAUT = ["EUR", "USD", "GBP", "CHF", "CAD", "MAD", "XOF", "XAF", "DZD", "TND", "JPY", "CNY"];
const maj = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

let cache: InfoDevise[] | null = null;
/** Toutes les devises (code, nom français, symbole, nombre de décimales), par code. */
export function toutesDevises(): InfoDevise[] {
  if (cache) return cache;
  const codes = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("currency") ?? ACTIVES_DEFAUT;
  const dn = new Intl.DisplayNames(["fr"], { type: "currency" });
  cache = codes.map((code) => {
    const nf = new Intl.NumberFormat("fr-FR", { style: "currency", currency: code });
    const symbole = nf.formatToParts(1).find((p) => p.type === "currency")?.value ?? code;
    return { code, nom: maj(dn.of(code) ?? code), symbole, decimales: nf.resolvedOptions().maximumFractionDigits ?? 2 };
  });
  return cache;
}

export const deviseTenue = (s: TenantSettings) => String(soc(s, "dossier", "devise") ?? "EUR") || "EUR";

/** Réglages de chaque devise ; sans réglage enregistré, les devises proposées jusque-là restent actives. */
export function devisesReglees(s: TenantSettings): Record<string, DeviseReglee> {
  const r = (s.company?.devises ?? null) as Record<string, DeviseReglee> | null;
  if (r) return r;
  return Object.fromEntries(ACTIVES_DEFAUT.map((c) => [c, { active: true, caisse: c === "EUR" }]));
}

/** Devises utilisables dans les pièces : la devise de tenue d'abord, puis les devises actives. [code, « code · nom »]. */
export function devisesActives(s: TenantSettings): [string, string][] {
  const r = devisesReglees(s);
  const tenue = deviseTenue(s);
  const noms = new Map(toutesDevises().map((d) => [d.code, d.nom]));
  const codes = [tenue, ...Object.keys(r).filter((c) => c !== tenue && r[c]?.active).sort()];
  return codes.map((c) => [c, `${c} · ${noms.get(c) ?? c}`]);
}

/** Historique des changements de taux (les plus récents d'abord). */
export const historiqueTaux = (s: TenantSettings): HistoTaux[] => ((s.company?.devisesHistorique ?? []) as HistoTaux[]).filter((h) => h && h.code);

/** Conversion d'un montant de la devise de tenue vers une devise (null sans taux). */
export function convertir(cents: number, code: string, s: TenantSettings): number | null {
  if (code === deviseTenue(s)) return cents;
  const t = devisesReglees(s)[code]?.taux;
  return t && t > 0 ? Math.round(cents * t) : null;
}
