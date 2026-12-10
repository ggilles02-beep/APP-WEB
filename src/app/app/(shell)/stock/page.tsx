import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { requireRight } from "@/lib/auth";
import { socNum } from "@/lib/societe";
import { euros } from "@/lib/money";
import { stockList } from "@/lib/stock";
import { stockAttendu } from "@/lib/annonces";
import { dimCritFrom, dimInfos, dimOptions, hasDimCrit, matchDims } from "@/lib/dimfiltre";
import { DimSelects } from "@/components/DimSelects";

export default async function StockDisponible({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireRight("gestion");
  const LOW_STOCK = socNum(tenant.settings, "stock", "seuilAlerte");
  const sp = await searchParams;
  const { q = "", filtre = "" } = sp;
  const dc = dimCritFrom(sp);
  const dopts = dimOptions(tenant.settings, tenant.metier);
  let rows = await stockList(tenant.id);
  const attendu = await stockAttendu(tenant.id);
  if (hasDimCrit(dc)) { const di = await dimInfos(tenant.id); rows = rows.filter((r) => matchDims(di.get(r.id), dc)); }
  if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q.toLowerCase()) || r.sku?.toLowerCase().includes(q.toLowerCase()));
  if (filtre === "rupture") rows = rows.filter((r) => (r.stock ?? 0) <= 0);
  if (filtre === "faible") rows = rows.filter((r) => (r.stock ?? 0) > 0 && (r.stock ?? 0) <= LOW_STOCK);

  return (
    <>
      <h1>Stock disponible</h1>
      {!tenant.settings.modules.stock && (
        <p className="error">Le module Stock est désactivé. Active-le dans Paramètres pour que les ventes décomptent le stock.</p>
      )}
      <form className="card row" style={{ marginBottom: "1rem", alignItems: "flex-end", flexWrap: "wrap" }}>
        <div style={{ flex: 1 }}><label>Article ou référence</label><input name="q" defaultValue={q} placeholder="Rechercher…" /></div>
        <div>
          <label>Afficher</label>
          <select name="filtre" defaultValue={filtre}>
            <option value="">Tous les articles</option>
            <option value="faible">Stock faible (≤ {LOW_STOCK})</option>
            <option value="rupture">En rupture</option>
          </select>
        </div>
        <DimSelects opts={dopts} values={dc} idPrefix="sd" />
        <button className="btn btn-primary">Afficher</button>
      </form>
      <ZoneAjustee>
        <table className="list">
          <thead>
            <tr><th>Article</th><th>Catégorie</th><th>Réf.</th><th className="num">Stock</th><th className="num" title="Annoncé par les fournisseurs, pas encore reçu">Attendu</th><th className="num">Prix vente TTC</th><th className="num">Prix d&apos;achat HT</th><th className="num">Valeur (achat)</th><th></th></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const s = r.stock ?? 0;
              const color = s <= 0 ? "#dc2626" : s <= LOW_STOCK ? "#d97706" : undefined;
              return (
                <tr key={r.id}>
                  <td><Link href={`/app/stock/article?id=${r.id}`}>{r.name}</Link></td>
                  <td>{r.category ?? "—"}</td>
                  <td className="muted">{r.sku}</td>
                  <td className="num"><b style={{ color }}>{s.toLocaleString("fr-FR")}</b></td>
                  <td className="num muted">{attendu.get(r.id) ? <Link href="/app/achats/annonces?statut=annoncee">{attendu.get(r.id)!.toLocaleString("fr-FR")}</Link> : ""}</td>
                  <td className="num">{euros(r.price)}</td>
                  <td className="num">{r.cost != null ? euros(r.cost) : <span className="muted">—</span>}</td>
                  <td className="num">{r.valueCost != null ? euros(r.valueCost) : <span className="muted">—</span>}</td>
                  <td className="num"><Link href={`/app/stock/article?id=${r.id}`}>Fiche</Link></td>
                </tr>
              );
            })}
            {!rows.length && (
              <tr><td colSpan={9} className="muted">Aucun article suivi en stock. Renseigne un stock dans la fiche d&apos;un article pour commencer.</td></tr>
            )}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
