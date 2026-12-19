import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { etablissementsFor } from "@/lib/societe";
import { stockLocal, stockParDepot, depotsInfo } from "@/lib/transferts";
import { articleRows } from "@/lib/recherche";
import { dimensionsFor } from "@/lib/societe";
import { colonnesArticle, cellulesArticle, colonnesInitiales, colonnesPrix, cellulesPrix } from "@/lib/stock-colonnes";
import { composer, lireSelAff } from "@/lib/stock-generiques";
import { ChoixAffichage } from "@/components/ChoixAffichage";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { ecrirePreference, lirePreference } from "@/app/app/preferences-actions";

/** Stock local : on choisit l'établissement, on voit le disponible de ses dépôts (et le total), par article et dimension. */
export default async function StockLocal({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireRight("gestion");
  const sp = await searchParams;
  const { etablissements } = etablissementsFor(tenant.settings);
  const ouverts = etablissements.filter((e) => !e.closed);
  const pref = (await lirePreference("etablissement")) as string | null;
  const mien = ouverts.find((e) => e.code === pref)?.code ?? ouverts[0]?.code ?? "E01";
  const autres = d.action("stockAutres");
  // Sans le droit « voir le stock des autres établissements », seulement son établissement ; avec, ceux dont le stock est visible.
  const choix = autres ? ouverts.filter((e) => e.code === mien || d.gerant || e.profile?.stockVisible !== "non") : ouverts.filter((e) => e.code === mien);
  const etab = choix.find((e) => e.code === sp.etab)?.code ?? mien;
  if (sp.mien === "1" && sp.etab && etab === sp.etab && etab !== pref) await ecrirePreference("etablissement", etab);
  const familles = await db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id), orderBy: asc(schema.categories.name) });
  const { depots, rows: rowsBrutes } = await stockLocal(tenant.id, tenant.settings, etab, { q: sp.q, dispo: sp.dispo, famille: sp.famille });
  const { rows: arts } = await articleRows(tenant.id, tenant.settings, tenant.metier);
  const art = new Map(arts.map((a) => [a.id, a]));
  const dims = dimensionsFor(tenant.settings, tenant.metier);
  const prefsAff = (await lirePreference("colonnes_tableaux")) as Record<string, string[]> | null;
  const { sel, aChange, valeurs } = lireSelAff(sp, prefsAff?.["aff:tbl-stock-local"]);
  if (aChange && JSON.stringify(valeurs) !== JSON.stringify(prefsAff?.["aff:tbl-stock-local"])) await ecrirePreference("colonnes_tableaux", { ...(prefsAff ?? {}), "aff:tbl-stock-local": valeurs });
  const kidsDe = new Map<string, string[]>();
  const rows = composer(rowsBrutes, sel, (id) => art.get(id)?.parentId ?? undefined, (pid, kids) => ({
          ...(kidsDe.set(pid, kids.map((k) => k.id)), kids[0]), id: pid, article: art.get(pid)?.designation ?? kids[0].article, code: art.get(pid)?.sku ?? kids[0].code, dimension: "",
          parDepot: kids[0].parDepot.map((_, i) => kids.reduce((n, k) => n + k.parDepot[i], 0)), total: kids.reduce((n, k) => n + k.total, 0), valeurCents: kids.reduce((n, k) => n + k.valeurCents, 0),
        }));
  // Stock de chaque établissement visible, par article (un générique cumule ses déclinaisons).
  const parDepotTous = await stockParDepot(tenant.id, tenant.settings);
  const depotEtab = new Map(depotsInfo(tenant.settings).map((x) => [x.code, x.etablissement]));
  const stockEtab = (id: string, c: string) => (kidsDe.get(id) ?? [id]).reduce((n, i) => n + [...(parDepotTous.get(i) ?? [])].filter(([dep]) => depotEtab.get(dep) === c).reduce((a, [, q]) => a + q, 0), 0);
  const colonnes: ColDef[] = [
    ...colonnesArticle(tenant.settings, tenant.metier),
    ...depots.map((x) => ({ cle: `dep:${x.code}`, label: x.name, code: x.code, nom: x.name, groupe: "Stock par dépôt", num: true, accent: true })),
    ...(choix.length > 1 ? [...choix.map((x) => ({ cle: `etab:${x.code}`, label: `Étab. ${x.code} · ${x.name}`, code: x.code, nom: x.name, groupe: "Stock par établissement", num: true, accent: x.code === etab })), { cle: "totEtab", label: "Total des établissements", groupe: "Stock par établissement", num: true }] : []),
    { cle: "total", label: "Total", groupe: "Stock", num: true },
    { cle: "valeur", label: "Valeur PA", groupe: "Prix et valeurs", num: true },
    ...colonnesPrix().filter((c) => c.cle !== "valA"),
  ];
  const initial = await colonnesInitiales("tbl-stock-local", colonnes, ["code", "name", "famille", ...depots.map((x) => `dep:${x.code}`), "total", "valeur"]);
  const lignes: LigneT[] = rows.slice(0, 2000).map((r) => {
    const cells: Record<string, string> = { ...cellulesArticle(art.get(r.id), dims.nb, r.code), name: art.get(r.id)?.designation ?? r.article, famille: art.get(r.id)?.famille || r.famille, dimension: r.dimension, total: r.total.toLocaleString("fr-FR"), valeur: euros(r.valeurCents) };
    Object.assign(cells, cellulesPrix(art.get(r.id), r.total));
    const tons: Record<string, string> = {};
    depots.forEach((x, i) => { const q = r.parDepot[i]; cells[`dep:${x.code}`] = q.toLocaleString("fr-FR"); tons[`dep:${x.code}`] = q < 0 ? "#dc2626" : q === 0 ? "#9ca3af" : ""; });
    for (const x of choix) cells[`etab:${x.code}`] = stockEtab(r.id, x.code).toLocaleString("fr-FR");
    cells.totEtab = choix.reduce((n, x) => n + stockEtab(r.id, x.code), 0).toLocaleString("fr-FR");
    return { id: r.id, href: `/app/stock/article?id=${r.id}`, cells, tons };
  });
  const e = etablissements.find((x) => x.code === etab);
  const qs = new URLSearchParams(Object.entries({ etab, q: sp.q, dispo: sp.dispo, famille: sp.famille }).filter(([, v]) => v) as [string, string][]).toString();
  const totalQ = rows.reduce((a, r) => a + Math.max(0, r.total), 0);
  return (
    <>
      <div className="row">
        <h1>Stock local · {e?.name}</h1>
        <span className="spacer" />
        <a className="btn" href={`/app/stock-local-export?${qs}`}>⬇ Export CSV</a>
        {autres && <Link className="btn" href="/app/stock/etablissements">Tous les établissements</Link>}
      </div>
      <form data-filtres className="card ach-filtres" style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", alignItems: "flex-end", marginBottom: "1rem" }}>
        <div className="field" style={{ margin: 0 }}><label htmlFor="etab">Établissement</label><select id="etab" name="etab" defaultValue={etab} disabled={choix.length < 2}>{choix.map((x) => <option key={x.code} value={x.code}>{x.code} · {x.name}{x.profile?.type === "Dépôt central" ? " (dépôt central)" : ""}</option>)}</select></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="famille">Famille</label><select id="famille" name="famille" defaultValue={sp.famille ?? ""}><option value="">Toutes</option>{familles.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="dispo">Disponible</label><select id="dispo" name="dispo" defaultValue={sp.dispo ?? ""}><option value="">Tous les articles</option><option value="positif">En stock</option><option value="rupture">En rupture</option><option value="negatif">Stock négatif</option></select></div>
        <ChoixAffichage sel={sel} />
        <div className="field" style={{ margin: 0, minWidth: 200 }}><label htmlFor="q">Article</label><input id="q" name="q" defaultValue={sp.q} placeholder="Code, nom, dimension…" /></div>
        {choix.length > 1 && <label className="chk" style={{ margin: 0 }}><input type="checkbox" name="mien" value="1" /><span>En faire mon établissement</span></label>}
      </form>
      <div className="stats">
        <div className="card stat"><div className="muted">Articles</div><div className="value">{rows.length}</div></div>
        <div className="card stat"><div className="muted">Quantité en stock</div><div className="value">{totalQ.toLocaleString("fr-FR")}</div></div>
        <div className="card stat"><div className="muted">Valeur (prix d&apos;achat)</div><div className="value">{euros(rows.reduce((a, r) => a + r.valeurCents, 0))}</div></div>
      </div>
      {!depots.length ? <p className="muted">Aucun dépôt n&apos;est rattaché à cet établissement : ajoute-en dans sa fiche (Data › Établissements).</p> : (
        <ZoneAjustee>
          <TableauColonnes tableId="tbl-stock-local" colonnes={colonnes} lignes={lignes} initial={initial} lienCle="name" titre="Stock local" vide="Aucun article." />
        </ZoneAjustee>
      )}
    </>
  );
}
