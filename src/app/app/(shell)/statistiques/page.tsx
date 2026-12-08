import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { DOMAINES, PERIODES, modelesPour, type Modele } from "@/lib/analyses-modeles";
import { Icon } from "@/components/Icon";

const ICONES: Record<string, string> = { Ventes: "ventes", Articles: "articles", Dimensions: "stats", Marges: "valorisation", Clients: "clients", "Caisse et règlements": "reglements", Personnel: "vendeur", Restauration: "salle", Stock: "stock" };

function Carte({ m }: { m: Modele }) {
  return (
    <div className="card an-card">
      <Link href={`/app/statistiques/analyse?modele=${m.id}`} className="an-open">
        <b>{m.nom}</b>
        <small>{m.description}</small>
        <span className="an-meta">{PERIODES[m.periode]}{m.perso ? " · mon modèle" : ""}</span>
      </Link>
      <Link className="linkish" href={`/app/statistiques/analyse?modele=${m.id}&adapter=1`}>{m.perso ? "Modifier" : "Créer mon modèle à partir de celui-ci"}</Link>
    </div>
  );
}

/** Catalogue des analyses : modèles fournis par domaine, et modèles du commerce. */
export default async function Statistiques({ searchParams }: { searchParams: Promise<{ supprime?: string; mes?: string }> }) {
  const { tenant } = await requireUser();
  const sp = await searchParams;
  const all = modelesPour(tenant.metier, tenant.settings.modules);
  const mes = tenant.settings.analyses ?? [];
  return (
    <>
      <h1>Analyses</h1>
      <p className="muted">Choisis une analyse prête à l&apos;emploi, ou crée ton propre modèle à partir de l&apos;une d&apos;elles : période, filtres, regroupements, colonnes et graphique, puis enregistre-le.</p>
      {sp.supprime && <p className="ok">Modèle supprimé.</p>}
      <h2 id="mes-modeles"><Icon name="stats" /> Mes modèles</h2>
      {mes.length ? <div className="an-grid">{mes.map((m) => <Carte key={m.id} m={m} />)}</div> : <p className="muted">Aucun pour l&apos;instant : ouvre un modèle ci-dessous, adapte-le et clique sur « Enregistrer comme mon modèle ».</p>}
      {!sp.mes && DOMAINES.map((d) => {
        const list = all.filter((m) => m.domaine === d);
        if (!list.length) return null;
        return (
          <section key={d}>
            <h2><Icon name={ICONES[d] ?? "stats"} /> {d}</h2>
            <div className="an-grid">{list.map((m) => <Carte key={m.id} m={m} />)}</div>
          </section>
        );
      })}
    </>
  );
}
