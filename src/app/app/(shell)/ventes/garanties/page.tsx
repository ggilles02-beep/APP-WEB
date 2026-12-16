import { dateFr } from "@/lib/dates";
import Link from "next/link";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { socNum } from "@/lib/societe";
import { contient } from "@/lib/recherche-texte";
import { refTicket } from "@/lib/numerotation-caisse";
import { RechercheAssistee } from "@/components/RechercheAssistee";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { colonnesInitiales } from "@/lib/stock-colonnes";
const jj = (x?: string | null) => dateFr(x);

type SP = { statut?: string; client?: string; q?: string; du?: string; au?: string };
const jours = (a: string, b: string) => Math.round((new Date(b + "T12:00:00Z").getTime() - new Date(a + "T12:00:00Z").getTime()) / 86400000);

/** Garanties des articles vendus : dates figées au moment de la vente (début = jour du ticket), recherche par n° de série, ticket, client ou article. */
export default async function GarantiesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant, d } = await requireUser();
  if (!d.gerant && !d.action("garanties")) return <p className="error">Tu n&apos;as pas le droit de consulter les garanties.</p>;
  const sp = await searchParams;
  const auj = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  const alerte = socNum(tenant.settings, "articles", "garantieAlerteJours") || 30;
  const statut = sp.statut ?? "encours";
  const l = schema.saleLines, s = schema.sales;
  const rows = await db
    .select({ id: l.id, saleId: s.id, caisse: s.caisse, caisseNumber: s.caisseNumber, number: s.number, label: l.label, qty: l.quantity, note: l.note, mois: l.garantieMois, debut: l.garantieDebut, fin: l.garantieFin, client: schema.customers.name, annule: s.cancelsSaleId })
    .from(l).innerJoin(s, eq(s.id, l.saleId)).leftJoin(schema.customers, eq(schema.customers.id, s.customerId))
    .where(and(eq(s.tenantId, tenant.id), isNotNull(l.garantieFin))).orderBy(asc(l.garantieFin)).limit(3000);
  const q = (sp.q ?? "").trim().toLowerCase();
  const etat = (fin: string) => (fin < auj ? "expiree" : jours(auj, fin) <= alerte ? "bientot" : "ok");
  const vue = rows.filter((r) => !r.annule).filter((r) => {
    const e = etat(r.fin!);
    return (statut === "tous" || (statut === "encours" ? e !== "expiree" : e === statut))
      && (!sp.client || contient(r.client ?? "", sp.client)) && (!sp.du || r.debut! >= sp.du) && (!sp.au || r.debut! <= sp.au)
      && (!q || r.label.toLowerCase().includes(q) || (r.note ?? "").toLowerCase().includes(q) || refTicket({ caisse: r.caisse, caisseNumber: r.caisseNumber, number: r.number }).toLowerCase().includes(q));
  });
  const colonnes: ColDef[] = [
    { cle: "ticket", label: "Ticket", groupe: "Vente" }, { cle: "achat", label: "Date d'achat", groupe: "Vente" }, { cle: "client", label: "Client", groupe: "Vente" },
    { cle: "article", label: "Article", groupe: "Article" }, { cle: "serie", label: "N° de série", groupe: "Article" }, { cle: "qte", label: "Qté", groupe: "Article", num: true },
    { cle: "duree", label: "Durée (mois)", groupe: "Garantie", num: true }, { cle: "debut", label: "Début", groupe: "Garantie" }, { cle: "fin", label: "Fin", groupe: "Garantie", accent: true },
    { cle: "reste", label: "Jours restants", groupe: "Garantie", num: true }, { cle: "statut", label: "Statut", groupe: "Garantie" },
  ];
  const initial = await colonnesInitiales("tbl-garanties", colonnes, ["ticket", "client", "article", "serie", "debut", "fin", "reste", "statut"]);
  const LIB = { ok: "Sous garantie", bientot: "Expire bientôt", expiree: "Expirée" } as const;
  const TON = { ok: "#047857", bientot: "#9a3412", expiree: "#991b1b" } as const;
  const lignes: LigneT[] = vue.map((r) => {
    const e = etat(r.fin!);
    const serie = /N° de série ([^\s—]+)/.exec(r.note ?? "")?.[1] ?? "";
    return {
      id: r.id,
      cells: { ticket: "", achat: jj(r.debut), client: r.client ?? "—", article: r.label, serie, qte: r.qty.toLocaleString("fr-FR"), duree: String(r.mois ?? ""), debut: jj(r.debut), fin: jj(r.fin), reste: e === "expiree" ? "" : String(jours(auj, r.fin!)), statut: LIB[e] },
      tons: { statut: TON[e] },
      liens: { ticket: { href: `/app/ventes/${r.saleId}`, label: refTicket({ caisse: r.caisse, caisseNumber: r.caisseNumber, number: r.number }) } },
    };
  });
  return (
    <>
      <h1>GARANTIES</h1>
      <form data-filtres key={`${statut}|${sp.client}|${sp.du}|${sp.au}`} className="card row ach-filtres filtres-1l" style={{ alignItems: "center", marginBottom: ".5rem" }}>
        <div className="field"><label htmlFor="g-st">Statut</label><select id="g-st" name="statut" defaultValue={statut}><option value="encours">En cours (sous garantie ou expire bientôt)</option><option value="ok">Sous garantie</option><option value="bientot">Expire bientôt ({alerte} j)</option><option value="expiree">Expirées</option><option value="tous">Toutes</option></select></div>
        <div className="field"><label htmlFor="g-cl">Client</label><RechercheAssistee type="client" id="g-cl" name="client" defaultValue={sp.client ?? ""} placeholder="Tous" ariaLabel="Client" /></div>
        <div className="field"><label htmlFor="g-du">Achat du</label><input id="g-du" type="date" name="du" defaultValue={sp.du ?? ""} /></div>
        <div className="field"><label htmlFor="g-au">Au</label><input id="g-au" type="date" name="au" defaultValue={sp.au ?? ""} /></div>
        <div className="field"><label htmlFor="g-q">N° de série, ticket ou article</label><input id="g-q" name="q" defaultValue={sp.q ?? ""} style={{ width: "11rem" }} /></div>
        <Link className="btn" href="/app/ventes/garanties?statut=tous">Tout afficher</Link>
      </form>
      <ZoneAjustee>
        <TableauColonnes tableId="tbl-garanties" colonnes={colonnes} lignes={lignes} initial={initial} pied={{ ticket: `${vue.length} ligne${vue.length > 1 ? "s" : ""}` }} vide="Aucun article sous garantie pour ces critères." />
      </ZoneAjustee>
    </>
  );
}
