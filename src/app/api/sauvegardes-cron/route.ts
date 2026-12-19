import { passageSauvegardes } from "@/lib/sauvegarde-planif";

/** Appel externe des sauvegardes automatiques (hébergement sans processus permanent). Protégé par CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Non autorisé", { status: 401 });
  const n = await passageSauvegardes();
  return Response.json({ sauvegardes: n });
}
