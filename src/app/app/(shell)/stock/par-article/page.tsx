import { FUSEAU } from "@/lib/fuseau";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { codesEtab } from "@/lib/stock-etab";
import { etablissementsFor } from "@/lib/societe";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { readFilters } from "@/lib/encaissements";
import { betweenDays } from "@/lib/periode";
import { stockList } from "@/lib/stock";
import { articleRows } from "@/lib/recherche";
import { dimensionsFor } from "@/lib/societe";
import { colonnesArticle, cellulesArticle, colonnesInitiales } from "@/lib/stock-colonnes";
import { composer, lireSelAff } from "@/lib/stock-generiques";
import { ChoixAffichage } from "@/components/ChoixAffichage";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { ecrirePreference, lirePreference } from "@/app/app/preferences-actions";
import { PeriodFilter } from "@/components/PeriodFilter";

/** Tableau de bord par article : entrées, sorties, ventes, inventaires sur la période. */
export default async function ParArticle({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const etab = codesEtab(sp.etab, tenant.settings);
  const f = readFilters({ du: sp.du ?? new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU }).slice(0, 8) + "01", au: sp.au });
  const m = schema.stockMovements;
  const sums = await db
    .select({ id: m.productId, type: m.type, q: sql<number>`sum(${m.quantity})::float` })
    .from(m)
    .where(and(eq(m.tenantId, tenant.id), betweenDays(m.createdAt, f.from, f.to), etab.length ? inArray(m.etablissement, etab) : undefined))
    .groupBy(m.productId, m.type);
  const by = new Map<string, Record<string, number>>();
  for (const s of sums) by.set(s.id, { ...(by.get(s.id) ?? {}), [s.type]: s.q });
  const rows = await stockList(tenant.id, { etab, settings: tenant.settings });
  const n = (v?: number) => (v ? `${v > 0 ? "+" : ""}${v.toLocaleString("fr-FR")}` : "—");
  const prefs = (await lirePreference("colonnes_tableaux")) as Record<string, string[]> | null;
  const { sel, aChange, valeurs } = lireSelAff(sp, prefs?.["aff:tbl-par-article"]);
  if (aChange && JSON.stringify(valeurs) !== JSON.stringify(prefs?.["aff:tbl-par-article"])) await ecrirePreference("colonnes_tableaux", { ...(prefs ?? {}), "aff:tbl-par-article": valeurs });
  const { rows: arts } = await articleRows(tenant.id, tenant.settings, tenant.metier);
  const art = new Map(arts.map((a) => [a.id, a]));
  const dims = dimensionsFor(tenant.settings, tenant.metier);
  const colonnes: ColDef[] = [
    ...colonnesArticle(tenant.settings, tenant.metier),
    { cle: "entrees", label: "Entrées", groupe: "Mouvements", num: true },
    { cle: "sorties", label: "Sorties", groupe: "Mouvements", num: true },
    { cle: "ventes", label: "Ventes", groupe: "Mouvements", num: true },
    { cle: "annul", label: "Annulations", groupe: "Mouvements", num: true },
    { cle: "inv", label: "Inventaires / ajust.", groupe: "Mouvements", num: true },
    { cle: "var", label: "Variation", groupe: "Mouvements", num: true },
    { cle: "stock", label: "Stock actuel", groupe: "Stock", num: true },
  ];
  const initial = await colonnesInitiales("tbl-par-article", colonnes, ["name", "entrees", "sorties", "ventes", "annul", "inv", "var", "stock"]);
  type R = (typeof rows)[number];
  const ligne = (sub: R[], id: string, nom?: string): LigneT => {
    const d: Record<string, number> = {};
    for (const r of sub) for (const [t, q] of Object.entries(by.get(r.id) ?? {})) d[t] = (d[t] ?? 0) + q;
    const total = Object.values(d).reduce((x, y) => x + y, 0);
    const c = cellulesArticle(art.get(id), dims.nb, sub[0].sku ?? ""); c.name = nom ?? art.get(id)?.designation ?? sub[0].name;
    return { id, href: `/app/stock/article?id=${id}`, cells: { ...c, entrees: n(d.entree), sorties: n(d.sortie), ventes: n(d.vente), annul: n(d.annulation), inv: n((d.inventaire ?? 0) + (d.ajustement ?? 0)), var: n(Math.round(total * 1000) / 1000), stock: sub.reduce((x, r) => x + (r.stock ?? 0), 0).toLocaleString("fr-FR") } };
  };
  const items = composer(rows.map((r) => ({ id: r.id, sub: [r] as R[], nom: undefined as string | undefined })), sel, (id) => art.get(id)?.parentId ?? undefined,
    (pid, kids) => ({ id: pid, sub: kids.flatMap((k) => k.sub), nom: art.get(pid)?.name }));
  const lignes: LigneT[] = items.map((x) => ligne(x.sub, x.id, x.nom));
  return (
    <>
      <h1>Tableau de bord par article</h1>
      <PeriodFilter base="/app/stock/par-article" from={f.from} to={f.to}>
        {etablissementsFor(tenant.settings).etablissements.length > 1 && <ChoixEtablissements options={etablissementsFor(tenant.settings).etablissements} value={etab} />}
        <ChoixAffichage sel={sel} />
      </PeriodFilter>
      <ZoneAjustee>
        <TableauColonnes tableId="tbl-par-article" colonnes={colonnes} lignes={lignes} initial={initial} lienCle="name" titre="Par article" vide="Aucun article suivi en stock." />
      </ZoneAjustee>
    </>
  );
}
