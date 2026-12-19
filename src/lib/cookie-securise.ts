/**
 * Attribut Secure des cookies : en production, sauf sur un serveur Windows installé sur le réseau local
 * en http (le lanceur pose COOKIE_NON_SECURISE=1 pour le rôle « serveur »), où les postes de caisse
 * le refuseraient. Même code pour l'installation web et l'installation Windows.
 */
export function cookieSecurise(): boolean {
  return process.env.NODE_ENV === "production" && process.env.COOKIE_NON_SECURISE !== "1";
}
