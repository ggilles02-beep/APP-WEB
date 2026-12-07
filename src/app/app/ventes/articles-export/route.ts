import { requireUser } from "@/lib/auth";
import { readFilters } from "@/lib/encaissements";
import { articlesVendus } from "@/lib/articles-vendus";
import { formatVat } from "@/lib/metiers";

export async function GET(req: Request) {
  const { tenant } = await requireUser();
  const f = readFilters(Object.fromEntries(new URL(req.url).searchParams));
  const rows = await articlesVendus(tenant.id, f);
  const n = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  const esc = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [
    "Article;Catégorie;Quantité;Tickets;TVA;Remises;Total HT;Total TTC",
    ...rows.map((r) =>
      [r.label, r.category ?? "", String(r.qty).replace(".", ","), String(r.tickets), formatVat(r.vatRate), n(r.discount), n(r.ht), n(r.total)]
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
