import { ZoneAjustee } from "@/components/ZoneAjustee";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { formatVat } from "@/lib/metiers";
import { readFilters } from "@/lib/encaissements";
import { articlesVendus } from "@/lib/articles-vendus";
import { PeriodFilter } from "@/components/PeriodFilter";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { perimetreVentes, ticketsDuPerimetre } from "@/lib/ventes-perimetre";

export default async function ArticlesVendusPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireUser();
  const sp = await searchParams;
  const f = readFilters(sp);
  const per = await perimetreVentes(tenant.settings, d, sp.etab);
  const rows = await articlesVendus(tenant.id, f, await ticketsDuPerimetre(tenant.id, tenant.settings, per, f.from, f.to));
  const total = rows.reduce((a, r) => a + r.total, 0);
  const ht = rows.reduce((a, r) => a + r.ht, 0);

  return (
    <>
      <div className="row">
        <h1>Articles vendus</h1>
        <span className="spacer" />
        <a className="btn" href={`/app/ventes/articles-export?du=${f.from}&au=${f.to}${per.param ? `&etab=${per.param}` : ""}`}>⬇ Exporter (Excel)</a>
      </div>
      <PeriodFilter base="/app/ventes/articles" from={f.from} to={f.to}>
        {per.autres && per.visibles.length > 1 && <ChoixEtablissements options={per.visibles} value={per.choix} />}
      </PeriodFilter>
      <div className="stats">
        <div className="card stat"><div className="muted">Chiffre d&apos;affaires TTC</div><div className="value">{euros(total)}</div></div>
        <div className="card stat"><div className="muted">Chiffre d&apos;affaires HT</div><div className="value">{euros(ht)}</div></div>
        <div className="card stat"><div className="muted">Articles différents</div><div className="value">{rows.length}</div></div>
      </div>
      <ZoneAjustee>
        <table className="list">
          <thead>
            <tr><th>Article</th><th>Catégorie</th><th className="num">Quantité</th><th className="num">Tickets</th><th className="num">TVA</th><th className="num">Remises</th><th className="num">Total HT</th><th className="num">Total TTC</th><th className="num">Part</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label + r.vatRate}>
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
        </table>
      </ZoneAjustee>
    </>
  );
}
