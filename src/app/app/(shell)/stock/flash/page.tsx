import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { stockList } from "@/lib/stock";
import { onOrder } from "@/lib/achats";
import { articleRows } from "@/lib/recherche";
import { dimensionsFor } from "@/lib/societe";
import { colonnesArticle, cellulesArticle, colonnesInitiales } from "@/lib/stock-colonnes";
import { AFFICHAGES, estAffichage } from "@/lib/stock-generiques";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { ecrirePreference, lirePreference } from "@/app/app/preferences-actions";
import { socNum } from "@/lib/societe";

/** Flash article (stock) : vue rapide du stock, de ce qui est en commande et des ventes récentes. */
export default async function FlashStock({ searchParams }: { searchParams: Promise<{ q?: string; aff?: string }> }) {
  const { tenant } = await requireRight("gestion");
  const { q = "", aff: affSp } = await searchParams;
  const seuil = socNum(tenant.settings, "stock", "seuilAlerte");
  const all = await stockList(tenant.id);
  const rows = q ? all.filter((r) => `${r.name} ${r.sku ?? ""} ${r.category ?? ""}`.toLowerCase().includes(q.toLowerCase())) : all;
  const ordered = await onOrder(tenant.id);
  const since = new Date(Date.now() - 30 * 86400000);
  const ids = rows.map((r) => r.id);
  const sold = ids.length
    ? await db
        .select({ id: schema.saleLines.productId, qty: sql<number>`sum(${schema.saleLines.quantity})::float` })
        .from(schema.saleLines)
        .innerJoin(schema.sales, eq(schema.sales.id, schema.saleLines.saleId))
        .where(and(eq(schema.sales.tenantId, tenant.id), gte(schema.sales.createdAt, since), inArray(schema.saleLines.productId, ids)))
        .groupBy(schema.saleLines.productId)
    : [];
  const soldBy = new Map(sold.map((s) => [s.id, s.qty]));
  const { rows: arts } = await articleRows(tenant.id, tenant.settings, tenant.metier);
  const art = new Map(arts.map((a) => [a.id, a]));
  const dims = dimensionsFor(tenant.settings, tenant.metier);
  const prefs = (await lirePreference("colonnes_tableaux")) as Record<string, string[]> | null;
  const aff = estAffichage(affSp) ? affSp : estAffichage(prefs?.["aff:tbl-flash-stock"]?.[0]) ? (prefs!["aff:tbl-flash-stock"][0] as (typeof AFFICHAGES)[number]["v"]) : "tous";
  if (estAffichage(affSp) && affSp !== prefs?.["aff:tbl-flash-stock"]?.[0]) await ecrirePreference("colonnes_tableaux", { ...(prefs ?? {}), "aff:tbl-flash-stock": [affSp] });
  const colonnes: ColDef[] = [
    ...colonnesArticle(tenant.settings, tenant.metier),
    { cle: "stock", label: "Stock", groupe: "Stock", num: true },
    { cle: "commande", label: "En commande", groupe: "Stock", num: true },
    { cle: "stockCmd", label: "Stock + commandes", groupe: "Stock", num: true },
    { cle: "vendu", label: "Vendu (30 j)", groupe: "Stock", num: true },
    { cle: "couv", label: "Couverture", groupe: "Stock", num: true },
    { cle: "valA", label: "Valeur (achat)", groupe: "Prix et valeurs", num: true },
  ];
  const initial = await colonnesInitiales("tbl-flash-stock", colonnes, ["name", "code", "cat", "stock", "commande", "stockCmd", "vendu", "couv", "valA"]);
  const qt = (n: number) => n.toLocaleString("fr-FR");
  type L = (typeof rows)[number];
  const ligne = (r: L, sub: L[], id: string, nom?: string, sku?: string): LigneT => {
    const sm = (f: (k: L) => number) => sub.reduce((n, k) => n + f(k), 0);
    const s = sm((k) => k.stock ?? 0), o = sm((k) => ordered.get(k.id) ?? 0), v = sm((k) => soldBy.get(k.id) ?? 0);
    const cover = v > 0 ? Math.round((s / v) * 30) : null;
    const c = cellulesArticle(art.get(id), dims.nb, sku ?? r.sku ?? "");
    c.name = nom ?? r.name;
    return { id, href: `/app/stock/article?id=${id}`, tons: { stock: s <= 0 ? "#dc2626" : s <= seuil ? "#d97706" : "" }, cells: {
      ...c, stock: qt(s), commande: o ? qt(o) : "—", stockCmd: qt(s + o), vendu: v ? qt(v) : "—", couv: cover === null ? "—" : `${cover} j`,
      valA: sub.some((k) => k.valueCost != null) ? euros(sm((k) => k.valueCost ?? 0)) : "—" } };
  };
  const lignes: LigneT[] = [];
  if (aff === "generiques") {
    const vus = new Map<string, L[]>();
    for (const r of rows) { const pid = art.get(r.id)?.parentId; if (pid) vus.set(pid, [...(vus.get(pid) ?? []), r]); else lignes.push(ligne(r, [r], r.id)); }
    for (const [pid, sub] of vus) lignes.push(ligne(sub[0], sub, pid, art.get(pid)?.name, art.get(pid)?.sku));
  } else {
    for (const r of rows) if (aff !== "dimensionnes" || art.get(r.id)?.parentId) lignes.push(ligne(r, [r], r.id));
  }
  return (
    <>
      <h1>Flash article (stock)</h1>
      <form data-filtres className="card row" style={{ marginBottom: "1.2rem", alignItems: "flex-end" }}>
        <div style={{ flex: 1, minWidth: 220 }}><label htmlFor="q">Article, référence ou catégorie</label><input id="q" name="q" defaultValue={q} placeholder="Rechercher ou scanner…" autoFocus /></div>
        <div><label htmlFor="aff">Affichage</label><select id="aff" name="aff" defaultValue={aff}>{AFFICHAGES.map((x) => <option key={x.v} value={x.v}>{x.label}</option>)}</select></div>
      </form>
      <ZoneAjustee>
        <TableauColonnes tableId="tbl-flash-stock" colonnes={colonnes} lignes={lignes} initial={initial} lienCle="name" titre="Flash stock" vide="Aucun article trouvé." />
      </ZoneAjustee>
    </>
  );
}
