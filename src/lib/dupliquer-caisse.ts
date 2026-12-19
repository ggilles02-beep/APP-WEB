import type { Caisse } from "@/lib/metiers";
import { BLOCS } from "@/lib/reglages-caisse";

/**
 * Duplication du paramétrage d'une caisse sur d'autres caisses (GYL 11 déc.).
 * Chaque caisse cible garde son code, son intitulé, son rang, sa disponibilité, son établissement et ses dépôts.
 */
export const PARTIES_CAISSE = [
  { k: "vente", label: "Vente (Généralités)" },
  { k: "preferences", label: "Préférences, mise en forme, ticket et impression" },
  { k: "ecran", label: "Écran de caisse (touches et boutons)" },
  { k: "gestion", label: "Gestion (stock, accès, retours, remises)" },
  { k: "journee", label: "Journée (ouverture, fin de journée, fonds de caisse)" },
  { k: "peripheriques", label: "Périphériques" },
] as const;
export type PartieCaisse = (typeof PARTIES_CAISSE)[number]["k"];
/** Anciennes parties (avant la fusion des onglets) : acceptées et ramenées aux parties actuelles. */
const ANCIENNES: Record<string, PartieCaisse> = { complements: "gestion", remise: "gestion", retours: "gestion", journees: "journee", fin: "journee", fonds: "journee" };
export const estPartie = (k: string): k is PartieCaisse => PARTIES_CAISSE.some((p) => p.k === k) || k in ANCIENNES;
export const partieActuelle = (k: string): PartieCaisse => (ANCIENNES[k] ?? k) as PartieCaisse;

/** Clés du catalogue de réglages (prefs.reglages) des onglets donnés. */
const cles = (onglets: string[]) => BLOCS.filter((b) => onglets.includes(b.onglet)).flatMap((b) => b.champs.map((c) => c.cle));
const ONGLETS_GESTION = ["gestion"], ONGLETS_JOURNEE = ["journee"];
function copierReglages(src: Caisse, cible: Caisse, ks: string[]) {
  const r = { ...(cible.prefs.reglages ?? {}) } as Record<string, unknown>;
  const rs = (src.prefs.reglages ?? {}) as Record<string, unknown>;
  for (const k of ks) { if (k in rs) r[k] = structuredClone(rs[k]); else delete r[k]; }
  cible.prefs = { ...cible.prefs, reglages: r as typeof cible.prefs.reglages };
}

const copie = <T,>(v: T): T => (v === undefined ? v : structuredClone(v));

/** Copie les parties choisies de la caisse source sur la caisse cible (modifiée sur place). */
export function dupliquerParties(src: Caisse, cible: Caisse, partiesBrutes: string[]) {
  const parties = [...new Set(partiesBrutes.map(partieActuelle))];
  const autres = cles(["preferences", "ticket", "impression", "miseenforme"]);
  const opt = (...ps: string[]) => {
    cible.options = { ...(cible.options ?? {}) };
    for (const p of ps) {
      const o = (src.options as Record<string, unknown> | undefined)?.[p];
      if (o) (cible.options as Record<string, unknown>)[p] = copie(o);
      else delete (cible.options as Record<string, unknown>)[p];
    }
  };
  for (const p of parties) {
    if (p === "vente") cible.sale = copie(src.sale);
    else if (p === "preferences") { const ancien = cible.prefs.reglages; cible.prefs = { ...copie(src.prefs), ownLayout: cible.prefs.ownLayout, reglages: ancien }; copierReglages(src, cible, autres); }
    else if (p === "ecran") {
      cible.prefs = { ...cible.prefs, ownLayout: src.prefs.ownLayout };
      if (src.prefs.ownLayout && src.layout) cible.layout = copie(src.layout);
      else delete cible.layout;
    } else if (p === "peripheriques") cible.peripheriques = copie(src.peripheriques);
    else if (p === "gestion") { opt("complements", "gestion", "remise", "retours"); copierReglages(src, cible, cles(ONGLETS_GESTION)); }
    else if (p === "journee") { opt("journees", "fin"); cible.fund = copie(src.fund); copierReglages(src, cible, cles(ONGLETS_JOURNEE)); }
  }
}
