import Link from "next/link";
import { requireRight } from "@/lib/auth";
import { delaiInactif, delaiProspect } from "@/lib/crm";
import { genererRelances, relancesACreer } from "../actions";

/** Relances : clients sans achat depuis X jours et prospects sans contact depuis Y jours (délais réglés dans Administration › CRM). */
export default async function Relances({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const { ok } = await searchParams;
  const liste = await relancesACreer(tenant.id, delaiInactif(tenant.settings), delaiProspect(tenant.settings));
  return (
    <>
      <div className="row">
        <h1>Relances</h1>
        <span className="muted">Clients sans achat depuis {delaiInactif(tenant.settings)} j · prospects sans contact depuis {delaiProspect(tenant.settings)} j</span>
        <span className="spacer" />
        {ecrire && liste.length > 0 && <form action={genererRelances}><input type="hidden" name="retour" value="/app/crm/relances" /><button className="btn btn-primary">Créer les {liste.length} tâches</button></form>}
      </div>
      {ok && <p className="ok">✅ {ok} tâche(s) de relance créée(s).</p>}
      <table className="list an-liste">
        <thead><tr><th>Contact</th><th>Motif</th><th>Détail</th><th /></tr></thead>
        <tbody>
          {liste.map((r) => (
            <tr key={`${r.motif}${r.customerId}`}>
              <td><Link href={`/app/crm/contact?id=${r.customerId}`}>{r.nom}</Link></td>
              <td>{r.motif === "inactif" ? "Client inactif" : "Prospect à relancer"}</td><td>{r.detail}</td>
              <td className="num">{ecrire && <form action={genererRelances}><input type="hidden" name="customerId" value={r.customerId} /><input type="hidden" name="motif" value={r.motif} /><input type="hidden" name="retour" value="/app/crm/relances" /><button className="btn btn-sm">Créer la tâche</button></form>}</td>
            </tr>
          ))}
          {!liste.length && <tr><td colSpan={4} className="muted">Aucune relance à faire.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
