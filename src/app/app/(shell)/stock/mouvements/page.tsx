import { FUSEAU } from "@/lib/fuseau";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { readFilters } from "@/lib/encaissements";
import { betweenDays } from "@/lib/periode";
import { MOVEMENT_LABELS } from "@/lib/stock";
import { articleRows } from "@/lib/recherche";
import { dimensionsFor } from "@/lib/societe";
import { colonnesArticle, cellulesArticle, colonnesInitiales } from "@/lib/stock-colonnes";
import { composer, lireSelAff, modeAff } from "@/lib/stock-generiques";
import { ChoixAffichage } from "@/components/ChoixAffichage";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { ecrirePreference, lirePreference } from "@/app/app/preferences-actions";
import { PeriodFilter } from "@/components/PeriodFilter";

export default async function MouvementsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const f = readFilters(sp);
  const type = sp.type ?? "";
  const m = schema.stockMovements;
  const conds = [eq(m.tenantId, tenant.id), betweenDays(m.createdAt, f.from, f.to)];
  if (type) conds.push(eq(m.type, type));
  const rows = await db
    .select({ m, product: schema.products.name, user: schema.users.name })
    .from(m)
    .innerJoin(schema.products, eq(schema.products.id, m.productId))
    .leftJoin(schema.users, eq(schema.users.id, m.userId))
    .where(and(...conds))
    .orderBy(desc(m.createdAt))
    .limit(500);

  const prefs = (await lirePreference("colonnes_tableaux")) as Record<string, string[]> | null;
  const { sel, aChange, valeurs } = lireSelAff(sp, prefs?.["aff:tbl-mouvements"]);
  if (aChange && JSON.stringify(valeurs) !== JSON.stringify(prefs?.["aff:tbl-mouvements"])) await ecrirePreference("colonnes_tableaux", { ...(prefs ?? {}), "aff:tbl-mouvements": valeurs });
  const aff = modeAff(sel);
  const garde = (aParent: boolean) => (aParent ? sel.dimensionnes || sel.generiques : sel.simples);
  const { rows: arts } = await articleRows(tenant.id, tenant.settings, tenant.metier);
  const art = new Map(arts.map((a) => [a.id, a]));
  const dims = dimensionsFor(tenant.settings, tenant.metier);
  const lib = (t: string) => MOVEMENT_LABELS[t] ?? t;
  const colonnes: ColDef[] = [
    { cle: "date", label: "Date", groupe: "Mouvement" },
    ...colonnesArticle(tenant.settings, tenant.metier),
    { cle: "type2", label: "Mouvement", groupe: "Mouvement" },
    { cle: "qte", label: "Quantité", groupe: "Mouvement", num: true },
    { cle: "apres", label: "Stock après", groupe: "Mouvement", num: true },
    { cle: "par", label: "Par", groupe: "Mouvement" },
    { cle: "note", label: "Commentaire", groupe: "Mouvement" },
    { cle: "piece", label: "N° de pièce", groupe: "Mouvement" },
    { cle: "motif", label: "Motif", groupe: "Mouvement" },
    { cle: "etab", label: "Établissement", groupe: "Mouvement" },
  ];
  const initial = await colonnesInitiales("tbl-mouvements", colonnes, ["date", "name", "type2", "qte", "apres", "par", "note"]);
  const lignes: LigneT[] = rows.filter(({ m: r }) => garde(Boolean(art.get(r.productId)?.parentId))).map(({ m: r, product, user: u }) => {
    const pid = aff === "generiques" ? art.get(r.productId)?.parentId : null;
    const a = art.get(pid ?? r.productId);
    return { id: r.id, href: `/app/stock/article?id=${pid ?? r.productId}`, tons: { qte: r.quantity < 0 ? "#dc2626" : "#059669" }, cells: {
      ...cellulesArticle(a, dims.nb), name: a?.designation ?? product,
      date: r.createdAt.toLocaleString("fr-FR", { timeZone: FUSEAU, dateStyle: "short", timeStyle: "short" }), type2: lib(r.type),
      qte: `${r.quantity > 0 ? "+" : ""}${r.quantity.toLocaleString("fr-FR")}`, apres: r.stockAfter?.toLocaleString("fr-FR") ?? "", par: u ?? "", note: r.note ?? "", piece: r.piece ?? "", motif: r.motif ?? "", etab: r.etablissement ?? "" } };
  });
  return (
    <>
      <h1>Mouvements de stock</h1>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      <PeriodFilter base="/app/stock/mouvements" from={f.from} to={f.to}>
        <div>
          <label>Type</label>
          <select name="type" defaultValue={type}>
            <option value="">Tous</option>
            {Object.entries(MOVEMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <ChoixAffichage sel={sel} />
      </PeriodFilter>
      <ZoneAjustee>
        <TableauColonnes tableId="tbl-mouvements" colonnes={colonnes} lignes={lignes} initial={initial} lienCle="name" titre="Mouvements de stock" vide="Aucun mouvement sur cette période." />
      </ZoneAjustee>
    </>
  );
}
