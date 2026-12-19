import { passageTaches } from "@/lib/taches-serveur";

/** Déclencheur des tâches planifiées : le serveur s'appelle lui-même chaque minute ; hébergement sans processus permanent : appel externe protégé par CRON_SECRET. */
export async function GET(req: Request) {
  const a = req.headers.get("authorization");
  const secret = process.env.CRON_SECRET, interne = process.env.TACHES_INTERNE;
  if (!((secret && a === `Bearer ${secret}`) || (interne && a === `Bearer ${interne}`))) return new Response("Non autorisé", { status: 401 });
  return Response.json({ taches: await passageTaches() });
}
