import { requireManager } from "@/lib/auth";
import { lireEchange } from "@/lib/echanges-serveur";

/** Téléchargement d'un fichier du dossier d'échange (gérant). */
export async function GET(req: Request) {
  const { tenant } = await requireManager();
  const nom = new URL(req.url).searchParams.get("f") ?? "";
  try {
    const buf = await lireEchange(tenant.id, nom);
    return new Response(new Uint8Array(buf), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nom}"` } });
  } catch { return new Response("Fichier introuvable", { status: 404 }); }
}
