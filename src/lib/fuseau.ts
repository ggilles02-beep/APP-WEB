// Fuseau horaire du logiciel : heures affichées et imprimées, début de la journée, périodes.
// Logiciel installé sur un poste : heure du PC, transmise par le lanceur dans CAISSE_FUSEAU (demande GYL 19 déc.).
// En ligne : heure de Paris. Dans le navigateur, la valeur du serveur est lue sur <html data-fuseau> (app/layout.tsx),
// pour que serveur et navigateur affichent toujours la même heure.
function valide(f: string | undefined): string {
  if (f && /^[A-Za-z0-9_+\-/]+$/.test(f)) {
    try { new Intl.DateTimeFormat("fr-FR", { timeZone: f }); return f; } catch { /* fuseau inconnu */ }
  }
  return "Europe/Paris";
}
export const FUSEAU = valide(typeof document === "undefined" ? process.env.CAISSE_FUSEAU : document.documentElement.dataset.fuseau);

/** Jour en cours, AAAA-MM-JJ (toISOString donnerait le jour UTC, faux le soir aux Antilles). */
export const jourLocal = (d: Date = new Date()) => d.toLocaleDateString("sv-SE", { timeZone: FUSEAU });

const decalage = (t: number) => Date.parse(new Date(t).toLocaleString("sv-SE", { timeZone: FUSEAU }).replace(" ", "T") + "Z") - Math.floor(t / 1000) * 1000;
/** Instant où commence le jour AAAA-MM-JJ. */
export function debutDuJour(jour: string): Date {
  const utc = Date.parse(`${jour}T00:00:00Z`);
  return new Date(utc - decalage(utc - decalage(utc)));
}
/** Dernier instant du jour AAAA-MM-JJ. */
export function finDuJour(jour: string): Date {
  const lendemain = new Date(Date.parse(`${jour}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  return new Date(debutDuJour(lendemain).getTime() - 1);
}
