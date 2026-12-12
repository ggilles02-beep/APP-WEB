import { ExportTableau } from "@/components/ExportTableau";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { depotsInfo } from "@/lib/transferts";
import { STATUTS_SERIE, seriesActives } from "@/lib/series";
import { importerSeries } from "./actions";

/** Numéros de série : recherche, statut, dépôt, import. */
export default async function Series({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const n = schema.numerosSerie;
  const rows = await db
    .select({ s: n, name: schema.products.name, sku: schema.products.sku })
    .from(n).innerJoin(schema.products, eq(schema.products.id, n.productId))
    .where(and(eq(n.tenantId, tenant.id), sp.statut ? eq(n.statut, sp.statut) : undefined, sp.depot ? eq(n.depot, sp.depot) : undefined, q ? or(ilike(n.numero, `%${q}%`), ilike(schema.products.name, `%${q}%`), ilike(schema.products.sku, `%${q}%`)) : undefined))
    .orderBy(desc(n.createdAt)).limit(1000);
  const depots = depotsInfo(tenant.settings);
  const nomDepot = (c: string | null) => (c ? depots.find((d) => d.code === c)?.name ?? c : "—");
  if (rows.length === 1 && q && rows[0].s.numero === q.toUpperCase() && !sp.liste) {
    // Recherche exacte (scan) : on ouvre directement la fiche de traçabilité.
    redirect(`/app/stock/series/fiche?id=${rows[0].s.id}`);
  }
  return (
    <>
      <h1>Numéros de série</h1>
      {!seriesActives(tenant.settings) && <p className="error">Le module « Numéros de série » n&apos;est pas actif : active-le dans Paramètres › Activité et modules, puis coche « Suivi par numéro de série » dans la fiche des articles concernés.</p>}
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      <form data-filtres className="card ach-filtres" style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", alignItems: "flex-end", marginBottom: "1rem" }}>
        <div className="field" style={{ margin: 0, minWidth: 240 }}><label htmlFor="q">N° de série ou article</label><input id="q" name="q" defaultValue={sp.q} autoFocus placeholder="Scanne ou tape un numéro" /></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="statut">Statut</label><select id="statut" name="statut" defaultValue={sp.statut ?? ""}><option value="">Tous</option>{Object.entries(STATUTS_SERIE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="depot">Dépôt</label><select id="depot" name="depot" defaultValue={sp.depot ?? ""}><option value="">Tous</option>{depots.map((d) => <option key={d.code} value={d.code}>{d.name} ({d.etabName})</option>)}</select></div>
      </form>
      <div className="grille-scroll">
        <ExportTableau cible="tbl-series" titre="Numéros de série" />
        <table className="list grille-saisie" id="tbl-series">
          <thead><tr><th>N° de série</th><th>Code</th><th>Article</th><th>Statut</th><th>Dépôt</th><th>Dernier évènement</th></tr></thead>
          <tbody>
            {rows.map(({ s, name, sku }) => {
              const st = STATUTS_SERIE[s.statut] ?? STATUTS_SERIE.stock;
              const last = s.historique[s.historique.length - 1];
              return (
                <tr key={s.id}>
                  <td><Link href={`/app/stock/series/fiche?id=${s.id}`}><b>{s.numero}</b></Link></td>
                  <td>{sku ?? ""}</td><td>{name}</td>
                  <td><span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span></td>
                  <td>{s.statut === "vendu" ? "—" : nomDepot(s.depot)}</td>
                  <td className="muted">{last ? `${last.date} · ${last.detail ?? last.ref}` : ""}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={6} className="muted">Aucun numéro de série.</td></tr>}
          </tbody>
        </table>
      </div>
      {ecrire && (
        <form action={importerSeries} className="card" style={{ marginTop: "1rem", maxWidth: 760 }}>
          <h3 style={{ marginTop: 0 }}>Importer des numéros (CSV ou Excel)</h3>
          <p className="muted">Colonnes : <b>numero_serie</b>, <b>code</b> (code article ou code-barres), dimension si l&apos;article en a. Les numéros entrent en stock dans le dépôt principal (reprise d&apos;un stock existant).</p>
          <div className="row" style={{ gap: ".5rem" }}><input type="file" name="fichier" accept=".csv,.txt,.xlsx" required aria-label="Fichier des numéros de série" /><button className="btn btn-primary">Importer</button></div>
        </form>
      )}
    </>
  );
}
