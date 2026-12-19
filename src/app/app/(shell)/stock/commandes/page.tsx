import { FUSEAU } from "@/lib/fuseau";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { ORDER_STATUS, ref } from "@/lib/achats";
import { contient } from "@/lib/recherche-texte";
import { RechercheAssistee } from "@/components/RechercheAssistee";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { codesEtab } from "@/lib/stock-etab";
import { etablissementsFor } from "@/lib/societe";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { colonnesInitiales } from "@/lib/stock-colonnes";

type SP = { statut?: string; fournisseur?: string; du?: string; au?: string; q?: string; etab?: string };

export default async function Commandes({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const auj = new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU });
  const du = sp.du ?? auj, au = sp.au ?? auj;
  const etabs = etablissementsFor(tenant.settings).etablissements;
  const etab = codesEtab(sp.etab, tenant.settings);
  const all = await db.query.purchaseOrders.findMany({ where: eq(schema.purchaseOrders.tenantId, tenant.id), orderBy: desc(schema.purchaseOrders.number) });
  const jour = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: FUSEAU });
  const q = (sp.q ?? "").trim().toLowerCase();
  const rows = all.filter((o) => (!sp.statut || o.status === sp.statut) && (!sp.fournisseur || contient(o.supplier, sp.fournisseur)) && (!etab.length || etab.includes(o.infos?.etablissement ?? ""))
    && (!du || jour(o.createdAt) >= du) && (!au || jour(o.createdAt) <= au) && (!q || ref("C", o.number).toLowerCase().includes(q) || o.lines.some((l) => (l.name ?? "").toLowerCase().includes(q))));
  const colonnes: ColDef[] = [
    { cle: "numero", label: "N°", groupe: "Commande" }, { cle: "date", label: "Date", groupe: "Commande" }, { cle: "fournisseur", label: "Fournisseur", groupe: "Commande" },
    { cle: "prevue", label: "Livraison prévue", groupe: "Commande" }, { cle: "articles", label: "Articles", groupe: "Montants", num: true }, { cle: "ht", label: "Montant HT", groupe: "Montants", num: true, accent: true },
    { cle: "reception", label: "Réception", groupe: "Commande" }, { cle: "statut", label: "Statut", groupe: "Commande" },
  ];
  const initial = await colonnesInitiales("tbl-commandes-fournisseurs", colonnes, ["numero", "date", "fournisseur", "prevue", "articles", "ht", "reception", "statut"]);
  const lignes: LigneT[] = rows.map((o) => {
    const st = ORDER_STATUS[o.status] ?? ORDER_STATUS.brouillon;
    const qty = o.lines.reduce((s, l) => s + l.qty, 0);
    const rec = o.lines.reduce((s, l) => s + Math.min(l.received, l.qty), 0);
    const ht = o.lines.reduce((s, l) => s + Math.round(l.qty * (l.unitCostCents ?? 0)), 0);
    return { id: o.id, href: `/app/stock/commandes/fiche?id=${o.id}`,
      cells: { numero: ref("C", o.number), date: o.createdAt.toLocaleDateString("fr-FR", { timeZone: FUSEAU }), fournisseur: o.supplier, prevue: o.expectedDate ? o.expectedDate.split("-").reverse().join("/") : "—", articles: String(o.lines.length), ht: euros(ht), reception: qty ? `${Math.round((rec / qty) * 100)} %` : "—", statut: st.label },
      brut: { ht: ht / 100 }, tons: { statut: st.color } };
  });
  return (
    <>
      <div className="row">
        <h1>Commandes fournisseurs</h1>
        <span className="spacer" />
        <Link className="btn btn-primary" href="/app/stock/commandes/fiche">+ Nouvelle commande</Link>
      </div>
      <form data-filtres key={`${sp.statut}|${sp.fournisseur}|${sp.etab}|${du}|${au}`} className="card row ach-filtres filtres-1l" style={{ alignItems: "center", marginBottom: ".5rem" }}>
        <div className="field"><label htmlFor="c-four">Fournisseur</label><RechercheAssistee type="fournisseur" id="c-four" name="fournisseur" defaultValue={sp.fournisseur ?? ""} placeholder="Tous" ariaLabel="Fournisseur" /></div>
        {etabs.length > 1 && <ChoixEtablissements options={etabs} value={etab} />}
        <div className="field"><label htmlFor="c-st">Statut</label><select id="c-st" name="statut" defaultValue={sp.statut ?? ""}><option value="">Tous</option>{Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
        <div className="field"><label htmlFor="c-du">Du</label><input id="c-du" type="date" name="du" defaultValue={du} /></div>
        <div className="field"><label htmlFor="c-au">Au</label><input id="c-au" type="date" name="au" defaultValue={au} /></div>
        <div className="field"><label htmlFor="c-q">N° ou article</label><input id="c-q" name="q" defaultValue={sp.q ?? ""} style={{ width: "8rem" }} /></div>
        <Link className="btn" href="/app/stock/commandes?du=&au=">Tout afficher</Link>
      </form>
      <ZoneAjustee>
        <TableauColonnes tableId="tbl-commandes-fournisseurs" colonnes={colonnes} lignes={lignes} initial={initial} lienCle="numero"
          pied={{ numero: `${rows.length} commande${rows.length > 1 ? "s" : ""}`, ht: euros(rows.reduce((t, o) => t + o.lines.reduce((s, l) => s + Math.round(l.qty * (l.unitCostCents ?? 0)), 0), 0)) }} vide="Aucune commande." />
      </ZoneAjustee>
    </>
  );
}
