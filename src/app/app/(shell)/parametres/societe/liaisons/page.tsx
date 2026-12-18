import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { todayParis } from "@/lib/encaissements";
import { programmerEcritures } from "./actions";

/** Liaisons avec d'autres logiciels : écritures comptables des ventes (tickets et négoce) en fichier. */
export default async function Liaisons({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const today = todayParis(), first = today.slice(0, 8) + "01";
  const prog = await db.query.tachesPlanifiees.findFirst({ where: and(eq(schema.tachesPlanifiees.tenantId, tenant.id), eq(schema.tachesPlanifiees.type, "ecritures")) });
  return (
    <>
      <p className="muted soc-path">Administration › Gestion commerciale</p>
      <h1>Liaisons avec d&apos;autres logiciels</h1>
      {sp.ok && <p className="ok">Enregistré.</p>}
      <form action="/app/liaisons-fichier" method="get" className="card row filtres-1l" style={{ alignItems: "flex-end", marginBottom: ".5rem" }}>
        <b style={{ alignSelf: "center" }}>Écritures des factures et avoirs négoce</b>
        <div className="field"><label htmlFor="l-du">Du</label><input id="l-du" type="date" name="du" defaultValue={first} /></div>
        <div className="field"><label htmlFor="l-au">Au</label><input id="l-au" type="date" name="au" defaultValue={today} /></div>
        <button className="btn btn-primary">Télécharger (CSV)</button>
      </form>
      <form action="/app/societe-fichiers" method="get" className="card row filtres-1l" style={{ alignItems: "flex-end", marginBottom: ".5rem" }}>
        <input type="hidden" name="type" value="passation" />
        <b style={{ alignSelf: "center" }}>Écritures des tickets de caisse</b>
        <div className="field"><label htmlFor="t-du">Du</label><input id="t-du" type="date" name="du" defaultValue={first} /></div>
        <div className="field"><label htmlFor="t-au">Au</label><input id="t-au" type="date" name="au" defaultValue={today} /></div>
        <div className="field"><label htmlFor="t-fo">Format</label><select id="t-fo" name="format"><option value="csv">CSV</option><option value="txt">Texte à colonnes fixes</option></select></div>
        <button className="btn">Télécharger</button>
      </form>
      <div className="card row" style={{ alignItems: "center", gap: ".6rem" }}>
        <b>Export mensuel automatique</b>
        {prog ? <span className="muted">Programmé : le 2 de chaque mois, dans le dossier d&apos;échange — <Link href="/app/parametres/societe/echanges">Échanges de données</Link></span>
          : <form action={programmerEcritures}><button className="btn">Programmer le 2 de chaque mois</button></form>}
      </div>
      <p className="muted" style={{ marginTop: ".4rem" }}>Comptes, TVA et journal : <Link href="/app/parametres/societe/dossier?onglet=comptes">Comptes comptables</Link></p>
    </>
  );
}
