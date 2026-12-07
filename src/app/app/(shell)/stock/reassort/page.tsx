import Link from "next/link";
import { requireRight } from "@/lib/auth";
import { stockList } from "@/lib/stock";
import { socNum } from "@/lib/societe";
import { enVente, flag } from "@/lib/articles";
import { knownSuppliers, onOrder } from "@/lib/achats";
import { commandeDepuisReassort } from "../achats-actions";

/** Propositions de réassort : articles sous le seuil d'alerte, quantité proposée pour revenir à 2 × le seuil. */
export default async function Reassort({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const { user, tenant } = await requireRight("gestion");
  const { err } = await searchParams;
  const seuil = socNum(tenant.settings, "stock", "seuilAlerte");
  const [rows, ordered, suppliers] = await Promise.all([stockList(tenant.id), onOrder(tenant.id), knownSuppliers(tenant.id)]);
  const target = Math.max(1, seuil * 2);
  const props = rows
    .map((r) => {
      // Seuil propre à l'article (fiche article > Caractéristiques), sinon celui de la société.
      const own = typeof r.profile.seuilAlerte === "number" ? r.profile.seuilAlerte : null;
      return { ...r, seuil: own ?? seuil, target: own != null ? Math.max(1, own * 2) : target };
    })
    .filter((r) => r.active && enVente(r.profile) && !flag(r.profile, "exclureReassort") && (r.stock ?? 0) + (ordered.get(r.id) ?? 0) <= r.seuil)
    .map((r) => ({ ...r, ordered: ordered.get(r.id) ?? 0, proposed: Math.max(1, Math.ceil(r.target - (r.stock ?? 0) - (ordered.get(r.id) ?? 0))) }));
  return (
    <>
      <h1>Propositions de réassort</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>
        Articles dont le stock (plus ce qui est déjà en commande) est au seuil d&apos;alerte ou en dessous ({seuil}). La quantité proposée ramène le stock à {target}. Le seuil se règle dans Paramètres société › Stock, ou article par article dans sa fiche. Les articles cochés « Exclure du réassort » ne sont jamais proposés.
      </p>
      {err === "vide" && <p className="error">Coche au moins un article avec une quantité.</p>}
      <form action={commandeDepuisReassort}>
        <table className="list">
          <thead><tr><th>Article</th><th>Catégorie</th><th className="num">Stock</th><th className="num">En commande</th><th className="num">À commander</th><th className="num">Prix d&apos;achat HT</th></tr></thead>
          <tbody>
            {props.map((r) => (
              <tr key={r.id}>
                <td><input type="hidden" name="line_product" value={r.id} /><Link href={`/app/stock/article?id=${r.id}`}>{r.name}</Link>{r.sku && <small className="muted"> · {r.sku}</small>}</td>
                <td>{r.category ?? "—"}</td>
                <td className="num" style={{ color: (r.stock ?? 0) <= 0 ? "#dc2626" : "#d97706", fontWeight: 600 }}>{r.stock}</td>
                <td className="num">{r.ordered || "—"}</td>
                <td className="num"><input name="line_qty" inputMode="decimal" defaultValue={r.proposed} className="qty-in" aria-label={`Quantité à commander : ${r.name}`} /></td>
                <td className="num"><input name="line_cost" inputMode="decimal" defaultValue={r.cost != null ? (r.cost / 100).toFixed(2).replace(".", ",") : ""} className="qty-in" aria-label="Prix d'achat" /></td>
              </tr>
            ))}
            {!props.length && <tr><td colSpan={6} className="muted">Rien à réapprovisionner : tous les articles sont au-dessus du seuil.</td></tr>}
          </tbody>
        </table>
        {props.length > 0 && user.role === "gerant" && (
          <div className="card row" style={{ marginTop: "1rem", alignItems: "flex-end" }}>
            <div className="field" style={{ margin: 0, flex: 1, minWidth: 220 }}>
              <label htmlFor="supplier">Fournisseur de la commande</label>
              <input id="supplier" name="supplier" list="suppliers" placeholder="À préciser" />
              <datalist id="suppliers">{suppliers.map((s) => <option key={s} value={s} />)}</datalist>
            </div>
            <button className="btn btn-primary">Créer la commande (brouillon)</button>
            <span className="muted" style={{ fontSize: ".85rem" }}>Mets 0 pour exclure un article.</span>
          </div>
        )}
      </form>
    </>
  );
}
