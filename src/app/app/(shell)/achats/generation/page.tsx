import Link from "next/link";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { propositionsParFournisseur } from "@/lib/achats";
import { genererCommandes } from "../actions";

/** Génération des commandes fournisseurs : propositions de réassort regroupées par fournisseur principal. */
export default async function Generation({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const { err } = await searchParams;
  const groupes = await propositionsParFournisseur(tenant);
  return (
    <>
      <h1>Génération des commandes fournisseurs</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>
        Les articles au seuil d&apos;alerte ou en dessous (en tenant compte de ce qui est déjà commandé) sont regroupés par fournisseur principal de la fiche article. Coche les fournisseurs : une commande brouillon est créée pour chacun, au tarif d&apos;achat du fournisseur. Pour ajuster les quantités article par article, passe par les <Link href="/app/stock/reassort">propositions de réassort</Link>.
      </p>
      {err === "vide" && <p className="error">Coche au moins un fournisseur.</p>}
      <form action={genererCommandes}>
        {groupes.map((g) => (
          <details key={g.fournisseur} className="card ach-groupe" open={groupes.length <= 3}>
            <summary>
              <label><input type="checkbox" name="fournisseur" value={g.fournisseur} defaultChecked /> <b>{g.fournisseur}</b></label>
              <span className="muted"> · {g.lignes.length} article(s) · {euros(g.lignes.reduce((s, l) => s + Math.round(l.qty * (l.costCents ?? 0)), 0))} HT</span>
            </summary>
            <table className="list an-liste">
              <thead><tr><th>Article</th><th>Code</th><th className="num">Stock</th><th className="num">En commande</th><th className="num">À commander</th><th className="num">Prix d&apos;achat HT</th><th className="num">Montant HT</th></tr></thead>
              <tbody>
                {g.lignes.map((l) => (
                  <tr key={l.productId}>
                    <td>{l.name}</td><td>{l.sku ?? "—"}</td>
                    <td className="num" style={{ color: l.stock <= 0 ? "#dc2626" : "#d97706" }}>{l.stock}</td>
                    <td className="num">{l.ordered || "—"}</td><td className="num">{l.qty}</td>
                    <td className="num">{l.costCents != null ? euros(l.costCents) : "—"}</td>
                    <td className="num">{euros(Math.round(l.qty * (l.costCents ?? 0)))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        ))}
        {!groupes.length && <p className="card muted">Rien à commander : tous les articles sont au-dessus du seuil d&apos;alerte.</p>}
        {groupes.length > 0 && ecrire && <div className="soc-actions" style={{ marginTop: "1rem" }}><button className="btn btn-primary">Générer les commandes cochées</button></div>}
      </form>
    </>
  );
}
