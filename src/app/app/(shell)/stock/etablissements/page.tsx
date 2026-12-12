import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { and, asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { depotsInfo, stockParDepot } from "@/lib/transferts";
import { articleRows } from "@/lib/recherche";
import { dimensionsFor } from "@/lib/societe";
import { lirePreference } from "@/app/app/preferences-actions";
import { colonnesInitiales, dimsUtiles } from "@/lib/stock-colonnes";
import { dimCritFrom, dimInfos, dimOptions, hasDimCrit, matchDims } from "@/lib/dimfiltre";
import { DimSelects } from "@/components/DimSelects";
import { AFFICHAGES, estAffichage, regrouperParGenerique } from "@/lib/stock-generiques";
import { ecrirePreference } from "@/app/app/preferences-actions";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";

/** Disponible par établissement et par dépôt (dépôt central, magasins), en lecture seule, avec demande de transfert. */
export default async function ParEtablissement({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireRight("gestion");
  const sp = await searchParams;
  const autres = d.action("stockAutres");
  const tous = depotsInfo(tenant.settings).filter((x) => !x.ferme);
  // « Mon » dépôt : celui choisi en haut de l'écran (par défaut le principal). Sans le droit, seulement celui-là.
  const mien = tous.find((x) => x.code === sp.mien) ?? tous.find((x) => x.principal) ?? tous[0];
  const visibles = autres ? tous.filter((x) => x.code === mien?.code || x.visible || d.gerant) : tous.filter((x) => x.code === mien?.code);
  const q = (sp.q ?? "").trim().toLowerCase();
  const prods = await db.query.products.findMany({
    where: and(eq(schema.products.tenantId, tenant.id), sql`${schema.products.stock} is not null`),
    columns: { id: true, name: true, sku: true, variant: true, costCents: true, parentId: true },
    orderBy: asc(schema.products.name),
  });
  const parents = new Set(prods.map((p) => p.parentId).filter(Boolean));
  const stocks = await stockParDepot(tenant.id, tenant.settings);
  const dc = dimCritFrom(sp);
  const di = hasDimCrit(dc) ? await dimInfos(tenant.id) : null;
  const listeBrute = prods
    .filter((p) => !parents.has(p.id))
    .map((p) => ({ ...p, dim: (p.variant?.values ?? []).join(" / "), s: stocks.get(p.id) ?? new Map<string, number>() }))
    .filter((p) => !di || matchDims(di.get(p.id), dc))
    .filter((p) => !q || [p.name, p.sku ?? "", p.dim].some((v) => v.toLowerCase().includes(q)))
    .filter((p) => sp.avec !== "1" || visibles.some((v) => v.code !== mien?.code && (p.s.get(v.code) ?? 0) > 0));
  const { rows: arts } = await articleRows(tenant.id, tenant.settings, tenant.metier);
  const art = new Map(arts.map((x) => [x.id, x]));
  const prefsAff = (await lirePreference("colonnes_tableaux")) as Record<string, string[]> | null;
  const stocke = prefsAff?.["aff:tbl-stock-etab"]?.[0];
  const aff = estAffichage(sp.aff) ? sp.aff : estAffichage(stocke) ? stocke : "tous";
  if (estAffichage(sp.aff) && sp.aff !== stocke) await ecrirePreference("colonnes_tableaux", { ...(prefsAff ?? {}), "aff:tbl-stock-etab": [sp.aff] });
  const liste = aff === "dimensionnes" ? listeBrute.filter((p) => p.parentId)
    : aff === "generiques"
      ? regrouperParGenerique(listeBrute, (id) => listeBrute.find((x) => x.id === id)?.parentId ?? undefined, (pid, kids) => {
          const g = art.get(pid);
          const m = new Map<string, number>();
          for (const k of kids) for (const [d, q] of k.s) m.set(d, (m.get(d) ?? 0) + q);
          return { ...kids[0], id: pid, name: g?.name ?? kids[0].name, sku: g?.sku ?? kids[0].sku, costCents: g?.costCents ?? kids[0].costCents, dim: "", s: m, parentId: null };
        })
      : listeBrute;
  const tot = (code: string) => liste.reduce((a, p) => a + Math.max(0, p.s.get(code) ?? 0), 0);
  const val = (code: string) => liste.reduce((a, p) => a + Math.max(0, p.s.get(code) ?? 0) * (p.costCents ?? 0), 0);
  const transit = liste.reduce((a, p) => a + (p.s.get("transit") ?? 0), 0);
  const dims = dimensionsFor(tenant.settings, tenant.metier);
  const etabs = [...new Map(visibles.map((v) => [v.etablissement, v.etabName])).entries()];
  const colonnes: ColDef[] = [
    { cle: "code", label: "Code article", groupe: "Identification" },
    { cle: "ean", label: "Code-barres", groupe: "Identification" },
    { cle: "name", label: "Article", groupe: "Identification" },
    { cle: "dim", label: "Dimension", groupe: "Identification" },
    { cle: "cat", label: "Catégorie", groupe: "Classement" },
    { cle: "rayon", label: "Rayon", groupe: "Classement" },
    { cle: "famille", label: "Famille", groupe: "Classement" },
    { cle: "sousFamille", label: "Sous-famille", groupe: "Classement" },
    { cle: "marque", label: "Marque", groupe: "Classement" },
    { cle: "saison", label: "Saison", groupe: "Classement" },
    { cle: "collection", label: "Collection", groupe: "Classement" },
    { cle: "fournisseur", label: "Fournisseur", groupe: "Classement" },
    ...(dims.actif ? Array.from({ length: dims.nb }, (_, i) => ({ cle: `dim${i + 1}`, label: dims.noms[i], groupe: "Dimensions", dimUtile: dimsUtiles(tenant.settings, tenant.metier).has(i + 1) })) : []),
    { cle: "codeCat", label: "Code catégorie", groupe: "Codes" },
    { cle: "codeRayon", label: "Code rayon", groupe: "Codes" },
    { cle: "codeFamille", label: "Code famille", groupe: "Codes" },
    { cle: "codeSousFamille", label: "Code sous-famille", groupe: "Codes" },
    ...(dims.actif ? Array.from({ length: dims.nb }, (_, i) => ({ cle: `dimc${i + 1}`, label: `Code ${dims.noms[i].toLowerCase()}`, groupe: "Codes" })) : []),
    ...visibles.map((v) => ({ cle: `dep:${v.code}`, label: v.code === mien?.code ? `${v.name} ★` : v.name, groupe: "Stock par dépôt", num: true })),
    ...etabs.map(([c, n]) => ({ cle: `etab:${c}`, label: `Établissement ${n}`, groupe: "Stock par établissement", num: true })),
    { cle: "total", label: "Stock total", groupe: "Stock", num: true },
    { cle: "transit", label: "Transit", groupe: "Stock", num: true },
    { cle: "pa", label: "Prix d'achat HT", groupe: "Prix et valeurs", num: true },
    { cle: "valA", label: "Valeur totale (achat)", groupe: "Prix et valeurs", num: true },
  ];
  const initial = await colonnesInitiales("tbl-stock-etab", colonnes, ["code", "name", "dim", ...visibles.map((v) => `dep:${v.code}`), "transit"]);
  const qte = (n: number) => n.toLocaleString("fr-FR");
  const lignes: LigneT[] = liste.slice(0, 1000).map((p) => {
    const a = art.get(p.id);
    const total = visibles.reduce((n, v) => n + (p.s.get(v.code) ?? 0), 0);
    const cells: Record<string, string> = {
      code: p.sku ?? "", ean: a?.codes[0] ?? "", name: p.name, dim: p.dim, cat: a?.category ?? "", rayon: a?.rayon ?? "", famille: a?.famille ?? "",
      sousFamille: a?.sousFamille ?? "", marque: a?.marque ?? "", saison: a?.saison ?? "", collection: a?.collection ?? "", fournisseur: a?.fournisseur ?? "",
      total: qte(total), transit: p.s.get("transit") ? qte(p.s.get("transit")!) : "",
      pa: p.costCents != null ? euros(p.costCents) : "—", valA: p.costCents != null ? euros(Math.round(Math.max(0, total) * p.costCents)) : "—",
    };
    cells.codeCat = a?.codeCategorie ?? ""; cells.codeRayon = a?.codeRayon ?? ""; cells.codeFamille = a?.codeFamille ?? ""; cells.codeSousFamille = a?.codeSousFamille ?? "";
    for (let i = 1; i <= dims.nb; i++) { cells[`dim${i}`] = a?.dimVals[i] ?? ""; cells[`dimc${i}`] = a?.dimCodes[i] ?? ""; }
    const tons: Record<string, string> = {};
    const liens: LigneT["liens"] = {};
    for (const v of visibles) {
      const n = p.s.get(v.code) ?? 0;
      cells[`dep:${v.code}`] = qte(n);
      tons[`dep:${v.code}`] = n < 0 ? "#dc2626" : n === 0 ? "#9ca3af" : "";
      if (v.code !== mien?.code && n > 0 && mien) liens[`dep:${v.code}`] = { href: `/app/stock/transferts/fiche?de=${v.code}&vers=${mien.code}&article=${p.id}`, label: "Demander", titre: `Demander un transfert de ${v.name} vers ${mien.name}` };
    }
    for (const [c] of etabs) cells[`etab:${c}`] = qte(visibles.filter((v) => v.etablissement === c).reduce((n, v) => n + (p.s.get(v.code) ?? 0), 0));
    return { id: p.id, href: `/app/stock/article?id=${p.id}`, cells, tons, liens };
  });
  return (
    <>
      <div className="row">
        <h1>Disponible par établissement</h1>
        <span className="spacer" />
        <Link className="btn" href="/app/stock/transferts">Transferts</Link>
      </div>
      <form data-filtres className="card ach-filtres" style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", alignItems: "flex-end", marginBottom: ".5rem" }}>
        <div className="field" style={{ margin: 0 }}><label htmlFor="mien">Mon dépôt</label><select id="mien" name="mien" defaultValue={mien?.code}>{tous.map((x) => <option key={x.code} value={x.code}>{x.code} · {x.name} ({x.etabName})</option>)}</select></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="aff">Affichage</label><select id="aff" name="aff" defaultValue={aff}>{AFFICHAGES.map((a) => <option key={a.v} value={a.v}>{a.label}</option>)}</select></div>
        <div className="field" style={{ margin: 0, minWidth: 220 }}><label htmlFor="q">Article</label><input id="q" name="q" defaultValue={sp.q} placeholder="Code, nom, dimension…" /></div>
        <DimSelects opts={dimOptions(tenant.settings, tenant.metier)} values={dc} idPrefix="se" />
        {autres && <label className="chk" style={{ margin: 0 }}><input type="checkbox" name="avec" value="1" defaultChecked={sp.avec === "1"} /><span>Disponible ailleurs</span></label>}
      </form>
      <div className="stats" style={{ maxHeight: 64, overflowY: "auto" }}>
        {visibles.map((v) => (
          <div key={v.code} className="card stat"><div className="muted">{v.code} · {v.name}{v.central ? " (dépôt central)" : ""}</div><div className="value">{tot(v.code).toLocaleString("fr-FR")}</div><div className="muted" style={{ fontSize: ".8rem" }}>{v.etabName} · {euros(val(v.code))}</div></div>
        ))}
        {transit > 0 && <div className="card stat"><div className="muted">En transit</div><div className="value">{transit.toLocaleString("fr-FR")}</div></div>}
      </div>
      <ZoneAjustee>
        <TableauColonnes tableId="tbl-stock-etab" colonnes={colonnes} lignes={lignes} initial={initial} lienCle="name" vide="Aucun article." />
      </ZoneAjustee>
    </>
  );
}
