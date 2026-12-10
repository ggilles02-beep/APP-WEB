import { ZoneAjustee } from "@/components/ZoneAjustee";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { stockList } from "@/lib/stock";

export default async function Valorisation() {
  const { tenant } = await requireRight("gestion");
  const rows = await stockList(tenant.id);
  const byCat = new Map<string, { qty: number; cost: number; sale: number; missingCost: number; refs: number }>();
  for (const r of rows) {
    const k = r.category ?? "Sans catégorie";
    const c = byCat.get(k) ?? { qty: 0, cost: 0, sale: 0, missingCost: 0, refs: 0 };
    c.refs += 1;
    c.qty += Math.max(0, r.stock ?? 0);
    c.sale += r.valueSale;
    if (r.valueCost != null) c.cost += r.valueCost;
    else if ((r.stock ?? 0) > 0) c.missingCost += 1;
    byCat.set(k, c);
  }
  const t = [...byCat.values()].reduce(
    (a, c) => ({ qty: a.qty + c.qty, cost: a.cost + c.cost, sale: a.sale + c.sale, missing: a.missing + c.missingCost }),
    { qty: 0, cost: 0, sale: 0, missing: 0 },
  );

  return (
    <>
      <h1>Valorisation du stock</h1>
      <div className="stats">
        <div className="card stat"><div className="muted">Valeur au prix d&apos;achat (HT)</div><div className="value">{euros(t.cost)}</div></div>
        <div className="card stat"><div className="muted">Valeur au prix de vente (HT)</div><div className="value">{euros(t.sale)}</div></div>
        <div className="card stat"><div className="muted">Marge potentielle</div><div className="value">{euros(t.sale - t.cost)}</div></div>
        <div className="card stat"><div className="muted">Unités en stock</div><div className="value">{t.qty.toLocaleString("fr-FR")}</div></div>
      </div>
      {t.missing > 0 && (
        <p className="error">{t.missing} article(s) en stock n&apos;ont pas de prix d&apos;achat : renseigne-le dans leur fiche pour une valorisation complète.</p>
      )}
      <ZoneAjustee>
        <table className="list">
          <thead><tr><th>Catégorie</th><th className="num">Articles</th><th className="num">Unités</th><th className="num">Valeur achat HT</th><th className="num">Valeur vente HT</th><th className="num">Marge</th></tr></thead>
          <tbody>
            {[...byCat.entries()].map(([k, c]) => (
              <tr key={k}>
                <td>{k}</td>
                <td className="num">{c.refs}</td>
                <td className="num">{c.qty.toLocaleString("fr-FR")}</td>
                <td className="num">{euros(c.cost)}{c.missingCost ? <span className="muted"> *</span> : ""}</td>
                <td className="num">{euros(c.sale)}</td>
                <td className="num">{euros(c.sale - c.cost)}</td>
              </tr>
            ))}
            {!byCat.size && <tr><td colSpan={6} className="muted">Aucun article suivi en stock.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
