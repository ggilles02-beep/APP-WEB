import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { articleRows } from "@/lib/recherche";
import { dimensionsFor } from "@/lib/societe";
import { colonnesArticle, cellulesArticle, colonnesInitiales } from "@/lib/stock-colonnes";
import { composer, lireSelAff, modeAff } from "@/lib/stock-generiques";
import { ChoixAffichage } from "@/components/ChoixAffichage";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { ecrirePreference, lirePreference } from "@/app/app/preferences-actions";
import { formatVat } from "@/lib/metiers";

/** Flash article (prix de vente) : prix TTC / HT, prix d'achat, marge, taux de marque et coefficient. */
export default async function FlashPrix({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const all = await db
    .select({ p: schema.products, category: schema.categories.name })
    .from(schema.products)
    .leftJoin(schema.categories, eq(schema.categories.id, schema.products.categoryId))
    .where(and(eq(schema.products.tenantId, tenant.id)))
    .orderBy(asc(schema.products.name));
  const rows = q ? all.filter(({ p, category }) => `${p.name} ${p.sku ?? ""} ${category ?? ""}`.toLowerCase().includes(q.toLowerCase())) : all;
  const { rows: arts } = await articleRows(tenant.id, tenant.settings, tenant.metier);
  const art = new Map(arts.map((a) => [a.id, a]));
  const dims = dimensionsFor(tenant.settings, tenant.metier);
  const prefs = (await lirePreference("colonnes_tableaux")) as Record<string, string[]> | null;
  const { sel, aChange, valeurs } = lireSelAff(sp, prefs?.["aff:tbl-flash-prix"]);
  if (aChange && JSON.stringify(valeurs) !== JSON.stringify(prefs?.["aff:tbl-flash-prix"])) await ecrirePreference("colonnes_tableaux", { ...(prefs ?? {}), "aff:tbl-flash-prix": valeurs });
  const aff = modeAff(sel);
  const garde = (aParent: boolean) => (aParent ? sel.dimensionnes || sel.generiques : sel.simples);
  // Génériques seulement : le générique porte le prix, ses déclinaisons sont masquées ; dimensionnés seulement : les génériques sont masqués.
  const parents = new Set(arts.map((a) => a.parentId).filter(Boolean));
  const visibles = rows.filter(({ p }) => (parents.has(p.id) ? sel.generiques : p.parentId ? sel.dimensionnes : sel.simples));
  const colonnes: ColDef[] = [
    ...colonnesArticle(tenant.settings, tenant.metier),
    { cle: "ttc", label: "Prix TTC", groupe: "Prix et valeurs", num: true },
    { cle: "tva", label: "TVA", groupe: "Prix et valeurs", num: true },
    { cle: "ht", label: "Prix HT", groupe: "Prix et valeurs", num: true },
    { cle: "pa", label: "Prix d'achat HT", groupe: "Prix et valeurs", num: true },
    { cle: "marge", label: "Marge HT", groupe: "Prix et valeurs", num: true },
    { cle: "taux", label: "Taux de marque", groupe: "Prix et valeurs", num: true },
    { cle: "coef", label: "Coef.", groupe: "Prix et valeurs", num: true },
  ];
  const initial = await colonnesInitiales("tbl-flash-prix", colonnes, ["name", "code", "cat", "ttc", "tva", "ht", "pa", "marge", "taux", "coef"]);
  const pct = (v: number) => `${v.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
  const lignes: LigneT[] = visibles.map(({ p, category }) => {
    const ht = Math.round(p.priceCents / (1 + p.vatRate / 10000));
    const marge = p.costCents != null ? ht - p.costCents : null;
    const c = cellulesArticle(art.get(p.id), dims.nb, p.sku ?? "");
    c.name = art.get(p.id)?.designation ?? p.name; if (!c.cat) c.cat = category ?? "";
    return { id: p.id, href: `/app/articles/fiche?id=${p.id}`, tons: { marge: marge !== null && marge < 0 ? "#dc2626" : "" }, cells: {
      ...c, ttc: euros(p.priceCents), tva: formatVat(p.vatRate), ht: euros(ht), pa: p.costCents != null ? euros(p.costCents) : "—", marge: marge !== null ? euros(marge) : "—",
      taux: marge !== null && ht ? pct((marge / ht) * 100) : "—", coef: p.costCents ? (p.priceCents / p.costCents).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) : "—" } };
  });
  return (
    <>
      <h1>Flash article (prix de vente)</h1>
      <form data-filtres className="card row" style={{ marginBottom: "1.2rem", alignItems: "flex-end" }}>
        <div style={{ flex: 1, minWidth: 220 }}><label htmlFor="q">Article, référence ou catégorie</label><input id="q" name="q" defaultValue={q} placeholder="Rechercher ou scanner…" autoFocus /></div>
        <ChoixAffichage sel={sel} />
      </form>
      <ZoneAjustee>
        <TableauColonnes tableId="tbl-flash-prix" colonnes={colonnes} lignes={lignes} initial={initial} lienCle="name" titre="Flash prix" vide="Aucun article trouvé." />
      </ZoneAjustee>
    </>
  );
}
