import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { construireFec, nomFichierFec, texteFec } from "@/lib/fec";

const valide = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : "");

/** Téléchargement du FEC (gérant). Lecture seule : aucune écriture en base hors le journal de l'export. */
export async function GET(req: Request) {
  const { user, tenant } = await requireManager();
  const sp = new URL(req.url).searchParams;
  const du = valide(sp.get("du")), au0 = valide(sp.get("au"));
  if (!du || !au0) return new Response("Période manquante", { status: 400 });
  const au = au0 < du ? du : au0;
  const r = await construireFec(tenant.id, tenant.settings, du, au);
  if (r.controles.some((c) => c.niveau === "erreur")) return new Response("Le FEC contient des erreurs : corrige-les avant l'export.\n" + r.controles.filter((c) => c.niveau === "erreur").map((c) => c.texte).join("\n"), { status: 422 });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "export", message: `FEC du ${du} au ${au} (${r.ecritures.length} écritures${r.definitif ? "" : ", provisoire"})` });
  const nom = nomFichierFec(tenant.settings.shop?.siret ?? "", au, r.definitif);
  return new Response(texteFec(r), { headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename="${nom}"` } });
}
