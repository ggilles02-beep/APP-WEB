import { FUSEAU } from "@/lib/fuseau";
// Tâches planifiées : types, fréquences et calcul de la prochaine exécution (heure du logiciel, « AAAA-MM-JJ HH:MM »).
export const TYPES_TACHE = {
  abonnements: { label: "Générer les factures d'abonnement échues", champs: [] as string[] },
  relances: { label: "Préparer les relances de factures en retard", champs: ["assigne"] },
  rappel: { label: "Tâche personnalisée (rappel)", champs: ["titre", "assigne"] },
  export: { label: "Exporter un jeu de données (CSV, dossier d'échange)", champs: ["jeu"] },
  ecritures: { label: "Exporter les écritures comptables du mois précédent (CSV)", champs: [] as string[] },
} as const;
export type TypeTache = keyof typeof TYPES_TACHE;
export const estTypeTache = (t: unknown): t is TypeTache => typeof t === "string" && t in TYPES_TACHE;
export const FREQUENCES = { heures: "Toutes les N heures", quotidienne: "Chaque jour", hebdomadaire: "Chaque semaine", mensuelle: "Chaque mois" } as const;
export type Frequence = keyof typeof FREQUENCES;
export const estFrequence = (f: unknown): f is Frequence => typeof f === "string" && f in FREQUENCES;
export const JOURS_SEMAINE = ["", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

export const maintenantParis = () => new Date().toLocaleString("sv-SE", { timeZone: FUSEAU }).slice(0, 16);
const dateAjout = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const heureValide = (h: string) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(h) ? h : "07:00");

/** Première échéance strictement après « depuis » (heure du logiciel). */
export function prochaineExecution(t: { frequence: string; heure: string; jour: number; pas: number }, depuis = maintenantParis()) {
  const h = heureValide(t.heure), jour = depuis.slice(0, 10);
  if (t.frequence === "heures") {
    const base = new Date(depuis.replace(" ", "T") + ":00Z");
    base.setUTCMinutes(base.getUTCMinutes() + Math.max(1, t.pas) * 60);
    return base.toISOString().slice(0, 16).replace("T", " ");
  }
  if (t.frequence === "hebdomadaire") {
    const ds = ((new Date(jour + "T12:00:00Z").getUTCDay() + 6) % 7) + 1; // 1 = lundi
    let delta = (Math.min(7, Math.max(1, t.jour)) - ds + 7) % 7;
    if (delta === 0 && `${jour} ${h}` <= depuis) delta = 7;
    return `${dateAjout(jour, delta)} ${h}`;
  }
  if (t.frequence === "mensuelle") {
    const j = String(Math.min(28, Math.max(1, t.jour))).padStart(2, "0");
    const ce = `${jour.slice(0, 7)}-${j} ${h}`;
    if (ce > depuis) return ce;
    const [y, m] = jour.split("-").map(Number); const n = y * 12 + m;
    return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}-${j} ${h}`;
  }
  return `${jour} ${h}` > depuis ? `${jour} ${h}` : `${dateAjout(jour, 1)} ${h}`;
}
export const libelleFrequence = (t: { frequence: string; heure: string; jour: number; pas: number }) =>
  t.frequence === "heures" ? `Toutes les ${t.pas} h` : t.frequence === "hebdomadaire" ? `${JOURS_SEMAINE[t.jour] ?? ""} à ${t.heure}` : t.frequence === "mensuelle" ? `Le ${t.jour} du mois à ${t.heure}` : `Chaque jour à ${t.heure}`;
