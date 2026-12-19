import { requireUser } from "@/lib/auth";
import { TABLES, lignes, texteCellule } from "@/lib/tables";
import { logEvent } from "@/lib/events";

/** Export CSV d'une table (gérant seulement, données de l'entreprise, 50 000 lignes au plus). */
export async function GET(req: Request) {
  const { user, tenant, d } = await requireUser();
  if (!d.gerant) return new Response("Réservé au gérant", { status: 403 });
  const url = new URL(req.url);
  const t = TABLES.find((x) => x.nom === url.searchParams.get("t"));
  if (!t) return new Response("Table inconnue", { status: 404 });
  const esc = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const out: string[] = [];
  let cols: string[] = [];
  for (let page = 1; page <= 10; page++) {
    const r = await lignes(t, tenant.id, { q: url.searchParams.get("q") ?? undefined, tri: url.searchParams.get("tri") ?? undefined, sens: url.searchParams.get("sens") ?? undefined, page, taille: 5000 });
    if (page === 1) { cols = r.cols.map((c) => c.nom); out.push(cols.map(esc).join(";")); }
    for (const row of r.rows) out.push(cols.map((c) => esc(texteCellule(row[c]))).join(";"));
    if (r.rows.length < 5000) break;
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "export", message: `Export CSV de la table ${t.nom} (${out.length - 1} lignes)` });
  return new Response("﻿" + out.join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${t.nom}.csv"` } });
}
