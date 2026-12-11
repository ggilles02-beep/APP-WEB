import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { motDePasseOk } from "@/lib/reauth";
import { confSauvegarde, lire, type ResultatDest } from "@/lib/sauvegarde";

/** Téléchargement d'une sauvegarde de l'historique (gérant, mot de passe ressaisi). */
export async function POST(req: Request) {
  const { user, tenant } = await requireUser();
  if (user.role !== "gerant") return new Response("Réservé au gérant", { status: 403 });
  const f = await req.formData();
  const retour = String(f.get("retour") ?? "/app/parametres/sauvegardes").startsWith("/app/parametres/") ? String(f.get("retour")) : "/app/parametres/sauvegardes";
  if (!(await motDePasseOk({ id: user.id, name: user.name, tenantId: tenant.id }, String(f.get("motDePasse") ?? ""), "téléchargement d'une sauvegarde"))) {
    return Response.redirect(new URL(`${retour}?err=${encodeURIComponent("Mot de passe incorrect.")}`, req.url), 303);
  }
  const id = String(f.get("id") ?? "");
  const row = (await pool.query<{ fichier: string; destinations: ResultatDest[] }>(`select fichier, destinations from sauvegardes where id::text = $1 and tenant_id = $2`, [id, tenant.id])).rows[0];
  if (!row) return new Response("Sauvegarde introuvable", { status: 404 });
  const conf = confSauvegarde(tenant.settings.company);
  for (const d of row.destinations.filter((x) => x.ok && !x.supprimee)) {
    try {
      const buf = await lire(d.dest, tenant.id, conf, row.fichier);
      await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "sauvegarde", message: `Téléchargement de la sauvegarde ${row.fichier}` });
      return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${row.fichier}"`, "Cache-Control": "no-store" } });
    } catch { /* destination suivante */ }
  }
  return new Response("Fichier introuvable sur les destinations", { status: 404 });
}
