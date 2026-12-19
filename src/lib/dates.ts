import { FUSEAU } from "@/lib/fuseau";
// Format des dates du logiciel (GYL 16 déc.) : JOUR / MOIS / ANNÉE sur 4 chiffres (jj/mm/aaaa), partout (écrans, documents, exports).
// Une seule fonction : pour changer le format d'un coup, c'est ici. Entrée : « aaaa-mm-jj » (ISO, ce que stocke la base), « aaaa-mm-jjT… » ou Date.
export function dateFr(d?: string | Date | null, vide = ""): string {
  if (!d) return vide;
  if (d instanceof Date) return d.toLocaleDateString("fr-FR", { timeZone: FUSEAU, day: "2-digit", month: "2-digit", year: "numeric" });
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : d;
}
/** Date du jour à Paris, au format ISO (valeur initiale des champs de date, filtres Du/Au). */
export const aujourdhuiIso = () => new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU });
