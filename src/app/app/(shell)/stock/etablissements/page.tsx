import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { stockList } from "@/lib/stock";
import { etablissementsFor } from "@/lib/societe";

/** Stock disponible par établissement (un seul stock par commerce pour l'instant). */
export default async function ParEtablissement() {
  const { tenant } = await requireRight("gestion");
  const rows = await stockList(tenant.id);
  const { etablissements, depots } = etablissementsFor(tenant.settings);
  const main = etablissements[0];
  const qty = rows.reduce((s, r) => s + Math.max(0, r.stock ?? 0), 0);
  const value = rows.reduce((s, r) => s + (r.valueCost ?? 0), 0);
  const rupture = rows.filter((r) => (r.stock ?? 0) <= 0).length;
  return (
    <>
      <h1>Disponible article par établissement</h1>
      <table className="list">
        <thead><tr><th>Établissement</th><th>Dépôts</th><th className="num">Articles suivis</th><th className="num">Quantité en stock</th><th className="num">En rupture</th><th className="num">Valeur (prix d&apos;achat)</th></tr></thead>
        <tbody>
          {etablissements.map((e, i) => (
            <tr key={e.code}>
              <td><b>{e.code}</b> · {e.name}</td>
              <td>{depots.filter((d) => d.etablissement === e.code).map((d) => d.name).join(", ") || "—"}</td>
              <td className="num">{i === 0 ? rows.length : "—"}</td>
              <td className="num">{i === 0 ? qty.toLocaleString("fr-FR") : "—"}</td>
              <td className="num">{i === 0 ? rupture : "—"}</td>
              <td className="num">{i === 0 ? euros(value) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted" style={{ fontSize: ".85rem", marginTop: ".8rem" }}>
        Pour l&apos;instant tout le stock est rattaché à « {main?.name} ». Le stock séparé par établissement et par dépôt (avec les transferts) viendra avec le multi-établissements.
      </p>
    </>
  );
}
