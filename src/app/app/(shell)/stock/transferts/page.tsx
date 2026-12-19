import { FUSEAU } from "@/lib/fuseau";
import { ExportTableau } from "@/components/ExportTableau";
import Link from "next/link";
import { VuesTri } from "@/components/VuesTri";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { readFilters } from "@/lib/encaissements";
import { etablissementsFor } from "@/lib/societe";
import { STATUTS_TR, cleStatut, depotsInfo, listeTransferts } from "@/lib/transferts";

const dt = (d: Date | null) => (d ? d.toLocaleString("fr-FR", { timeZone: FUSEAU, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

/** Listes des transferts émis et reçus, avec statut, filtres et export CSV. */
export default async function Transferts({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, ecrire, d } = await requireRight("gestion");
  const sp = await searchParams;
  const f = readFilters({ du: sp.du ?? new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU }), au: sp.au ?? new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU }) });
  const vue = sp.vue === "recus" ? "recus" : sp.vue === "emis" ? "emis" : sp.vue === "demandes" ? "demandes" : "";
  const { etablissements } = etablissementsFor(tenant.settings);
  const depots = depotsInfo(tenant.settings);
  const nom = (c: string) => { const d = depots.find((x) => x.code === c); return d ? `${d.name} (${d.etabName})` : c; };
  const rows = await listeTransferts(tenant.id, tenant.settings, { from: f.from, to: f.to, vue, etab: sp.etab, statut: sp.statut, q: sp.q });
  const qs = new URLSearchParams(Object.entries({ du: f.from, au: f.to, vue, etab: sp.etab, statut: sp.statut, q: sp.q }).filter(([, v]) => v) as [string, string][]).toString();
  const titre = vue === "demandes" ? "Demandes de transfert reçues" : vue === "emis" ? "Transferts émis" : vue === "recus" ? "Transferts reçus" : "Transferts entre dépôts";
  return (
    <>
      <div className="row">
        <h1>{titre}</h1>
        <span className="spacer" />
        {vue === "emis" && <Link className="btn" href="/app/stock/transferts/facturation">Facturer des transferts</Link>}
        {d.action("demandeTransfert") && <Link className="btn" href="/app/stock/transferts/demande">Créer une demande</Link>}
        {ecrire && <Link className="btn btn-primary" href="/app/stock/transferts/fiche">+ Nouveau transfert</Link>}
        <a className="btn" href={`/app/stock-transferts-export?${qs}`}>⬇ Export CSV</a>
      </div>
      <VuesTri style={{ marginBottom: ".6rem" }} active={vue} vues={[{ key: "", label: "Tous", href: "/app/stock/transferts" }, { key: "emis", label: "Émis", href: "/app/stock/transferts?vue=emis" }, { key: "recus", label: "Reçus", href: "/app/stock/transferts?vue=recus" }, { key: "demandes", label: "Demandes reçues", href: "/app/stock/transferts?vue=demandes" }]} />
      {sp.err && <p className="error">{sp.err}</p>}
      <form data-filtres className="card ach-filtres" style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", alignItems: "flex-end", marginBottom: "1rem" }}>
        {vue && <input type="hidden" name="vue" value={vue} />}
        <div className="field" style={{ margin: 0 }}><label htmlFor="du">Du</label><input id="du" name="du" type="date" defaultValue={f.from} /></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="au">Au</label><input id="au" name="au" type="date" defaultValue={f.to} /></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="etab">{vue === "recus" ? "Établissement d'arrivée" : vue === "emis" || vue === "demandes" ? "Établissement de départ" : "Établissement"}</label><select id="etab" name="etab" defaultValue={sp.etab ?? ""}><option value="">Tous</option>{etablissements.map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}</select></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="statut">Statut</label><select id="statut" name="statut" defaultValue={sp.statut ?? ""}><option value="">Tous</option>{Object.entries(STATUTS_TR).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
        <div className="field" style={{ margin: 0, minWidth: 200 }}><label htmlFor="q">N° ou article</label><input id="q" name="q" defaultValue={sp.q} /></div>
      </form>
      <div className="grille-scroll">
        <ExportTableau cible="tbl-transferts" titre="Transferts" />
        <table className="list grille-saisie" id="tbl-transferts">
          <thead><tr><th>N°</th><th>Créé le</th><th>Émetteur</th><th>Récepteur</th><th>Statut</th><th className="num">Lignes</th><th className="num">Qté envoyée</th><th className="num">Qté reçue</th><th className="num">Valeur HT</th><th>Facture</th><th>Émis le</th><th>Reçu le</th></tr></thead>
          <tbody>
            {rows.map((t) => {
              const st = STATUTS_TR[cleStatut(t)] ?? STATUTS_TR.demande;
              return (
                <tr key={t.id}>
                  <td><Link href={`/app/stock/transferts/fiche?id=${t.id}`}><b>{t.ref}</b></Link>{t.infos?.souhaitLe ? <span className="muted" title="Date souhaitée"> · {t.infos.souhaitLe.split("-").reverse().join("/")}</span> : null}</td>
                  <td>{dt(t.createdAt)}</td>
                  <td>{nom(t.depotFrom)}</td>
                  <td>{nom(t.depotTo)}</td>
                  <td><span className="badge" style={{ background: st.bg, color: st.fg }}>{st.label}</span></td>
                  <td className="num">{t.lines.length}</td>
                  <td className="num">{t.qte.toLocaleString("fr-FR")}</td>
                  <td className="num" style={{ color: t.recu != null && t.recu !== t.qte ? "#dc2626" : undefined }}>{t.recu?.toLocaleString("fr-FR") ?? "—"}</td>
                  <td className="num">{euros(t.valeur)}</td>
                  <td>{t.factureNumber ? "FT" + String(t.factureNumber).padStart(5, "0") : "—"}</td>
                  <td>{dt(t.emisLe)}</td>
                  <td>{dt(t.recuLe)}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={12} className="muted">Aucun transfert sur la période.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
