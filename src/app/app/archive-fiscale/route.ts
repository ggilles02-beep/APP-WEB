import { requireManager } from "@/lib/auth";
import { archivePeriode } from "@/lib/clotures-periodiques";
import { logEvent } from "@/lib/events";

/** Téléchargement de l'archive fiscale d'une période clôturée (gérant), journalisé. */
export async function GET(req: Request) {
  const { tenant, user } = await requireManager();
  const sp = new URL(req.url).searchParams;
  const type = sp.get("type") === "annee" ? "annee" : "mois";
  const periode = sp.get("periode") ?? "";
  if (!/^\d{4}(-\d{2})?$/.test(periode)) return new Response("Période invalide", { status: 400 });
  try {
    const texte = await archivePeriode(tenant.id, tenant.name, type, periode);
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "export", message: `Archive fiscale ${type === "mois" ? "mensuelle" : "annuelle"} ${periode}` });
    return new Response(texte, { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="archive-fiscale-${periode}.json"` } });
  } catch (e) { return new Response((e as Error).message, { status: 409 }); }
}
