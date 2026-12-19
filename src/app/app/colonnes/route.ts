import { lirePreference } from "../preferences-actions";

/** Colonnes mémorisées de l'utilisateur (tous les tableaux), pour fusionner avant d'enregistrer. */
export async function GET() {
  const v = await lirePreference("colonnes_tableaux");
  return Response.json(v && typeof v === "object" ? v : {});
}
