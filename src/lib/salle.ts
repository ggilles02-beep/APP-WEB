// Gestion des tables (restauration) et planning (services) : réglages et valeurs par défaut.
import type { TenantSettings } from "@/lib/metiers";

export type Salle = { code: string; nom: string; tables: { code: string; places: number }[] };

const t = (prefix: string, from: number, n: number, places: number[]) =>
  Array.from({ length: n }, (_, i) => ({ code: `${prefix}${from + i}`, places: places[i % places.length] }));

export const SALLES_DEFAUT: Salle[] = [
  { code: "SALLE", nom: "Salle", tables: t("", 1, 12, [2, 4, 4, 2, 6, 4]) },
  { code: "TERRASSE", nom: "Terrasse", tables: t("", 20, 6, [2, 4]) },
  { code: "BAR", nom: "Bar", tables: t("B", 1, 4, [2]) },
];

export function sallesFor(s: TenantSettings): Salle[] {
  const v = s.salles;
  return v && v.length ? v.filter((x) => x && x.nom) : SALLES_DEFAUT;
}

export function planningFor(s: TenantSettings) {
  const p = s.planning ?? { debut: "08:00", fin: "20:00", pas: 30 };
  return { debut: /^\d\d:\d\d$/.test(p.debut) ? p.debut : "08:00", fin: /^\d\d:\d\d$/.test(p.fin) ? p.fin : "20:00", pas: [10, 15, 20, 30, 60].includes(p.pas) ? p.pas : 30 };
}

export const RDV_STATUTS: Record<string, { label: string; bg: string; color: string }> = {
  prevu: { label: "Prévu", bg: "#e0ecf8", color: "#0c3558" },
  arrive: { label: "Arrivé", bg: "#fef3c7", color: "#92400e" },
  termine: { label: "Encaissé", bg: "#d1fae5", color: "#047857" },
  absent: { label: "Absent", bg: "#fee2e2", color: "#b91c1c" },
  annule: { label: "Annulé", bg: "#f1f5f9", color: "#64748b" },
};

export const toMin = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + (m || 0); };
export const toHHMM = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Durée d'une prestation (minutes) lue dans la fiche article. */
export function dureeOf(p: { attributes: Record<string, unknown>; profile: Record<string, unknown> }) {
  const d = Number(p.attributes.duree ?? p.profile.duree);
  return Number.isFinite(d) && d > 0 ? Math.round(d) : 0;
}

/** Durée d'occupation d'une table réservée (minutes), réglable dans Paramètres > Tables et planning. */
export const dureeReservation = (s: TenantSettings) => { const d = Number(s.reservationDuree); return Number.isFinite(d) && d >= 30 && d <= 360 ? Math.round(d) : 90; };

export type Reservation = { id: string; table: string; day: string; heure: string; covers: number; nom: string; tel: string; customerId: string | null; note: string };
