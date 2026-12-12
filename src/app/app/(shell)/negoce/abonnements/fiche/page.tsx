import { dimOptions } from "@/lib/dimfiltre";
import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { NegoceLines } from "@/components/NegoceLines";
import { socNum } from "@/lib/societe";
import { PERIODES, STATUTS_ABO } from "@/lib/abonnements";
import { clientsNegoce, aujourdhui, produitsNegoce } from "@/lib/negoce-serveur";
import { ligneHt, refDoc, statut } from "@/lib/negoce";
import { changerStatutAbonnement, enregistrerAbonnement, genererAbonnements } from "../actions";

const fr = (d?: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const ERR: Record<string, string> = { client: "Choisis un client.", lignes: "Ajoute au moins une ligne." };

/** Fiche d'un abonnement : contrat, lignes facturées à chaque échéance, historique des factures. */
export default async function FicheAbonnement({ searchParams }: { searchParams: Promise<{ id?: string; err?: string; ok?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const a = sp.id ? await db.query.abonnements.findFirst({ where: and(eq(schema.abonnements.id, sp.id), eq(schema.abonnements.tenantId, tenant.id)) }) : undefined;
  const [products, clients, ech] = await Promise.all([
    produitsNegoce(tenant.id), clientsNegoce(tenant.id),
    a ? db.query.abonnementEcheances.findMany({ where: eq(schema.abonnementEcheances.abonnementId, a.id), orderBy: desc(schema.abonnementEcheances.periode) }) : Promise.resolve([]),
  ]);
  const docIds = ech.map((e) => e.docId).filter((x): x is string => !!x);
  const factures = docIds.length ? await db.query.salesDocs.findMany({ where: and(eq(schema.salesDocs.tenantId, tenant.id), inArray(schema.salesDocs.id, docIds)) }) : [];
  const fa = new Map(factures.map((f) => [f.id, f]));
  const st = a ? STATUTS_ABO[a.statut] : null;
  const edit = ecrire && (!a || a.statut === "actif" || a.statut === "suspendu");
  const initial = (a?.lines ?? []).map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, priceCents: l.priceCents, remisePct: l.remisePct }));
  const dis = !edit;
  return (
    <>
      <h1>{a ? `Abonnement ${a.customerName}` : "Nouvel abonnement"} {st && <span className="badge" style={{ color: st.color, background: st.bg, marginLeft: ".4rem" }}>{st.label}</span>}</h1>
      {sp.err && ERR[sp.err] && <p className="error">{ERR[sp.err]}</p>}
      {sp.ok && <p className="ok">Enregistré.</p>}
      <form action={enregistrerAbonnement}>
        {a && <input type="hidden" name="id" value={a.id} />}
        <div className="card row filtres-1l" style={{ alignItems: "flex-end", flexWrap: "wrap", marginBottom: ".4rem" }}>
          <div className="field"><label htmlFor="n-client">Client</label>
            <select id="n-client" name="customerId" defaultValue={a?.customerId ?? ""} disabled={dis} required><option value="">—</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div className="field"><label htmlFor="ab-l">Libellé</label><input id="ab-l" name="label" defaultValue={a?.label ?? ""} maxLength={80} disabled={dis} /></div>
          <div className="field"><label htmlFor="ab-p">Périodicité</label>
            <select id="ab-p" name="periodicite" defaultValue={a?.periodicite ?? "mensuelle"} disabled={dis}>{Object.entries(PERIODES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
          <div className="field"><label htmlFor="ab-j">Jour</label><input id="ab-j" name="jour" type="number" min={1} max={28} defaultValue={a?.jour ?? (socNum(tenant.settings, "abonnements", "jour") || 1)} style={{ width: "4.5rem" }} disabled={dis} /></div>
          <div className="field"><label htmlFor="n-date">Début</label><input id="n-date" name="dateDebut" type="date" defaultValue={a?.dateDebut ?? aujourdhui()} disabled={!!a || dis} /></div>
          <div className="field"><label htmlFor="ab-f">Fin</label><input id="ab-f" name="dateFin" type="date" defaultValue={a?.dateFin ?? ""} disabled={dis} /></div>
          <div className="field"><label htmlFor="ab-d">Délai de paiement (j)</label><input id="ab-d" name="delai" type="number" min={0} max={180} defaultValue={a?.delaiJours ?? socNum(tenant.settings, "abonnements", "delaiJours")} style={{ width: "5.5rem" }} disabled={dis} /></div>
          <div className="field" style={{ flex: 1 }}><label htmlFor="ab-n">Remarque</label><input id="ab-n" name="note" defaultValue={a?.note ?? ""} disabled={dis} /></div>
        </div>
        <NegoceLines dimOpts={dimOptions(tenant.settings, tenant.metier)} products={products} initial={initial} readOnly={dis} />
        <div className="soc-actions" style={{ marginTop: ".5rem" }}>
          {edit && <button className="btn btn-primary">Enregistrer</button>}
          <Link className="btn" href="/app/negoce/abonnements" data-pleine-page>Fermer</Link>
          {a && <span className="muted">Prochaine facture : {a.statut === "actif" ? fr(a.prochaine) : "—"} · {euros(a.lines.reduce((t, l) => t + ligneHt(l), 0))} HT</span>}
        </div>
      </form>
      {a && ecrire && (
        <div className="soc-actions" style={{ marginTop: ".5rem", flexWrap: "wrap" }}>
          {a.statut === "actif" && <form action={genererAbonnements}><input type="hidden" name="id" value={a.id} /><button className="btn">Générer les factures dues</button></form>}
          {a.statut === "actif" && <form action={changerStatutAbonnement}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="action" value="suspendre" /><button className="btn">Suspendre</button></form>}
          {a.statut === "suspendu" && <form action={changerStatutAbonnement}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="action" value="reprendre" /><button className="btn btn-primary">Reprendre</button></form>}
          {(a.statut === "actif" || a.statut === "suspendu") && <form action={changerStatutAbonnement}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="action" value="resilier" /><button className="btn btn-danger">Résilier</button></form>}
        </div>
      )}
      {a && (
        <>
          <h2>Factures générées</h2>
          <table className="list an-liste">
            <thead><tr><th>Échéance</th><th>Facture</th><th className="num">TTC</th><th>Statut</th></tr></thead>
            <tbody>
              {ech.map((e) => { const f = e.docId ? fa.get(e.docId) : undefined; const s = f ? statut("facture", f.status) : null; return (
                <tr key={e.id}><td>{fr(e.periode)}</td>
                  <td>{f ? <Link href={`/app/negoce/fiche?id=${f.id}&lecture=1&retour=/app/negoce/abonnements/fiche?id=${a.id}`} data-pleine-page>{refDoc("facture", f.number)}</Link> : "—"}</td>
                  <td className="num">{f ? euros(f.totalTtcCents) : ""}</td><td>{s && <span className="badge" style={{ color: s.color, background: s.bg }}>{s.label}</span>}</td></tr>
              ); })}
              {!ech.length && <tr><td colSpan={4} className="muted">Aucune facture pour l'instant.</td></tr>}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
