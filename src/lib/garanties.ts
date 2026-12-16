import type { TenantSettings } from "@/lib/metiers";
import { socNum } from "@/lib/societe";

/** Durée de garantie d'un article en mois : celle de sa fiche (champ « Garantie (mois) »), sinon le défaut de la société (0 = aucune). */
export function garantieMoisDe(profile: Record<string, unknown> | null | undefined, settings: TenantSettings): number {
  const brut = Number(String(profile?.garantie ?? "").replace(",", "."));
  const mois = Number.isFinite(brut) && String(profile?.garantie ?? "").trim() !== "" ? brut : socNum(settings, "articles", "garantieMois");
  return Math.max(0, Math.min(240, Math.round(mois)));
}

/** Ajoute des mois à une date AAAA-MM-JJ (fin de mois respectée : 31 janvier + 1 mois = 28 ou 29 février). */
export function ajouterMois(jour: string, mois: number): string {
  const [a, m, j] = jour.split("-").map(Number);
  const total = m - 1 + mois;
  const an = a + Math.floor(total / 12), mm = ((total % 12) + 12) % 12;
  const dernier = new Date(Date.UTC(an, mm + 1, 0)).getUTCDate();
  return `${an}-${String(mm + 1).padStart(2, "0")}-${String(Math.min(j, dernier)).padStart(2, "0")}`;
}

/** La garantie court jusqu'à la veille de la date anniversaire (achat le 10/01 pour 24 mois : fin le 09/01 deux ans plus tard). */
export function finGarantie(debut: string, mois: number): string {
  const d = new Date(ajouterMois(debut, mois) + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
