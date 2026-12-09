import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { DOMAINES, MES_MODELES, PERIODES, modelesPour, type Modele } from "@/lib/analyses-modeles";
import { Icon } from "@/components/Icon";

const ICONES: Record<string, string> = { Ventes: "ventes", "Palmarès": "stats", "Panier moyen": "ventes", Articles: "articles", Dimensions: "stats", Marges: "valorisation", Clients: "clients", "Caisse et règlements": "reglements", Personnel: "vendeur", Restauration: "salle", Stock: "stock" };

function Ligne({ m }: { m: Modele }) {
  return (
    <tr>
      <td className="an-l-nom"><Link href={`/app/statistiques/analyse?modele=${m.id}`}>{m.nom}</Link></td>
      <td className="an-l-desc">{m.description}</td>
      <td className="an-l-per">{PERIODES[m.periode]}</td>
      <td className="an-l-act">
        <Link className="btn btn-primary" href={`/app/statistiques/analyse?modele=${m.id}`}>Ouvrir</Link>
        <Link className="btn" href={`/app/statistiques/analyse?modele=${m.id}&adapter=1`}>{m.perso ? "Modifier" : MES_MODELES ? "Créer mon modèle" : "Adapter"}</Link>
      </td>
    </tr>
  );
}

function Liste({ titre, icone, list, id }: { titre: string; icone: string; list: Modele[]; id?: string }) {
  return (
    <tbody id={id}>
      <tr className="an-l-dom"><th colSpan={4}><Icon name={icone} /> {titre} <span className="muted">({list.length})</span></th></tr>
      {list.map((m) => <Ligne key={m.id} m={m} />)}
    </tbody>
  );
}

/** Catalogue des analyses : modèles fournis par domaine, et modèles du commerce. */
export default async function Statistiques({ searchParams }: { searchParams: Promise<{ supprime?: string; mes?: string }> }) {
  const { tenant } = await requireUser();
  const sp = await searchParams;
  const all = modelesPour(tenant.metier, tenant.settings.modules);
  const mes = MES_MODELES ? tenant.settings.analyses ?? [] : [];
  return (
    <>
      <h1>Analyses</h1>
      <p className="muted">Choisis une analyse prête à l&apos;emploi, puis adapte-la si besoin : période, filtres, regroupements, colonnes et graphique.</p>
      {sp.supprime && <p className="ok">Modèle supprimé.</p>}
      <table className="list an-liste">
        <thead><tr><th>Analyse</th><th>Description</th><th>Période</th><th /></tr></thead>
        {!MES_MODELES ? null : mes.length ? <Liste id="mes-modeles" titre="Mes modèles" icone="stats" list={mes} /> : (
          <tbody id="mes-modeles"><tr className="an-l-dom"><th colSpan={4}><Icon name="stats" /> Mes modèles</th></tr><tr><td colSpan={4} className="muted">Aucun pour l&apos;instant : ouvre un modèle, adapte-le et clique sur « Enregistrer comme mon modèle ».</td></tr></tbody>
        )}
        {(!sp.mes || !MES_MODELES) && DOMAINES.map((d) => {
          const list = all.filter((m) => m.domaine === d);
          return list.length ? <Liste key={d} titre={d} icone={ICONES[d] ?? "stats"} list={list} /> : null;
        })}
      </table>
    </>
  );
}
