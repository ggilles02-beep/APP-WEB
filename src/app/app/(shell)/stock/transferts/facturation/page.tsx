import Link from "next/link";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { readFilters } from "@/lib/encaissements";
import { etablissementsFor } from "@/lib/societe";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { MODES_TARIF, STATUTS_TR, calculerFacturation, depotsInfo, facturable, listeTransferts, lireMode, qteFacturee, refFt, refTr, reglagesTransferts } from "@/lib/transferts";
import { facturerSelection } from "../actions";
import { CaseTout } from "./CaseTout";

const jour = (d: Date | null) => (d ? d.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" }) : "—");
const pctTxt = (n: number) => String(n).replace(".", ",");

/** Facturation des transferts : liste des transferts émis, sélection, tarif appliqué, aperçu puis factures FT par établissement d'arrivée. */
export default async function FacturationTransferts({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const raw = await searchParams;
  const un = (k: string) => (Array.isArray(raw[k]) ? (raw[k] as string[])[0] : (raw[k] as string | undefined));
  const ids = ([] as string[]).concat(raw.t ?? []).filter(Boolean);
  const f = readFilters({ du: un("du") ?? new Date(Date.now() - 90 * 86400000).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" }), au: un("au") ?? new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" }) });
  const depart = un("depart") ?? "", arrivee = un("arrivee") ?? "", tous = un("tous") === "1";
  const mode = lireMode(un("mode")), pct = Number(String(un("pct") ?? "0").replace(",", ".")) || 0;
  const reg = reglagesTransferts(tenant.settings);
  const { etablissements } = etablissementsFor(tenant.settings);
  const depots = depotsInfo(tenant.settings);
  const nom = (c: string) => { const d = depots.find((x) => x.code === c); return d ? `${d.name} (${d.etabName})` : c; };
  const etabDe = (c: string) => depots.find((x) => x.code === c)?.etablissement ?? "";
  const rows = (await listeTransferts(tenant.id, tenant.settings, { from: f.from, to: f.to, vue: "emis", etab: depart || undefined }))
    .filter((t) => t.status !== "demande" && t.status !== "annule")
    .filter((t) => !arrivee || etabDe(t.depotTo) === arrivee)
    .filter((t) => tous || facturable(t));
  const apercu = un("ap") === "1" && ids.length ? await calculerFacturation(tenant.id, tenant.settings, ids, mode, pct) : [];
  const faits = (un("ok") ?? "").split(",").map(Number).filter((n) => n > 0);
  const recentes = await db.select({ n: schema.transferts.factureNumber, le: schema.transferts.factureLe, to: schema.transferts.depotTo, num: schema.transferts.number, lines: schema.transferts.lines, status: schema.transferts.status })
    .from(schema.transferts).where(and(eq(schema.transferts.tenantId, tenant.id), isNotNull(schema.transferts.factureNumber))).orderBy(desc(schema.transferts.factureNumber)).limit(200);
  const parFt = new Map<number, { le: Date | null; to: string; trs: number[]; ht: number }>();
  for (const r of recentes) {
    const g = parFt.get(r.n!) ?? { le: r.le, to: r.to, trs: [], ht: 0 };
    g.trs.push(r.num); g.ht += r.lines.reduce((a, l) => a + Math.round(qteFacturee(r, l) * (l.prixCents ?? 0)), 0);
    parFt.set(r.n!, g);
  }
  const filtres = { du: f.from, au: f.to, depart, arrivee, tous: tous ? "1" : "" };
  const cache = Object.entries(filtres).filter(([, v]) => v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);
  const pctLabel = MODES_TARIF[mode].pct;
  return (
    <>
      <div className="row">
        <h1>Facturation des transferts</h1>
        <span className="spacer" />
        <Link className="btn" href="/app/stock/transferts/prix">Prix et facturation</Link>
      </div>
      {!reg.facturation && <p className="error">La facturation des transferts n&apos;est pas activée : <Link href="/app/stock/transferts/prix">Prix et facturation</Link>.</p>}
      {un("err") && <p className="error">{un("err")}</p>}
      {faits.length > 0 && <p className="ok">✅ {faits.length > 1 ? "Factures créées" : "Facture créée"} : {faits.map((n) => <a key={n} className="btn btn-sm" style={{ marginLeft: ".3rem" }} href={`/app/transferts-imprimer?ft=${n}&doc=facture`}>Imprimer {refFt(n)}</a>)}</p>}
      <form className="card row filtres" style={{ width: "fit-content", flexWrap: "nowrap" }}>
        <div className="field"><label htmlFor="du">Du</label><input id="du" name="du" type="date" defaultValue={f.from} /></div>
        <div className="field"><label htmlFor="au">Au</label><input id="au" name="au" type="date" defaultValue={f.to} /></div>
        <div className="field"><label htmlFor="depart">Départ</label><select id="depart" name="depart" style={{ maxWidth: "12rem" }} defaultValue={depart}><option value="">Tous</option>{etablissements.map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}</select></div>
        <div className="field"><label htmlFor="arrivee">Arrivée</label><select id="arrivee" name="arrivee" style={{ maxWidth: "12rem" }} defaultValue={arrivee}><option value="">Tous</option>{etablissements.map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}</select></div>
        <label className="chk"><input type="checkbox" name="tous" value="1" defaultChecked={tous} /><span>Déjà facturés</span></label>
        <button className="btn btn-primary">Afficher</button>
      </form>
      <form id="ftsel">
        {cache}
        <input type="hidden" name="ap" value="1" />
        <ZoneAjustee reserve={apercu.length ? 360 : 90}>
          <table className="list">
            <thead><tr><th style={{ width: 28 }}><CaseTout form="ftsel" /></th><th>N°</th><th>Émis le</th><th>De</th><th>Vers</th><th>Statut</th><th className="num">Lignes</th><th className="num">Qté</th><th className="num">Valeur HT</th><th>Facture</th></tr></thead>
            <tbody>
              {rows.map((t) => {
                const st = STATUTS_TR[t.status] ?? STATUTS_TR.demande;
                const q = t.lines.reduce((a, l) => a + qteFacturee(t, l), 0);
                return (
                  <tr key={t.id}>
                    <td>{facturable(t) && <input type="checkbox" name="t" value={t.id} defaultChecked={ids.includes(t.id)} aria-label={t.ref} />}</td>
                    <td><Link href={`/app/stock/transferts/fiche?id=${t.id}`}><b>{t.ref}</b></Link></td>
                    <td>{jour(t.emisLe ?? t.createdAt)}</td>
                    <td>{nom(t.depotFrom)}</td>
                    <td>{nom(t.depotTo)}</td>
                    <td><span className="badge" style={{ background: st.bg, color: st.fg }}>{st.label}</span></td>
                    <td className="num">{t.lines.length}</td>
                    <td className="num">{q.toLocaleString("fr-FR")}</td>
                    <td className="num">{euros(t.valeur)}</td>
                    <td>{t.factureNumber ? <a href={`/app/transferts-imprimer?ft=${t.factureNumber}&doc=facture`}>{refFt(t.factureNumber)}</a> : "—"}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={10} className="muted">Aucun transfert à facturer sur la période.</td></tr>}
            </tbody>
          </table>
        </ZoneAjustee>
        <div className="row filtres" style={{ marginTop: ".4rem" }}>
          <div className="field"><label htmlFor="mode">Tarif</label><select id="mode" name="mode" defaultValue={mode}>{Object.entries(MODES_TARIF).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
          <div className="field"><label htmlFor="pct">Remise / marge %</label><input id="pct" name="pct" inputMode="decimal" defaultValue={pctTxt(pct)} style={{ width: "5rem" }} /></div>
          <button className="btn btn-primary">Aperçu de la facturation</button>
        </div>
      </form>
      {apercu.length > 0 && (
        <div className="card" style={{ marginTop: ".5rem" }}>
          <div className="row"><h3 style={{ margin: 0 }}>Aperçu : {MODES_TARIF[mode].label}{pctLabel ? ` · ${pctLabel.replace(" %", "")} ${pctTxt(pct)} %` : ""}</h3></div>
          {apercu.map((g) => (
            <div key={g.etab} style={{ marginTop: ".4rem" }}>
              <b>Facture pour {g.etab} · {g.etabName}</b> <span className="muted">({g.transferts.length} transfert(s))</span>
              <table className="list" style={{ marginTop: ".2rem" }}>
                <thead><tr><th>Transfert</th><th>Article</th><th className="num">Qté</th><th className="num">Prix actuel HT</th><th className="num">Prix facturé HT</th><th className="num">Total HT</th><th className="num">TVA %</th></tr></thead>
                <tbody>
                  {g.transferts.flatMap((x) => x.lignes.map((l, i) => (
                    <tr key={x.t.id + i}>
                      <td>{i === 0 ? refTr(x.t.number) : ""}</td>
                      <td>{l.name}{l.dimension ? ` (${l.dimension})` : ""}</td>
                      <td className="num">{l.q.toLocaleString("fr-FR")}</td>
                      <td className="num muted">{euros(x.t.lines[i].prixCents ?? 0)}</td>
                      <td className="num"><b>{euros(l.prix)}</b></td>
                      <td className="num">{euros(l.ht)}</td>
                      <td className="num">{((l.vatRate ?? 0) / 100).toLocaleString("fr-FR")}</td>
                    </tr>
                  )))}
                  <tr><td colSpan={5} className="num"><b>Total HT · TVA · TTC</b></td><td className="num"><b>{euros(g.ht)}</b></td><td className="num">{euros(g.tva)} · <b>{euros(g.ht + g.tva)}</b></td></tr>
                </tbody>
              </table>
            </div>
          ))}
          {ecrire && reg.facturation && (
            <form action={facturerSelection} style={{ marginTop: ".5rem" }}>
              {apercu.flatMap((g) => g.transferts.map((x) => <input key={x.t.id} type="hidden" name="t" value={x.t.id} />))}
              <input type="hidden" name="mode" value={mode} /><input type="hidden" name="pct" value={String(pct)} />
              <button className="btn btn-primary">Valider : {apercu.length} facture(s), {euros(apercu.reduce((a, g) => a + g.ht, 0))} HT</button>
            </form>
          )}
        </div>
      )}
      {parFt.size > 0 && (
        <details style={{ marginTop: ".5rem" }}>
          <summary><b>Factures de transfert</b></summary>
          <table className="list">
            <thead><tr><th>Facture</th><th>Date</th><th>Établissement</th><th>Transferts</th><th className="num">Total HT</th><th /></tr></thead>
            <tbody>
              {[...parFt.entries()].slice(0, 30).map(([n, g]) => (
                <tr key={n}><td><b>{refFt(n)}</b></td><td>{jour(g.le)}</td><td>{nom(g.to).replace(/^.*\((.*)\)$/, "$1")}</td><td>{g.trs.sort((a, b) => a - b).map(refTr).join(", ")}</td><td className="num">{euros(g.ht)}</td><td><a href={`/app/transferts-imprimer?ft=${n}&doc=facture`}>Imprimer</a></td></tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </>
  );
}
