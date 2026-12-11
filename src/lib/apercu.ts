/**
 * Aperçu PDF d'une pièce (GYL 11 déc. : « tout nouveau document créé doit m'ouvrir automatiquement le PDF après validation
 * ou enregistrement, avec possibilité de l'imprimer »). « retour » = page où revenir en fermant l'aperçu.
 */
export function apercuAchat(doc: "commande" | "reception" | "annonce" | "facture", id: string, retour: string) {
  return `/app/achats/imprimer?doc=${doc}&id=${id}&retour=${encodeURIComponent(retour)}`;
}
export function apercuNegoce(id: string, retour: string) {
  return `/app/negoce/imprimer?id=${id}&retour=${encodeURIComponent(retour)}`;
}
/** Adresse de retour acceptée : une page de l'application seulement. */
export function retourSur(v: string | undefined | null): string | undefined {
  return v && v.startsWith("/app/") && !v.startsWith("//") ? v : undefined;
}
