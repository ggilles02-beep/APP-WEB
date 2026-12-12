import { ZoneAjustee } from "@/components/ZoneAjustee";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { formatVat } from "@/lib/metiers";
import { readFilters } from "@/lib/encaissements";
import { articlesVendus } from "@/lib/articles-vendus";
import { FiltresTickets } from "@/components/FiltresTickets";
import { idsSelonCriteres, lireCriteresTickets } from "@/lib/tickets-filtres";

/** Articles vendus : mêmes critères que Consultation des tickets, haut serré (GYL 11 déc.). */
export default async function ArticlesVendusPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireUser();
  const sp = await searchParams;
  const c = await lireCriteresTickets(tenant.id, tenant.settings, d, sp);
  const f = { ...readFilters(sp), from: c.du, to: c.au };
  const rows = await articlesVendus(tenant.id, f, await idsSelonCriteres(tenant.id, tenant.settings, c));
  const total = rows.reduce((a, r) => a + r.total, 0);
  const ht = rows.reduce((a, r) => a + r.ht, 0);
  const qte = rows.reduce((a, r) => a + r.qty, 0);
  const exp = new URLSearchParams(c.params).toString();

  return (
    <>
      <div className="row">
        <h1>Articles vendus</h1>
        <span className="spacer" />
        <span className="av-totaux">
          <span>CA TTC <b>{euros(total)}</b></span>
          <span>CA HT <b>{euros(ht)}</b></span>
          <span>Quantité <b>{qte.toLocaleString("fr-FR")}</b></span>
          <span>Articles <b>{rows.length}</b></span>
        </span>
        <a className="btn" href={`/app/ventes/articles-export?${exp}`}>⬇ Exporter (Excel)</a>
      </div>
      <FiltresTickets c={c} clients={tenant.settings.modules.clients} />
      <ZoneAjustee>
        <table className="list">
          <thead>
            <tr><th>Article</th><th>Catégorie</th><th className="num">Quantité</th><th className="num">Tickets</th><th className="num">TVA</th><th className="num">Remises</th><th className="num">Total HT</th><th className="num">Total TTC</th><th className="num">Part</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label + r.vatRate + (r.category ?? "")}>
                <td>{r.label}</td>
                <td>{r.category ?? "—"}</td>
                <td className="num">{r.qty.toLocaleString("fr-FR")}</td>
                <td className="num">{r.tickets}</td>
                <td className="num">{formatVat(r.vatRate)}</td>
                <td className="num">{r.discount ? euros(r.discount) : ""}</td>
                <td className="num">{euros(r.ht)}</td>
                <td className="num"><b>{euros(r.total)}</b></td>
                <td className="num">{total ? Math.round((r.total / total) * 100) : 0} %</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={9} className="muted">Aucune vente sur cette période.</td></tr>}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr style={{ fontWeight: 700 }}>
                <td colSpan={2}>Total</td>
                <td className="num">{rows.reduce((a, r) => a + r.qty, 0).toLocaleString("fr-FR")}</td>
                <td /><td />
                <td className="num">{euros(rows.reduce((a, r) => a + (r.discount || 0), 0))}</td>
                <td className="num">{euros(rows.reduce((a, r) => a + r.ht, 0))}</td>
                <td className="num">{euros(rows.reduce((a, r) => a + r.total, 0))}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </ZoneAjustee>
    </>
  );
}
