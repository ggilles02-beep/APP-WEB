import { requireUser } from "@/lib/auth";
import { readFilters } from "@/lib/encaissements";
import { articlesVendus } from "@/lib/articles-vendus";
import { formatVat } from "@/lib/metiers";
import { idsSelonCriteres, lireCriteresTickets } from "@/lib/tickets-filtres";

export async function GET(req: Request) {
  const { tenant, d } = await requireUser();
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const c = await lireCriteresTickets(tenant.id, tenant.settings, d, sp);
  const f = { ...readFilters(sp), from: c.du, to: c.au };
  const rows = await articlesVendus(tenant.id, f, await idsSelonCriteres(tenant.id, tenant.settings, c));
  const n = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  const esc = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [
    "Code article;Article;Dimensions;Catégorie;Vendeur;Caisse;Quantité;Tickets;TVA;Remises;Total HT;Total TTC",
    ...rows.map((r) =>
      [r.code ?? "", r.label, (r.variant?.values ?? []).join(" / "), r.category ?? "", r.vendeurs, r.caisses, String(r.qty).replace(".", ","), String(r.tickets), formatVat(r.vatRate), n(r.discount), n(r.ht), n(r.total)]
        .map(esc)
        .join(";"),
    ),
  ];
  return new Response("﻿" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="articles_vendus_${f.from}_${f.to}.csv"`,
    },
  });
}
