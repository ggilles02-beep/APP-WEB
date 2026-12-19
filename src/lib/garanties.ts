import { dateFr } from "@/lib/dates";
import type { TenantSettings } from "@/lib/metiers";
import { soc, socBool, socNum } from "@/lib/societe";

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

export const CONDITIONS_GARANTIE_DEFAUT = "Garantie légale de conformité (2 ans) et garantie des vices cachés applicables. La garantie commerciale indiquée couvre les défauts de fabrication ; elle exclut l'usure normale, les chocs, l'humidité et toute mauvaise utilisation. Pour une demande de garantie, présentez ce document et l'article en magasin.";

/** Date AAAA-MM-JJ → jj/mm/aaaa. */
const jj = (x: string) => dateFr(x);
export const libelleGarantie = (l: { garantieMois?: number | null; garantieFin?: string | null }) => (l.garantieMois && l.garantieFin ? `Garantie ${l.garantieMois} mois, jusqu'au ${jj(l.garantieFin)}` : "");

/** Mots jamais coupés : retour à la ligne sur les espaces, pour le ticket thermique. */
export function couper(texte: string, largeur: number): string[] {
  const out: string[] = [];
  for (const para of texte.split("\n")) {
    let cur = "";
    for (const mot of para.split(/\s+/).filter(Boolean)) {
      if (cur && (cur + " " + mot).length > largeur) { out.push(cur); cur = mot; } else cur = cur ? `${cur} ${mot}` : mot;
    }
    if (cur) out.push(cur);
  }
  return out;
}

/** Conditions de garantie imprimées en pied de ticket ou de facture : texte de la société (Administration > Articles) et textes propres aux articles garantis ; rien si aucune ligne n'est garantie ou si l'option « masquer » est cochée. */
export function conditionsGarantie(settings: TenantSettings, lignes: { garantieMois?: number | null; productId?: string | null }[], profils: Map<string, Record<string, unknown>>): string[] {
  if (!lignes.some((l) => l.garantieMois) || socBool(settings, "articles", "garantieMasquer")) return [];
  const propres = new Set<string>();
  for (const l of lignes) { if (!l.garantieMois || !l.productId) continue; const t = String(profils.get(l.productId)?.garantieTexte ?? "").trim(); if (t) propres.add(t); }
  const societe = String(soc(settings, "articles", "garantieConditions") ?? "").trim() || CONDITIONS_GARANTIE_DEFAUT;
  return propres.size ? [...propres] : [societe];
}
