import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { colonnesDimensions, valeursDimensions } from "@/lib/dim-colonnes-ventes";
import { colonnesInitiales } from "@/lib/stock-colonnes";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { formatVat } from "@/lib/metiers";
import { readFilters } from "@/lib/encaissements";
import { articlesVendus } from "@/lib/articles-vendus";
import { FiltresTickets } from "@/components/FiltresTickets";
import { idsSelonCriteres, lireCriteresTickets } from "@/lib/tickets-filtres";

/** Articles vendus : mêmes critères que Consultation des tickets, haut serré (GYL 11 déc.). */
export default async function ArticlesVendusPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireUser();
  const sp = await searchParams;
  const c = await lireCriteresTickets(tenant.id, tenant.settings, d, sp);
  const f = { ...readFilters(sp), from: c.du, to: c.au };
  const rows = await articlesVendus(tenant.id, f, await idsSelonCriteres(tenant.id, tenant.settings, c));
  const total = rows.reduce((a, r) => a + r.total, 0);
  const ht = rows.reduce((a, r) => a + r.ht, 0);
  const qte = rows.reduce((a, r) => a + r.qty, 0);
  const colonnes: ColDef[] = [
    { cle: "code", label: "Code article", groupe: "Article" },
    { cle: "article", label: "Article", groupe: "Article" },
    ...colonnesDimensions(tenant.settings, tenant.metier),
    { cle: "dims", label: "Dimensions (toutes)", groupe: "Article" },
    { cle: "cat", label: "Catégorie", groupe: "Article" },
    { cle: "vendeur", label: "Vendeur", groupe: "Ventes" },
    { cle: "caisse", label: "Caisse", groupe: "Ventes" },
    { cle: "qty", label: "Quantité", groupe: "Ventes", num: true },
    { cle: "tickets", label: "Tickets", groupe: "Ventes", num: true },
    { cle: "tva", label: "TVA", groupe: "Ventes", num: true },
    { cle: "remises", label: "Remises", groupe: "Ventes", num: true },
    { cle: "ht", label: "Total HT", groupe: "Ventes", num: true },
    { cle: "ttc", label: "Total TTC", groupe: "Ventes", num: true, accent: true },
    { cle: "part", label: "Part", groupe: "Ventes", num: true },
  ];
  const initial = await colonnesInitiales("tbl-articles-vendus", colonnes, ["code", "article", "vendeur", "qty", "ht", "ttc"]);
  const dimInfo = await valeursDimensions(tenant.id);
  const lignes: LigneT[] = rows.map((r, i) => ({
    id: `${i}-${r.label}-${r.vatRate}`,
    cells: {
      ...Object.fromEntries(Object.entries(dimInfo.get(r.productId ?? "")?.dimVals ?? {}).map(([k, v]) => [`dim${k}`, v])),
      code: r.code ?? "", article: r.label, dims: (r.variant?.values ?? []).join(" / "), cat: r.category ?? "—", vendeur: r.vendeurs, caisse: r.caisses,
      qty: r.qty.toLocaleString("fr-FR"), tickets: String(r.tickets), tva: formatVat(r.vatRate), remises: r.discount ? euros(r.discount) : "",
      ht: euros(r.ht), ttc: euros(r.total), part: `${total ? Math.round((r.total / total) * 100) : 0} %`,
    },
  }));
  const pied: Record<string, string> = { code: "Total", qty: qte.toLocaleString("fr-FR"), tickets: "", tva: "", part: "", remises: euros(rows.reduce((a, r) => a + (r.discount || 0), 0)), ht: euros(ht), ttc: euros(total) };

  return (
    <>
      <div className="row">
        <h1>Articles vendus</h1>
        <span className="spacer" />
        <span className="av-totaux">
          <span>CA TTC <b>{euros(total)}</b></span>
          <span>CA HT <b>{euros(ht)}</b></span>
          <span>Quantité <b>{qte.toLocaleString("fr-FR")}</b></span>
          <span>Articles <b>{rows.length}</b></span>
        </span>
      </div>
      <FiltresTickets c={c} clients={tenant.settings.modules.clients} />
      <ZoneAjustee>
        <TableauColonnes tableId="tbl-articles-vendus" colonnes={colonnes} lignes={lignes} initial={initial} pied={pied} vide="Aucune vente sur cette période." />
      </ZoneAjustee>
    </>
  );
}
