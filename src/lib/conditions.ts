// Conditions commerciales (GYL 10 déc., niveau C) : remises et prix nets par client, groupe ou fournisseur,
// par article, famille ou catégorie, paliers de quantité, validité, cumul en cascade ; conditions générales
// du tiers (escompte, franco, règlement, encours). Moteur commun à la saisie (navigateur) et au serveur.
import type { TenantSettings } from "./metiers";

export type Sens = "vente" | "achat";
export type Condition = {
  id: string;
  libelle: string;
  sens: Sens;
  tiers: { type: "tous" | "tiers" | "groupe"; id?: string };
  cible: { type: "tous" | "categorie" | "famille" | "article"; valeur?: string };
  calcul: "remise" | "prix" | "paliers";
  remisePct?: number;
  prixCents?: number;
  paliers?: { qte: number; remisePct: number }[];
  debut?: string;
  fin?: string;
  cumul: "cascade" | "exclusive";
  priorite: number;
  actif: boolean;
};
export type GroupeClients = { code: string; label: string; membres: string[] };
export type ConditionsTiers = { escomptePct?: number; francoCents?: number; reglement?: string; encoursCents?: number };
/** Ce que la saisie reçoit : conditions actives du sens, groupes et conditions générales par tiers. */
export type ConditionsSaisie = { conds: Condition[]; groupes: GroupeClients[]; generales: Record<string, ConditionsTiers>; noms?: Record<string, string> };
export type ArticleCond = { id: string; parentId?: string | null; categoryId?: string | null; famille?: string | null };

export const lireConditions = (s: TenantSettings | null | undefined): Condition[] => (Array.isArray(s?.company?.conditions) ? s!.company!.conditions : []);
export const lireGroupes = (s: TenantSettings | null | undefined): GroupeClients[] => (Array.isArray(s?.company?.groupesClients) ? s!.company!.groupesClients : []);
export const lireGenerales = (s: TenantSettings | null | undefined): Record<string, ConditionsTiers> => (s?.company?.conditionsTiers && typeof s.company.conditionsTiers === "object" ? s.company.conditionsTiers : {});

const NIV_CIBLE = { article: 3, famille: 2, categorie: 1, tous: 0 } as const;
const NIV_TIERS = { tiers: 2, groupe: 1, tous: 0 } as const;

function cibleOk(c: Condition, a: ArticleCond) {
  const v = c.cible.valeur ?? "";
  switch (c.cible.type) {
    case "tous": return true;
    case "article": return v === a.id || (!!a.parentId && v === a.parentId);
    case "famille": return !!a.famille && v.toLowerCase() === a.famille.toLowerCase();
    case "categorie": return !!a.categoryId && v === a.categoryId;
  }
}

/** Conditions qui s'appliquent au tiers à la date donnée (AAAA-MM-JJ). */
export function conditionsDuTiers(cs: ConditionsSaisie, tiersId: string, date: string) {
  const groupes = cs.groupes.filter((g) => g.membres.includes(tiersId)).map((g) => g.code);
  return cs.conds.filter((c) => c.actif
    && (!c.debut || c.debut <= date) && (!c.fin || c.fin >= date)
    && (c.tiers.type === "tous" || (c.tiers.type === "tiers" && c.tiers.id === tiersId) || (c.tiers.type === "groupe" && !!c.tiers.id && groupes.includes(c.tiers.id))));
}

const remiseDe = (c: Condition, qte: number) => {
  if (c.calcul === "remise") return c.remisePct ?? 0;
  if (c.calcul === "paliers") return [...(c.paliers ?? [])].sort((x, y) => y.qte - x.qte).find((p) => qte >= p.qte)?.remisePct ?? 0;
  return 0;
};

/**
 * Prix et remise d'une ligne. Prix net : la condition la plus précise l'emporte (article > famille > catégorie ; tiers > groupe > tous ; priorité).
 * Remises : une condition « exclusive » applicable prend la place des autres (la plus précise) ; sinon les remises « en cascade » se cumulent.
 */
export function conditionLigne(applicables: Condition[], a: ArticleCond, qte: number, prixBaseCents: number): { prixCents: number; remisePct: number; libelles: string[] } | null {
  const ok = applicables.filter((c) => cibleOk(c, a));
  if (!ok.length) return null;
  const rang = (c: Condition) => NIV_CIBLE[c.cible.type] * 100 + NIV_TIERS[c.tiers.type] * 10 + (c.priorite || 0);
  ok.sort((x, y) => rang(y) - rang(x));
  const prix = ok.find((c) => c.calcul === "prix" && c.prixCents != null);
  const remises = ok.filter((c) => c.calcul !== "prix" && remiseDe(c, qte) > 0);
  if (prix && (!remises.length || rang(prix) >= rang(remises[0]))) return { prixCents: prix.prixCents!, remisePct: 0, libelles: [prix.libelle] };
  if (!remises.length) return null;
  const excl = remises.find((c) => c.cumul === "exclusive");
  const retenues = excl ? [excl] : remises;
  const net = retenues.reduce((m, c) => m * (1 - remiseDe(c, qte) / 100), 1);
  return { prixCents: prixBaseCents, remisePct: Math.round((1 - net) * 10000) / 100, libelles: retenues.map((c) => c.libelle) };
}

/** Résumé des conditions générales d'un tiers (affiché dans l'en-tête de saisie). */
export function resumeGenerales(g?: ConditionsTiers) {
  if (!g) return "";
  const e = (c: number) => (c / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  return [g.escomptePct ? `escompte ${g.escomptePct} %` : "", g.francoCents ? `franco ${e(g.francoCents)}` : "", g.reglement ? `règlement ${g.reglement}` : "", g.encoursCents ? `encours maxi ${e(g.encoursCents)}` : ""].filter(Boolean).join(" · ");
}

export function conditionsSaisie(s: TenantSettings, sens: Sens, noms?: Record<string, string>): ConditionsSaisie {
  return { conds: lireConditions(s).filter((c) => c.sens === sens && c.actif), groupes: sens === "vente" ? lireGroupes(s) : [], generales: lireGenerales(s), ...(noms ? { noms } : {}) };
}
