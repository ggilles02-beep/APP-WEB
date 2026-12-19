import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { codesEtab } from "@/lib/stock-etab";
import { etablissementsFor } from "@/lib/societe";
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
import { colonnesArticle, cellulesArticle, colonnesInitiales, colonnesPrix, cellulesPrix } from "@/lib/stock-colonnes";
import { composer, lireSelAff } from "@/lib/stock-generiques";
import { ChoixAffichage } from "@/components/ChoixAffichage";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { ecrirePreference, lirePreference } from "@/app/app/preferences-actions";
import { socNum } from "@/lib/societe";

/** Flash article (stock) : vue rapide du stock, de ce qui est en commande et des ventes récentes. */
export default async function FlashStock({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const seuil = socNum(tenant.settings, "stock", "seuilAlerte");
  const seuilMax = socNum(tenant.settings, "stock", "seuilMaxi");
  const etab = codesEtab(typeof sp.etab === "string" ? sp.etab : undefined, tenant.settings);
  const all = await stockList(tenant.id, { etab, settings: tenant.settings });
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
  const { sel, aChange, valeurs } = lireSelAff(sp, prefs?.["aff:tbl-flash-stock"]);
  if (aChange && JSON.stringify(valeurs) !== JSON.stringify(prefs?.["aff:tbl-flash-stock"])) await ecrirePreference("colonnes_tableaux", { ...(prefs ?? {}), "aff:tbl-flash-stock": valeurs });
  const colonnes: ColDef[] = [
    ...colonnesArticle(tenant.settings, tenant.metier),
    { cle: "stock", label: "Stock", groupe: "Stock", num: true },
    { cle: "commande", label: "En commande", groupe: "Stock", num: true },
    { cle: "stockCmd", label: "Stock + commandes", groupe: "Stock", num: true },
    { cle: "vendu", label: "Vendu (30 j)", groupe: "Stock", num: true },
    { cle: "couv", label: "Couverture", groupe: "Stock", num: true },
    ...colonnesPrix(),
  ];
  const initial = await colonnesInitiales("tbl-flash-stock", colonnes, ["name", "code", "cat", "stock", "commande", "stockCmd", "vendu", "couv", "valA"]);
  const qt = (n: number) => n.toLocaleString("fr-FR");
  type L = (typeof rows)[number];
  const ligne = (r: L, sub: L[], id: string, nom?: string, sku?: string): LigneT => {
    const sm = (f: (k: L) => number) => sub.reduce((n, k) => n + f(k), 0);
    const s = sm((k) => k.stock ?? 0), o = sm((k) => ordered.get(k.id) ?? 0), v = sm((k) => soldBy.get(k.id) ?? 0);
    const cover = v > 0 ? Math.round((s / v) * 30) : null;
    const c = cellulesArticle(art.get(id), dims.nb, sku ?? r.sku ?? "");
    c.name = nom ?? art.get(id)?.designation ?? r.name;
    return { id, href: `/app/stock/article?id=${id}`, tons: { stock: s <= 0 ? "#dc2626" : s <= seuil ? "#d97706" : (art.get(id)?.seuilMaxi ?? seuilMax) > 0 && s > (art.get(id)?.seuilMaxi ?? seuilMax) ? "#2563eb" : "" }, cells: {
      ...c, stock: qt(s), commande: o ? qt(o) : "—", stockCmd: qt(s + o), vendu: v ? qt(v) : "—", couv: cover === null ? "—" : `${cover} j`,
      ...cellulesPrix(art.get(id), s),
      ...(sub.length > 1 ? (() => { const som = (f: (a: NonNullable<ReturnType<typeof art.get>>, q: number) => number) => euros(sub.reduce((n, k) => { const a = art.get(k.id); return a ? n + f(a, Math.max(0, k.stock ?? 0)) : n; }, 0));
        return { valA: som((a, q) => (a.costCents ?? 0) * q), valR: som((a, q) => (a.revientCents ?? 0) * q), valV: som((a, q) => Math.round(a.priceCents / (1 + a.vatRate / 10000)) * q), valVT: som((a, q) => a.priceCents * q) }; })() : {}),
    } };
  };
  const items = composer(rows.map((r) => ({ id: r.id, r, sub: [r] as L[], nom: undefined as string | undefined, sku: undefined as string | undefined })), sel, (id) => art.get(id)?.parentId ?? undefined,
    (pid, kids) => ({ id: pid, r: kids[0].r, sub: kids.map((k) => k.r), nom: art.get(pid)?.name, sku: art.get(pid)?.sku }));
  const lignes: LigneT[] = items.map((x) => ligne(x.r, x.sub, x.id, x.nom, x.sku));
  return (
    <>
      <h1>Flash article (stock)</h1>
      <form data-filtres className="card row" style={{ marginBottom: "1.2rem", alignItems: "flex-end" }}>
        <div style={{ flex: 1, minWidth: 220 }}><label htmlFor="q">Article, référence ou catégorie</label><input id="q" name="q" defaultValue={q} placeholder="Rechercher ou scanner…" autoFocus /></div>
        {etablissementsFor(tenant.settings).etablissements.length > 1 && <ChoixEtablissements options={etablissementsFor(tenant.settings).etablissements} value={etab} />}
        <ChoixAffichage sel={sel} />
      </form>
      <ZoneAjustee>
        <TableauColonnes tableId="tbl-flash-stock" colonnes={colonnes} lignes={lignes} initial={initial} lienCle="name" titre="Flash stock" vide="Aucun article trouvé." />
      </ZoneAjustee>
    </>
  );
}
