import { requireRight } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { etablissementsFor } from "@/lib/societe";
import { stockLocal } from "@/lib/transferts";
import { lirePreference } from "@/app/app/preferences-actions";

/** Export CSV du stock local d'un établissement (mêmes filtres et mêmes droits que l'écran). */
export async function GET(req: Request) {
  const { user, tenant, d } = await requireRight("gestion");
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const { etablissements } = etablissementsFor(tenant.settings);
  const e = etablissements.find((x) => x.code === sp.etab && !x.closed);
  if (!e) return new Response("Établissement inconnu", { status: 404 });
  const pref = (await lirePreference("etablissement")) as string | null;
  const mien = etablissements.find((x) => x.code === pref && !x.closed)?.code ?? etablissements.find((x) => !x.closed)?.code;
  const permis = e.code === mien || (d.action("stockAutres") && (d.gerant || e.profile?.stockVisible !== "non"));
  if (!permis) return new Response("Accès refusé", { status: 403 });
  const { depots, rows } = await stockLocal(tenant.id, tenant.settings, e.code, { q: sp.q, dispo: sp.dispo, famille: sp.famille });
  const esc = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const nb = (n: number) => String(n).replace(".", ",");
  const out = [
    ["Code", "Article", "Dimension", "Famille", ...depots.map((x) => `${x.code} ${x.name}`), "Total", "Valeur PA"].join(";"),
    ...rows.map((r) => [r.code, r.article, r.dimension, r.famille, ...r.parDepot.map(nb), nb(r.total), nb(r.valeurCents / 100)].map((v) => esc(String(v))).join(";")),
  ];
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "export", message: `Export CSV du stock local ${e.code} (${rows.length} articles)` });
  return new Response("﻿" + out.join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="stock-local-${e.code}.csv"` } });
}
