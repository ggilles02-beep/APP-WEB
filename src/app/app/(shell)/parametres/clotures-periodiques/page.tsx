import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { periodes } from "@/lib/clotures-periodiques";
import { euros } from "@/lib/money";
import { cloturer } from "./actions";

const NOM_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const libelle = (type: string, p: string) => (type === "annee" ? `Année ${p}` : `${NOM_MOIS[Number(p.slice(5)) - 1]} ${p.slice(0, 4)}`);

/** Clôtures mensuelles et annuelles (NF525, étape 3) : s'ajoutent aux clôtures journalières, ne touchent pas aux tickets. Gérant. */
export default async function CloturesPeriodiques() {
  const { user, tenant } = await requireUser();
  if (user.role !== "gerant") redirect("/app?refus=1");
  const { lignes } = await periodes(tenant.id);
  const aff = [...lignes].sort((a, b) => (a.type === b.type ? b.periode.localeCompare(a.periode) : a.type === "annee" ? -1 : 1));
  return (
    <>
      <h1>Clôtures mensuelles et annuelles</h1>
      <div className="grille-scroll">
        <table className="list">
          <thead><tr><th>Période</th><th className="r">Tickets</th><th className="r">Total net</th><th className="r">Grand total perpétuel</th><th>État</th><th /></tr></thead>
          <tbody>
            {aff.map((l) => (
              <tr key={`${l.type}-${l.periode}`}>
                <td>{l.type === "annee" ? <b>{libelle(l.type, l.periode)}</b> : libelle(l.type, l.periode)}</td>
                <td className="r">{l.nb}</td>
                <td className="r">{euros(l.cloture ? l.cloture.totalCents : l.total)}</td>
                <td className="r">{l.cloture ? euros(l.cloture.grandTotalCents) : "—"}</td>
                <td>{l.statut === "faite" ? <span className="badge" style={{ background: "#dcfce7", color: "#166534" }}>Clôturée</span> : l.statut === "en_cours" ? <span className="muted">En cours</span> : l.statut === "bloquee" ? <span className="muted">{l.raison}</span> : <span className="badge" style={{ background: "#fef3c7", color: "#b45309" }}>À clôturer</span>}</td>
                <td>{l.statut === "faite" && <a className="btn" href={`/app/archive-fiscale?type=${l.type}&periode=${l.periode}`}>Archive</a>}{l.statut === "ouvrable" && <form action={cloturer}><input type="hidden" name="type" value={l.type} /><input type="hidden" name="periode" value={l.periode} /><button className="btn">Clôturer</button></form>}</td>
              </tr>
            ))}
            {!aff.length && <tr><td colSpan={6} className="muted">Aucun ticket.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
