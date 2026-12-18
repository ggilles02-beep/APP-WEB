import "server-only";
import { ajouterEvenement } from "./journal";

export const EVENT_TYPES: Record<string, string> = {
  connexion: "Connexion",
  parametres: "Paramètres",
  equipe: "Utilisateurs",
  import: "Import",
  export: "Export",
  cloture: "Clôture",
  annulation: "Annulation",
  correction: "Correction de ticket",
  retour: "Retour client",
  tiroir: "Tiroir-caisse",
  remise: "Accord de remise",
  article: "Articles",
  stock: "Stock",
  requete: "Requêtes SQL",
  ticket: "Impression de ticket",
  attente: "Ticket en attente",
};

/** Ajoute une ligne au journal des évènements (chaîné, voir lib/journal.ts). Ne bloque jamais l'action en cas d'erreur. */
export async function logEvent(e: { tenantId: string; userId?: string | null; userName?: string; type: string; message: string }) {
  await ajouterEvenement(e);
}
