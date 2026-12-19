import { FUSEAU } from "@/lib/fuseau";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { requireRight } from "@/lib/auth";
import { socNum } from "@/lib/societe";
import { euros } from "@/lib/money";
import { stockList } from "@/lib/stock";
import { stockAttendu } from "@/lib/annonces";
import { dimCritFrom, dimInfos, dimOptions, hasDimCrit, matchDims } from "@/lib/dimfiltre";
import { ChoixAffichage } from "@/components/ChoixAffichage";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { articleRows } from "@/lib/recherche";
import { depotsInfo, stockParDepot } from "@/lib/transferts";
import { dimensionsFor } from "@/lib/societe";
import { lirePreference } from "@/app/app/preferences-actions";
import { db, schema } from "@/db";
import { eq, max } from "drizzle-orm";
import { colonnesInitiales, dimsUtiles, cellulesPrix } from "@/lib/stock-colonnes";
import { composer, lireSelAff } from "@/lib/stock-generiques";
import { ecrirePreference } from "@/app/app/preferences-actions";
import { DimSelects } from "@/components/DimSelects";

export default async function StockDisponible({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireRight("gestion");
  const LOW_STOCK = socNum(tenant.settings, "stock", "seuilAlerte");
  const MAX_STOCK = socNum(tenant.settings, "stock", "seuilMaxi");
  const sp = await searchParams;
  const { q = "", filtre = "" } = sp;
  const dc = dimCritFrom(sp);
  const dopts = dimOptions(tenant.settings, tenant.metier);
  let rows = await stockList(tenant.id);
  const attendu = await stockAttendu(tenant.id);
  if (hasDimCrit(dc)) { const di = await dimInfos(tenant.id); rows = rows.filter((r) => matchDims(di.get(r.id), dc)); }
  const codeBarre = (r: (typeof rows)[number]) => { const p = (r.profile ?? {}) as Record<string, unknown>; return typeof p.codeBarre === "string" ? p.codeBarre : ""; };
  if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q.toLowerCase()) || r.sku?.toLowerCase().includes(q.toLowerCase()) || codeBarre(r).includes(q));
  if (filtre === "rupture") rows = rows.filter((r) => (r.stock ?? 0) <= 0);
  if (filtre === "faible") rows = rows.filter((r) => (r.stock ?? 0) > 0 && (r.stock ?? 0) <= LOW_STOCK);
  const maxiDe = (r: (typeof rows)[number]) => { const o = (r.profile ?? {}) as Record<string, unknown>; return typeof o.seuilMaxi === "number" ? o.seuilMaxi : MAX_STOCK; };
  if (filtre === "surstock") rows = rows.filter((r) => maxiDe(r) > 0 && (r.stock ?? 0) > maxiDe(r));

  const { rows: arts } = await articleRows(tenant.id, tenant.settings, tenant.metier);
  const art = new Map(arts.map((a) => [a.id, a]));
  // Visibilité : sans le droit « stockAutres », seulement son établissement ; sinon ceux dont le stock est visible (le gérant voit tout).
  const tousDepots = depotsInfo(tenant.settings);
  const prefEtab = (await lirePreference("etablissement")) as string | null;
  const monEtab = tousDepots.find((x) => x.etablissement === prefEtab)?.etablissement ?? tousDepots.find((x) => x.principal)?.etablissement ?? tousDepots[0]?.etablissement;
  const depots = tousDepots.filter((x) => d.gerant || x.etablissement === monEtab || (d.action("stockAutres") && x.visible));
  const parDepot = await stockParDepot(tenant.id, tenant.settings, rows.map((r) => r.id));
  const dm = await db.select({ id: schema.stockMovements.productId, le: max(schema.stockMovements.createdAt) }).from(schema.stockMovements).where(eq(schema.stockMovements.tenantId, tenant.id)).groupBy(schema.stockMovements.productId);
  const dernier = new Map(dm.map((d) => [d.id, d.le]));
  const dims = dimensionsFor(tenant.settings, tenant.metier);
  const etabs = [...new Map(depots.map((d) => [d.etablissement, d.etabName])).entries()];

  const prefsAff = (await lirePreference("colonnes_tableaux")) as Record<string, string[]> | null;
  const { sel, aChange, valeurs } = lireSelAff(sp, prefsAff?.["aff:tbl-stock"]);
  if (aChange && JSON.stringify(valeurs) !== JSON.stringify(prefsAff?.["aff:tbl-stock"])) await ecrirePreference("colonnes_tableaux", { ...(prefsAff ?? {}), "aff:tbl-stock": valeurs });
  {
    rows = composer(rows, sel, (id) => art.get(id)?.parentId ?? undefined, (pid, kids) => {
      const g = art.get(pid);
      const somme = (f: (k: (typeof rows)[number]) => number) => kids.reduce((n, k) => n + f(k), 0);
      attendu.set(pid, somme((k) => attendu.get(k.id) ?? 0));
      const m = new Map<string, number>();
      for (const k of kids) for (const [d, q] of parDepot.get(k.id) ?? []) m.set(d, (m.get(d) ?? 0) + q);
      parDepot.set(pid, m);
      const dates = kids.map((k) => dernier.get(k.id)).filter((x): x is Date => Boolean(x));
      if (dates.length) dernier.set(pid, new Date(Math.max(...dates.map((x) => x.getTime()))));
      return { ...kids[0], id: pid, name: g?.name ?? kids[0].name, sku: g?.sku ?? kids[0].sku, price: g?.priceCents ?? kids[0].price, cost: g?.costCents ?? null, category: g?.category ?? kids[0].category,
        stock: somme((k) => k.stock ?? 0), valueCost: somme((k) => k.valueCost ?? 0), valueSale: somme((k) => k.valueSale) };
    });
  }
  const colonnes: ColDef[] = [
    { cle: "code", label: "Code article", groupe: "Identification" },
    { cle: "ean", label: "Code-barres", groupe: "Identification" },
    { cle: "autres", label: "Autres codes", groupe: "Identification" },
    { cle: "name", label: "Désignation", groupe: "Identification" },
    { cle: "type", label: "Type", groupe: "Identification" },
    { cle: "cat", label: "Catégorie", groupe: "Classement" },
    { cle: "rayon", label: "Rayon", groupe: "Classement" },
    { cle: "famille", label: "Famille", groupe: "Classement" },
    { cle: "sousFamille", label: "Sous-famille", groupe: "Classement" },
    { cle: "marque", label: "Marque", groupe: "Classement" },
    { cle: "saison", label: "Saison", groupe: "Classement" },
    { cle: "collection", label: "Collection", groupe: "Classement" },
    { cle: "fournisseur", label: "Fournisseur", groupe: "Classement" },
    { cle: "unite", label: "Unité", groupe: "Classement" },
    ...(dims.actif ? Array.from({ length: dims.nb }, (_, i) => ({ cle: `dim${i + 1}`, label: dims.noms[i], groupe: "Dimensions", dimUtile: dimsUtiles(tenant.settings, tenant.metier).has(i + 1) })) : []),
    { cle: "codeCat", label: "Code catégorie", groupe: "Codes" },
    { cle: "codeRayon", label: "Code rayon", groupe: "Codes" },
    { cle: "codeFamille", label: "Code famille", groupe: "Codes" },
    { cle: "codeSousFamille", label: "Code sous-famille", groupe: "Codes" },
    ...(dims.actif ? Array.from({ length: dims.nb }, (_, i) => ({ cle: `dimc${i + 1}`, label: `Code ${dims.noms[i].toLowerCase()}`, groupe: "Codes" })) : []),
    { cle: "stock", label: "Stock", groupe: "Stock", num: true },
    { cle: "seuil", label: "Seuil d'alerte", groupe: "Stock", num: true },
    ...depots.map((d) => ({ cle: `dep:${d.code}`, label: `Dépôt ${d.name}`, code: d.code, nom: d.name, groupe: "Stock par dépôt", num: true })),
    ...(etabs.length > 1 ? [...etabs.map(([c, n]) => ({ cle: `etab:${c}`, label: `Étab. ${c} · ${n}`, code: c, nom: n, groupe: "Stock par établissement", num: true, accent: c === monEtab })), { cle: "totEtab", label: "Total des établissements", groupe: "Stock par établissement", num: true }] : []),
    { cle: "transit", label: "En transit", groupe: "Stock", num: true },
    { cle: "attendu", label: "Attendu", groupe: "Stock", num: true },
    { cle: "dernierMvt", label: "Dernier mouvement", groupe: "Stock" },
    { cle: "pv", label: "Prix vente TTC", groupe: "Prix et valeurs", num: true },
    { cle: "pvht", label: "Prix vente HT", groupe: "Prix et valeurs", num: true },
    { cle: "pa", label: "Prix d'achat HT", groupe: "Prix et valeurs", num: true },
    { cle: "pr", label: "Prix de revient", groupe: "Prix et valeurs", num: true },
    { cle: "dernierPr", label: "Dernier prix de revient", groupe: "Prix et valeurs", num: true },
    { cle: "valA", label: "Valeur (achat)", groupe: "Prix et valeurs", num: true },
    { cle: "valV", label: "Valeur (vente HT)", groupe: "Prix et valeurs", num: true },
    { cle: "valR", label: "Valeur (revient)", groupe: "Prix et valeurs", num: true },
    { cle: "valVT", label: "Valeur (vente TTC)", groupe: "Prix et valeurs", num: true },
  ];
  const DEFAUT = ["code", "name", "ean", "cat", "stock", "attendu", "pv", "pa", "valA"];
  const initial = await colonnesInitiales("tbl-stock", colonnes, ["code", "name", "ean", "cat", "stock", "attendu", "pv", "pa", "valA"]);
  const qte = (n: number) => n.toLocaleString("fr-FR");
  const f = (v: unknown) => (typeof v === "number" ? euros(v) : "");
  const lignes: LigneT[] = rows.map((r) => {
    const a = art.get(r.id);
    const pr = (r.profile ?? {}) as Record<string, unknown>;
    const s = r.stock ?? 0;
    const dp = parDepot.get(r.id) ?? new Map<string, number>();
    const cells: Record<string, string> = {
      code: r.sku ?? "", ean: a?.codes[0] ?? "", autres: (a?.codes ?? []).slice(1).join(" "), name: a?.designation ?? r.name, type: a?.typeLabel ?? "",
      cat: r.category ?? "", rayon: a?.rayon ?? "", famille: a?.famille ?? "", sousFamille: a?.sousFamille ?? "", marque: a?.marque ?? "", saison: a?.saison ?? "",
      collection: a?.collection ?? "", fournisseur: a?.fournisseur ?? "", unite: a?.unite ?? "",
      stock: qte(s), seuil: qte(a?.seuil ?? LOW_STOCK), transit: dp.get("transit") ? qte(dp.get("transit")!) : "",
      attendu: attendu.get(r.id) ? qte(attendu.get(r.id)!) : "",
      dernierMvt: dernier.get(r.id) ? dernier.get(r.id)!.toLocaleDateString("fr-FR", { timeZone: FUSEAU }) : "",
      pv: euros(r.price), pvht: euros(Math.round(r.price / (1 + r.vatRate / 10000))), pa: r.cost != null ? euros(r.cost) : "—",
      pr: f(pr.revientCents), dernierPr: f(pr.dernierRevientCents), valA: r.valueCost != null ? euros(r.valueCost) : "—", valV: euros(r.valueSale),
    };
    { const cp = cellulesPrix(a, s); cells.valR = cp.valR ?? ""; cells.valVT = cp.valVT ?? ""; }
    cells.codeCat = a?.codeCategorie ?? ""; cells.codeRayon = a?.codeRayon ?? ""; cells.codeFamille = a?.codeFamille ?? ""; cells.codeSousFamille = a?.codeSousFamille ?? "";
    for (let i = 1; i <= dims.nb; i++) { cells[`dim${i}`] = a?.dimVals[i] ?? ""; cells[`dimc${i}`] = a?.dimCodes[i] ?? ""; }
    for (const d of depots) cells[`dep:${d.code}`] = qte(dp.get(d.code) ?? 0);
    cells.totEtab = qte(depots.reduce((n, x) => n + (dp.get(x.code) ?? 0), 0));
    for (const [c] of etabs) cells[`etab:${c}`] = qte(depots.filter((d) => d.etablissement === c).reduce((n, d) => n + (dp.get(d.code) ?? 0), 0));
    return { id: r.id, href: `/app/stock/article?id=${r.id}`, cells, tons: { stock: s <= 0 ? "#dc2626" : s <= LOW_STOCK ? "#d97706" : maxiDe(r) > 0 && s > maxiDe(r) ? "#2563eb" : "" } };
  });

  return (
    <>
      <h1>Stock disponible</h1>
      {!tenant.settings.modules.stock && (
        <p className="error">Le module Stock est désactivé. Active-le dans Paramètres pour que les ventes décomptent le stock.</p>
      )}
      <form data-filtres className="card row" style={{ marginBottom: "1rem", alignItems: "flex-end", flexWrap: "wrap" }}>
        <div style={{ flex: 1 }}><label>Article ou référence</label><input name="q" defaultValue={q} placeholder="Rechercher…" /></div>
        <div>
          <label>Afficher</label>
          <select name="filtre" defaultValue={filtre}>
            <option value="">Tous les articles</option>
            <option value="faible">Stock faible (≤ {LOW_STOCK})</option>
            <option value="rupture">En rupture</option>
            {MAX_STOCK > 0 && <option value="surstock">Surstock (&gt; {MAX_STOCK})</option>}
          </select>
        </div>
        <ChoixAffichage sel={sel} />
        <DimSelects opts={dopts} values={dc} idPrefix="sd" />
      </form>
      <ZoneAjustee>
        <TableauColonnes tableId="tbl-stock" colonnes={colonnes} lignes={lignes} initial={initial} lienCle="name" vide="Aucun article suivi en stock. Renseigne un stock dans la fiche d'un article pour commencer." />
      </ZoneAjustee>
    </>
  );
}
