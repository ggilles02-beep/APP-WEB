import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { ecrituresNegoce } from "@/lib/echanges-serveur";
import { todayParis } from "@/lib/encaissements";

const valid = (d: string | null, def: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : def);
/** Écritures comptables des factures et avoirs négoce sur une période (CSV). */
export async function GET(req: Request) {
  const { tenant, user } = await requireManager();
  const sp = new URL(req.url).searchParams;
  const today = todayParis();
  const du = valid(sp.get("du"), today.slice(0, 8) + "01"), au0 = valid(sp.get("au"), today), au = au0 < du ? du : au0;
  const r = await ecrituresNegoce(tenant.id, tenant.settings, du, au);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "export", message: `Écritures comptables négoce du ${du} au ${au} (${r.rows.length} lignes)` });
  return new Response(r.csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="ecritures-negoce_${du}_${au}.csv"` } });
}
