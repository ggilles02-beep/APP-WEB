import { libellePaiement } from "@/lib/modes-paiement";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { dimensionsFor } from "@/lib/societe";
import { caissesFor, PAYMENT_LABELS } from "@/lib/metiers";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { AXES, GRAPHIQUES, MES_MODELES, MESURES, MODELES, PERIODES, formatMesure, lireConfig, modeleDepuis } from "@/lib/analyses-modeles";
import { perimetreVentes } from "@/lib/ventes-perimetre";
import { ChoixCaisse } from "@/components/ChoixCaisse";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { executer } from "@/lib/analyses";
import { enregistrerModele, supprimerModele } from "../actions";

type SP = Record<string, string | string[] | undefined>;

const fmt = formatMesure;

export default async function Analyse({ searchParams }: { searchParams: Promise<SP> }) {
  const { user, tenant, ecrire, d } = await requireUser();
  const raw = await searchParams;
  const sp = lireConfig(raw);
  const s = tenant.settings;
  const base = (s.analyses ?? []).find((m) => m.id === sp.modele) ?? MODELES.find((m) => m.id === sp.modele);
  if (!base) notFound();
  const m = modeleDepuis(base, sp);
  const per = await perimetreVentes(tenant.settings, d, m.filtres?.etab);
  m.filtres = { ...m.filtres, etab: per.choix.join(",") || undefined };
  const r = await executer(tenant, m, sp.du, sp.au);
  const mesures = m.mesures.map((k) => MESURES.find((x) => x.key === k)!).filter(Boolean);
  const dims = dimensionsFor(s, tenant.metier);
  const axeLabel = (k: string) => (k.startsWith("dim") ? dims.noms[Number(k.slice(3)) - 1] ?? k : AXES.find((a) => a.key === k)?.label ?? k);
  const axesDispo = AXES.filter((a) => a.sources.includes(m.source) && (!a.key.startsWith("dim") || (dims.actif && Number(a.key.slice(3)) <= dims.nb)));
  const canSave = ecrire && MES_MODELES;
  // Listes des filtres
  const [cats, users, prods] = await Promise.all([
    db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id), columns: { id: true, name: true } }),
    db.query.users.findMany({ where: eq(schema.users.tenantId, tenant.id), columns: { name: true } }),
    db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), columns: { profile: true } }),
  ]);
  const valeurs = (k: string) => [...new Set(prods.map((p) => p.profile[k]).filter((v): v is string => typeof v === "string" && !!v))].sort();
  const qs = new URLSearchParams(Object.entries(sp).filter(([k]) => k !== "ok" && k !== "adapter")).toString();
  const first = mesures.find((x) => x.key !== "rang") ?? mesures[0];
  const chart = m.graphique !== "aucun" && m.axes.length === 1 && first && r.lignes.length > 0 ? r.lignes.slice(0, 40) : null;
  const max = chart ? Math.max(...chart.map((l) => Math.abs(l.v[first.key] ?? 0)), 1) : 1;
  const f = m.filtres ?? {};
  const sel = (name: string, value: string | undefined, opts: [string, string][], vide: string) => (
    <div className="field"><label htmlFor={`an-${name}`}>{vide}</label>
      <select id={`an-${name}`} name={name} defaultValue={value ?? ""}><option value="">Tous</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
  );
  const crois = r.cols && r.cols.length ? r.cols : null;
  // Tableau croisé : 1re mesure en cellules, lignes = 1er axe, colonnes = 2e axe.
  const lignesX = crois ? [...new Map(r.lignes.map((l) => [l.cles[0], l.ordre[0]])).entries()].sort((a, b) => a[1].localeCompare(b[1], "fr", { numeric: true })).map((x) => x[0]) : [];
  const cell = (a: string, b: string) => r.lignes.find((l) => l.cles[0] === a && l.cles[1] === b)?.v[first.key];

  return (
    <>
      <div className="row" style={{ marginBottom: ".4rem" }}>
        <Link href="/app/statistiques" className="btn">← Analyses</Link>
        <h1 style={{ margin: 0 }}>{m.nom}</h1>
        <span className="badge">{m.domaine}{m.perso ? " · mon modèle" : ""}</span>
        <span className="spacer" />
        <a className="btn" href={`/app/statistiques-export?${qs}`}>⬇ Exporter (Excel)</a>
      </div>
      {(m.source === "ventes" || m.source === "reglements") && (per.autres || per.caisses.length > 1) && (
        <form data-filtres className="card row filtres" style={{ marginBottom: ".4rem" }}>
          {Object.entries(sp).filter(([k]) => k !== "etab" && k !== "caisse" && k !== "ok").map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          {per.autres && <ChoixEtablissements options={per.visibles} value={per.choix} />}
          <ChoixCaisse caisses={per.caisses.map((c) => ({ code: c.label, label: c.label }))} value={m.filtres?.caisse ?? ""} />
        </form>
      )}
      <p className="muted" style={{ marginTop: 0 }}>{m.description} · du {r.from.split("-").reverse().join("/")} au {r.to.split("-").reverse().join("/")}{m.source === "stock" ? " (stock actuel)" : ""}</p>
      {raw.ok && <p className="ok">✅ Modèle enregistré dans « Mes modèles ».</p>}

      <details className="card an-conf" open={!!raw.adapter}>
        <summary><b>Adapter l&apos;analyse</b> <span className="muted">période, filtres, regroupements, colonnes, graphique</span></summary>
        <form className="an-form">
          <input type="hidden" name="modele" value={base.id} />
          <input type="hidden" name="applique" value="1" />
          <input type="hidden" name="adapter" value="1" />
          <div className="an-cols">
            {m.source !== "stock" && (
              <fieldset><legend>Période</legend>
                <div className="field"><label htmlFor="an-periode">Période</label><select id="an-periode" name="periode" defaultValue={m.periode}>{Object.entries(PERIODES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                <div className="form-grid"><div className="field"><label htmlFor="an-du">Du (dates au choix)</label><input id="an-du" type="date" name="du" defaultValue={r.from} /></div><div className="field"><label htmlFor="an-au">Au</label><input id="an-au" type="date" name="au" defaultValue={r.to} /></div></div>
              </fieldset>
            )}
            <fieldset><legend>Regroupements</legend>
              <div className="field"><label htmlFor="an-axe1">Regrouper par</label><select id="an-axe1" name="axe1" defaultValue={m.axes[0]}>{axesDispo.map((a) => <option key={a.key} value={a.key}>{axeLabel(a.key)}</option>)}</select></div>
              <div className="field"><label htmlFor="an-axe2">Puis en colonnes (tableau croisé)</label><select id="an-axe2" name="axe2" defaultValue={m.axes[1] ?? ""}><option value="">— Aucun —</option>{axesDispo.map((a) => <option key={a.key} value={a.key}>{axeLabel(a.key)}</option>)}</select></div>
              <div className="form-grid">
                <div className="field"><label htmlFor="an-tri">Trier par</label><select id="an-tri" name="tri" defaultValue={m.tri}><option value="axe">Ordre du regroupement</option>{MESURES.filter((x) => x.sources.includes(m.source) && x.key !== "rang").map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></div>
                <div className="field"><label htmlFor="an-sens">Sens</label><select id="an-sens" name="sens" defaultValue={m.sens}><option value="desc">Décroissant</option><option value="asc">Croissant</option></select></div>
                <div className="field"><label htmlFor="an-limite">Nombre de lignes (0 = tout)</label><input id="an-limite" type="number" min={0} max={1000} name="limite" defaultValue={m.limite} /></div>
                <div className="field"><label htmlFor="an-graph">Graphique</label><select id="an-graph" name="graphique" defaultValue={m.graphique}>{Object.entries(GRAPHIQUES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
              </div>
            </fieldset>
            <fieldset><legend>Colonnes (mesures)</legend>
              <div className="an-mes">{MESURES.filter((x) => x.sources.includes(m.source)).map((x) => (
                <label key={x.key} className="chk"><input type="checkbox" name="m" value={x.key} defaultChecked={m.mesures.includes(x.key)} /><span>{x.label}</span></label>
              ))}</div>
            </fieldset>
            <fieldset><legend>Filtres</legend>
              <div className="form-grid">
                {(m.source === "ventes" || m.source === "reglements") && per.autres && <ChoixEtablissements options={per.visibles} value={per.choix} />}
                {(m.source === "ventes" || m.source === "reglements") && sel("caisse", f.caisse, caissesFor(s).map((c) => [c.label, c.label]), "Caisse")}
                {(m.source === "ventes" || m.source === "reglements") && sel("vendeur", f.vendeur, users.map((u) => [u.name, u.name]), "Vendeur")}
                {m.source === "reglements" && sel("mode", f.mode, s.paymentMethods.map((k) => [k, libellePaiement(s, k)]), "Mode de règlement")}
                {m.source !== "reglements" && sel("categorie", f.categorie, cats.map((c) => [c.id, c.name]), "Catégorie")}
                {m.source !== "reglements" && valeurs("rayon").length > 0 && sel("rayon", f.rayon, valeurs("rayon").map((v) => [v, v]), "Rayon")}
                {m.source !== "reglements" && valeurs("famille").length > 0 && sel("famille", f.famille, valeurs("famille").map((v) => [v, v]), "Famille")}
                {m.source !== "reglements" && valeurs("marque").length > 0 && sel("marque", f.marque, valeurs("marque").map((v) => [v, v]), "Marque")}
              </div>
            </fieldset>
          </div>
          <div className="row"><Link className="btn" href={`/app/statistiques/analyse?modele=${base.id}&adapter=1`}>Revenir au modèle</Link></div>
        </form>
        {canSave && (
          <form action={enregistrerModele} className="an-save">
            <input type="hidden" name="config" value={JSON.stringify(sp)} />
            <input type="hidden" name="base" value={base.id} />
            <div className="field"><label htmlFor="an-nom">Nom du modèle</label><input id="an-nom" name="nom" defaultValue={base.perso ? base.nom : `${base.nom} (mon modèle)`} maxLength={80} /></div>
            <div className="field" style={{ flex: 2 }}><label htmlFor="an-desc">Description</label><input id="an-desc" name="description" defaultValue={base.description} maxLength={200} /></div>
            {base.perso && <button className="btn btn-primary" name="remplace" value={base.id}>Mettre à jour ce modèle</button>}
            <button className={`btn ${base.perso ? "" : "btn-primary"}`}>Enregistrer comme {base.perso ? "nouveau" : "mon"} modèle</button>
          </form>
        )}
        {canSave && base.perso && <form action={supprimerModele}><input type="hidden" name="id" value={base.id} /><button className="btn btn-danger btn-sm">Supprimer ce modèle</button></form>}
      </details>

      <div className="stats">
        {mesures.filter((x) => x.key !== "rang").slice(0, 4).map((x) => <div key={x.key} className="card stat"><div className="muted">{x.label}</div><div className="value">{fmt(r.total[x.key], x)}</div></div>)}
      </div>

      {chart && (
        <div className={`card an-chart ${m.graphique}`} aria-label={`Graphique : ${first.label}`}>
          {chart.map((l) => {
            const v = l.v[first.key] ?? 0;
            const pct = Math.max(1, (Math.abs(v) / max) * 100);
            return m.graphique === "colonnes" ? (
              <div key={l.cles.join("|")} className="an-col" title={`${l.cles[0]} : ${fmt(v, first)}`}><span style={{ height: `${pct}%` }} /><small>{l.cles[0]}</small></div>
            ) : (
              <div key={l.cles.join("|")} className="an-bar"><small title={l.cles[0]}>{l.cles[0]}</small><span style={{ width: `${pct}%` }} /><b>{fmt(v, first)}</b></div>
            );
          })}
        </div>
      )}

      <div className="lines-ed">
        {crois ? (
          <table className="list an-table">
            <thead><tr><th>{r.nomsAxes[0]} \ {r.nomsAxes[1]}</th>{crois.map((c) => <th key={c} className="num">{c}</th>)}<th className="num">Total</th></tr></thead>
            <tbody>
              {lignesX.map((a) => {
                const tot = crois.reduce((t, b) => t + (cell(a, b) ?? 0), 0);
                return <tr key={a}><td>{a}</td>{crois.map((b) => <td key={b} className="num">{cell(a, b) !== undefined ? fmt(cell(a, b), first) : ""}</td>)}<td className="num"><b>{fmt(tot, first)}</b></td></tr>;
              })}
              {!lignesX.length && <tr><td colSpan={crois.length + 2} className="muted">Aucune donnée sur cette période.</td></tr>}
            </tbody>
            <tfoot><tr><td><b>Total</b></td>{crois.map((b) => <td key={b} className="num"><b>{fmt(r.lignes.filter((l) => l.cles[1] === b).reduce((t, l) => t + (l.v[first.key] ?? 0), 0), first)}</b></td>)}<td className="num"><b>{fmt(r.total[first.key], first)}</b></td></tr></tfoot>
          </table>
        ) : (
          <table className="list an-table">
            <thead><tr>{r.nomsAxes.map((n) => <th key={n}>{n}</th>)}{mesures.map((x) => <th key={x.key} className="num">{x.label}</th>)}</tr></thead>
            <tbody>
              {r.lignes.map((l) => <tr key={l.cles.join("|")}>{l.cles.map((c, i) => <td key={i}>{c}</td>)}{mesures.map((x) => <td key={x.key} className="num">{fmt(l.v[x.key], x)}</td>)}</tr>)}
              {!r.lignes.length && <tr><td colSpan={r.nomsAxes.length + mesures.length} className="muted">Aucune donnée sur cette période.</td></tr>}
            </tbody>
            {r.lignes.length > 0 && <tfoot><tr><td colSpan={r.nomsAxes.length}><b>Total{m.limite > 0 && m.axes.length === 1 ? " (toute la période)" : ""}</b></td>{mesures.map((x) => <td key={x.key} className="num"><b>{x.key === "rang" ? "" : fmt(r.total[x.key], x)}</b></td>)}</tr></tfoot>}
          </table>
        )}
      </div>
      {mesures.some((x) => x.key === "marge" || x.key === "taux_marque") && <p className="hint">Marge estimée avec le prix d&apos;achat actuel de chaque article ; les articles sans prix d&apos;achat n&apos;entrent pas dans le taux de marque.</p>}
    </>
  );
}
