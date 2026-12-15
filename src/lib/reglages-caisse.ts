import type { CaissePrefs } from "./metiers";

/**
 * Réglages de la fiche caisse décrits par un catalogue (GYL 15 déc.) : un bloc = un cadre serré de l'onglet.
 * Chaque champ porte son libellé, son type, sa valeur par défaut et dit s'il agit déjà sur la caisse (`reel`) ou s'il est seulement enregistré.
 */
export type Champ = {
  cle: string;
  label: string;
  type: "bool" | "select" | "text" | "number";
  options?: { v: string; l: string }[];
  def?: boolean | string | number;
  /** Case dont ce champ dépend : grisé tant qu'elle n'est pas cochée. */
  dep?: string;
  /** Vrai quand le réglage agit déjà sur la caisse ; faux = enregistré seulement. */
  reel?: boolean;
  max?: number;
  /** Pour une liste de modèles : famille de modèles proposés (voir modelesPour). */
  modeles?: string;
};
export type Bloc = { id: string; onglet: string; colonne: 0 | 1; titre: string; champs: Champ[] };

export const BLOCS: Bloc[] = [
  { id: "execution", onglet: "preferences", colonne: 0, titre: "Condition d'exécution", champs: [
    { cle: "monoSession", label: "Mono-session", type: "bool", def: true },
    { cle: "gestionLiee", label: "Gestion liée à l'encaissement", type: "bool", def: true },
  ] },
  { id: "livrer", onglet: "preferences", colonne: 0, titre: "Vente à livrer", champs: [
    { cle: "livrerClient", label: "Client obligatoire", type: "bool", def: true, reel: true },
    { cle: "livrerAdresse", label: "Enregistrer l'adresse si vente à livrer", type: "bool", def: true },
  ] },
  { id: "attente", onglet: "preferences", colonne: 1, titre: "Ticket en attente", champs: [
    { cle: "attenteActive", label: "Ticket en attente", type: "bool", def: true, reel: true },
    { cle: "attenteAuto", label: "Mise en attente automatique", type: "bool", def: false, dep: "attenteActive" },
    { cle: "attenteImprime", label: "Impression du ticket en attente", type: "bool", def: false, dep: "attenteActive" },
    { cle: "attenteIdentifiant", label: "Recherche avec l'identifiant", type: "bool", def: false, dep: "attenteActive" },
    { cle: "attenteSansConfirmation", label: "Mise en attente sans confirmation", type: "bool", def: false, dep: "attenteActive" },
    { cle: "attenteClient", label: "Proposer les tickets du client", type: "bool", def: false, dep: "attenteActive" },
    { cle: "attenteJours", label: "Nombre de jours d'historisation", type: "number", def: 0, max: 365, dep: "attenteActive", reel: true },
  ] },
];

type Valeur = boolean | string | number;
export const champsDe = (onglet: string) => BLOCS.filter((b) => b.onglet === onglet).flatMap((b) => b.champs);

/** Valeur d'un réglage de la fiche caisse : celle enregistrée, sinon la valeur par défaut du catalogue. */
export function reglage<T extends Valeur = Valeur>(prefs: Pick<CaissePrefs, "reglages"> | undefined | null, cle: string): T {
  const stockee = prefs?.reglages?.[cle];
  if (stockee !== undefined) return stockee as T;
  const champ = BLOCS.flatMap((b) => b.champs).find((c) => c.cle === cle);
  return (champ?.def ?? false) as T;
}

/** Lit le formulaire d'un onglet et rend les réglages à enregistrer (clés du catalogue de cet onglet seulement). */
export function lireReglages(onglet: string, f: FormData, avant: Record<string, Valeur> | undefined): Record<string, Valeur> | undefined {
  if (!f.has(`rg_present_${onglet}`)) return avant;
  const out: Record<string, Valeur> = { ...(avant ?? {}) };
  for (const c of champsDe(onglet)) {
    const brut = f.get(`rg_${c.cle}`);
    if (c.type === "bool") out[c.cle] = brut !== null;
    else if (c.type === "number") out[c.cle] = Math.max(0, Math.min(c.max ?? 9999, Math.round(Number(String(brut ?? "").replace(",", ".")) || 0)));
    else if (c.type === "select") { const v = String(brut ?? ""); out[c.cle] = c.options?.some((o) => o.v === v) ? v : String(c.def ?? ""); }
    else out[c.cle] = String(brut ?? "").trim().slice(0, 200);
  }
  return out;
}
