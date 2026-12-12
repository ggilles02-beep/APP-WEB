import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { apercuEpuration, diagnostic, proprietaireId, taillesTables } from "@/lib/maintenance";
import { epurerBase, optimiserBase } from "./actions";

const taille = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);
const Mdp = () => <div className="field"><label htmlFor="mdp">Mot de passe</label><input id="mdp" type="password" name="motDePasse" autoComplete="current-password" required aria-label="Ton mot de passe" /></div>;

/** Maintenance de la base : réservée au propriétaire de l'espace (GYL 12 déc.). */
export default async function Maintenance({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { user, tenant } = await requireUser();
  if (user.role !== "gerant" || (await proprietaireId(tenant.id)) !== user.id) redirect("/app?refus=1");
  const sp = await searchParams;
  const mois = Math.min(120, Math.max(3, Number(sp.mois) || 12)), jours = Math.min(3650, Math.max(7, Number(sp.jours) || 30));
  const [diag, ap, tailles] = await Promise.all([diagnostic(tenant.id), apercuEpuration(tenant.id, { moisJournal: mois, joursRapports: jours }), taillesTables()]);
  return (
    <>
      <h1>Maintenance de la base</h1>
      {sp.ok === "optimisee" && <p className="ok" role="status">Base optimisée.</p>}
      {sp.ok === "epuree" && <p className="ok" role="status">Épuration faite : {sp.j} ligne(s) de journal et {sp.r} rapport(s) supprimés. Une sauvegarde a été faite juste avant.</p>}
      {sp.err && <p className="error" role="alert">{sp.err}</p>}
      <div className="inv-cols">
        <section className="inv-bloc">
          <h2>Contrôles</h2>
          <table className="list"><tbody>
            {diag.map((d) => <tr key={d.cle}><td>{d.label}</td><td className="num" style={{ color: d.n ? "#b45309" : "#047857", fontWeight: 700 }}>{d.n}</td></tr>)}
          </tbody></table>
        </section>
        <section className="inv-bloc">
          <h2>Optimisation</h2>
          <form action={optimiserBase} className="inv-grille">
            <Mdp />
            <div><button className="btn btn-primary btn-sm">Optimiser la base</button></div>
          </form>
          <table className="list" style={{ marginTop: ".4rem" }}>
            <thead><tr><th>Table</th><th className="num">Lignes</th><th className="num">Taille</th></tr></thead>
            <tbody>{tailles.map((t) => <tr key={t.table}><td>{t.table}</td><td className="num">{t.lignes.toLocaleString("fr-FR")}</td><td className="num">{taille(t.octets)}</td></tr>)}</tbody>
          </table>
        </section>
        <section className="inv-bloc">
          <h2>Épurer la base</h2>
          <form method="get" className="inv-grille">
            <div className="field"><label htmlFor="mois">Journal, mois</label><input id="mois" name="mois" type="number" min={3} max={120} defaultValue={mois} /></div>
            <div className="field"><label htmlFor="jours">Rapports, jours</label><input id="jours" name="jours" type="number" min={7} max={3650} defaultValue={jours} /></div>
            <div><button className="btn btn-sm">Aperçu</button></div>
          </form>
          <form action={epurerBase} className="inv-grille" style={{ marginTop: ".4rem" }}>
            <input type="hidden" name="moisJournal" value={mois} /><input type="hidden" name="joursRapports" value={jours} />
            <label className="chk"><input type="checkbox" name="journal" /><span>Journal d&apos;activité de plus de {mois} mois : <b>{ap.journal}</b></span></label>
            <label className="chk"><input type="checkbox" name="rapports" /><span>Rapports enregistrés de plus de {jours} jours : <b>{ap.rapports}</b></span></label>
            <Mdp />
            <div className="field"><label htmlFor="conf">Confirmer</label><input id="conf" name="confirmation" placeholder="Tape EPURER" autoComplete="off" required /></div>
            <div><button className="btn btn-danger btn-sm">Épurer</button></div>
          </form>
        </section>
      </div>
    </>
  );
}
