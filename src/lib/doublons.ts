// Gestion des doublons (GYL 11 déc.) : réglée dans Paramètres › Société › Gestion des doublons. À l'enregistrement d'une fiche
// (client, prospect, fournisseur, établissement, commercial), l'utilisateur est prévenu d'un doublon possible et confirme.
import type { TenantSettings } from "./metiers";
import { soc } from "./societe";

export type FicheComparee = { id: string; libelle: string; nom: string; email?: string | null; tel?: string | null; tel2?: string | null; siret?: string | null };
export type Doublon = { id: string; libelle: string; raisons: string[] };

export function reglesDoublons(s: TenantSettings) {
  const b = (k: string) => soc(s, "doublons", k) === true;
  return { actif: b("actif"), nom: b("nom"), email: b("email"), telephone: b("telephone"), siret: b("siret") };
}

/** Nom comparable : sans accents, majuscules, ponctuation ni ordre des mots (« Dupont Marie » = « marie DUPONT »). */
export const nomNorm = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean).sort().join(" ");
const telNorm = (v?: string | null) => { const d = (v ?? "").replace(/\D/g, ""); return d.length >= 8 ? d.replace(/^33/, "0").slice(-9) : ""; };
const mailNorm = (v?: string | null) => (v ?? "").trim().toLowerCase();
const siretNorm = (v?: string | null) => (v ?? "").replace(/\s/g, "");

export function trouverDoublons(cible: Omit<FicheComparee, "id" | "libelle"> & { id?: string }, liste: FicheComparee[], r: ReturnType<typeof reglesDoublons>): Doublon[] {
  const n = nomNorm(cible.nom), m = mailNorm(cible.email), s = siretNorm(cible.siret);
  const tels = [telNorm(cible.tel), telNorm(cible.tel2)].filter(Boolean);
  const out: Doublon[] = [];
  for (const x of liste) {
    if (cible.id && x.id === cible.id) continue;
    const raisons: string[] = [];
    if (r.nom && n && nomNorm(x.nom) === n) raisons.push("même nom");
    if (r.email && m && mailNorm(x.email) === m) raisons.push("même e-mail");
    if (r.telephone && tels.length && [telNorm(x.tel), telNorm(x.tel2)].some((t) => t && tels.includes(t))) raisons.push("même téléphone");
    if (r.siret && s && siretNorm(x.siret) === s) raisons.push("même SIRET");
    if (raisons.length) out.push({ id: x.id, libelle: x.libelle, raisons });
  }
  return out;
}

/** Message renvoyé au formulaire : un second « Enregistrer » confirme (champ doublonOk). */
export const MESSAGE_DOUBLON = "Doublon possible";
export const messageDoublon = (d: Doublon[]) =>
  `${MESSAGE_DOUBLON} : ${d.slice(0, 3).map((x) => `« ${x.libelle} » (${x.raisons.join(", ")})`).join(" ; ")}${d.length > 3 ? ` et ${d.length - 3} autre(s)` : ""}. Enregistre à nouveau pour confirmer.`;

/** Regroupe une liste en groupes de doublons probables (page Data › Doublons). */
export function groupesDoublons(liste: FicheComparee[], r: ReturnType<typeof reglesDoublons>): { fiches: FicheComparee[]; raisons: string[] }[] {
  const vus = new Set<string>();
  const groupes: { fiches: FicheComparee[]; raisons: string[] }[] = [];
  for (const x of liste) {
    if (vus.has(x.id)) continue;
    const d = trouverDoublons(x, liste.filter((y) => !vus.has(y.id)), r);
    if (!d.length) continue;
    vus.add(x.id);
    for (const y of d) vus.add(y.id);
    groupes.push({ fiches: [x, ...d.map((y) => liste.find((z) => z.id === y.id)!)], raisons: [...new Set(d.flatMap((y) => y.raisons))] });
  }
  return groupes;
}
