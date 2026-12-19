import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { socBool } from "@/lib/societe";
import { PERIODES, STATUTS_ABO, estPeriode } from "@/lib/abonnements";
import { genererEcheances } from "@/lib/abonnements-serveur";
import { ligneHt } from "@/lib/negoce";
import { aujourdhui } from "@/lib/negoce-serveur";
import { genererAbonnements } from "./actions";

const fr = (d?: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const VUES: Record<string, string> = { actifs: "Actifs", suspendu: "Suspendus", resilie: "Résiliés", termine: "Terminés", tous: "Tous" };

/** Abonnements : contrats de facturation récurrente. Les factures échues se créent à l'ouverture de la liste. */
export default async function Abonnements({ searchParams }: { searchParams: Promise<{ vue?: string; q?: string; gen?: string }> }) {
  const { tenant, ecrire, user } = await requireRight("gestion");
  const sp = await searchParams;
  const vue = sp.vue && sp.vue in VUES ? sp.vue : "actifs", q = (sp.q ?? "").trim().toLowerCase();
  const auto = ecrire && socBool(tenant.settings, "abonnements", "auto") ? (await genererEcheances(tenant.id, user)).length : 0;
  const tous = await db.query.abonnements.findMany({ where: eq(schema.abonnements.tenantId, tenant.id), orderBy: asc(schema.abonnements.prochaine) });
  const liste = tous.filter((a) => (vue === "tous" || (vue === "actifs" ? a.statut === "actif" : a.statut === vue)) && (!q || `${a.customerName} ${a.label}`.toLowerCase().includes(q)));
  const j = aujourdhui();
  const gen = auto + (Number(sp.gen) || 0);
  const mensuel = tous.filter((a) => a.statut === "actif").reduce((s, a) => s + a.lines.reduce((t, l) => t + ligneHt(l), 0) / (estPeriode(a.periodicite) ? PERIODES[a.periodicite].mois : 1), 0);
  return (
    <>
      <h1>Abonnements</h1>
      <div className="stats">
        <div className="stat"><span>Actifs</span><b>{tous.filter((a) => a.statut === "actif").length}</b></div>
        <div className="stat"><span>Revenu mensuel HT</span><b>{euros(Math.round(mensuel))}</b></div>
        <div className="stat"><span>À facturer</span><b>{tous.filter((a) => a.statut === "actif" && a.prochaine <= j).length}</b></div>
        {gen > 0 && <div className="stat"><span>Factures générées</span><b>{gen}</b></div>}
      </div>
      <form data-filtres className="card row filtres-1l" style={{ alignItems: "flex-end", marginBottom: ".4rem" }}>
        <div className="field"><label htmlFor="a-v">Vue</label><select id="a-v" name="vue" defaultValue={vue}>{Object.entries(VUES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field"><label htmlFor="a-q">Client</label><input id="a-q" name="q" defaultValue={sp.q ?? ""} /></div>
        {ecrire && <Link className="btn btn-primary" href="/app/negoce/abonnements/fiche" data-pleine-page>Nouvel abonnement</Link>}
      </form>
      {ecrire && <form action={genererAbonnements} style={{ marginBottom: ".4rem" }}><button className="btn">Générer les factures dues</button></form>}
      <table className="list an-liste">
        <thead><tr><th>Client</th><th>Libellé</th><th>Périodicité</th><th className="num">HT / échéance</th><th>Prochaine</th><th>Fin</th><th className="num">Factures</th><th>Statut</th></tr></thead>
        <tbody>
          {liste.map((a) => {
            const st = STATUTS_ABO[a.statut];
            return (
              <tr key={a.id}>
                <td><Link href={`/app/negoce/abonnements/fiche?id=${a.id}`} data-pleine-page>{a.customerName}</Link></td><td>{a.label || "—"}</td>
                <td>{estPeriode(a.periodicite) ? PERIODES[a.periodicite].label : a.periodicite}</td>
                <td className="num">{euros(a.lines.reduce((t, l) => t + ligneHt(l), 0))}</td>
                <td>{a.statut === "actif" ? fr(a.prochaine) : "—"}</td><td>{fr(a.dateFin)}</td><td className="num">{a.nbFactures}</td>
                <td><span className="badge" style={{ color: st?.color, background: st?.bg }}>{st?.label ?? a.statut}</span></td>
              </tr>
            );
          })}
          {!liste.length && <tr><td colSpan={8} className="muted">Aucun abonnement.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
