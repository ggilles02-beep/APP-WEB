import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { dateFr } from "@/lib/dates";
import { contient } from "@/lib/recherche-texte";
import { caissesFor } from "@/lib/metiers";
import { etablissementDeCaisse } from "@/lib/depots-caisse";
import { perimetreVentes } from "@/lib/ventes-perimetre";
import { expirerReservations } from "@/lib/reservations";
import { RechercheAssistee } from "@/components/RechercheAssistee";
import { ChoixCaisse } from "@/components/ChoixCaisse";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { colonnesInitiales } from "@/lib/stock-colonnes";
import { STATUTS_RESA, SORT_ARRHES, refResa } from "@/lib/reservations-vue";

type SP = { statut?: string; client?: string; q?: string; du?: string; au?: string; etab?: string; caisse?: string };
/** Réservations clients faites en magasin (arrhes possibles) : consultation en lecture seule au back office. */
export default async function ReservationsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant, d } = await requireUser();
  if (!d.gerant && !d.action("reservationCaisse")) return <p className="error">Tu n&apos;as pas le droit de consulter les réservations.</p>;
  const sp = await searchParams;
  const auj = new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU });
  const du = sp.du ?? auj, au = sp.au ?? auj;
  await expirerReservations(tenant.id);
  const per = await perimetreVentes(tenant.settings, d, sp.etab, sp.caisse);
  const caisses = caissesFor(tenant.settings);
  const etabDe = (code: string | null) => { const c = caisses.find((x) => x.code === code); return c ? etablissementDeCaisse(tenant.settings, c) : per.etablissements[0]?.code ?? ""; };
  const nomEtab = (code: string) => per.etablissements.find((e) => e.code === code)?.name ?? code;
  const all = await db.query.reservationsClients.findMany({ where: eq(schema.reservationsClients.tenantId, tenant.id), orderBy: desc(schema.reservationsClients.number), limit: 2000 });
  const q = (sp.q ?? "").trim().toLowerCase();
  const jourDe = (x: Date) => x.toLocaleDateString("sv-SE", { timeZone: FUSEAU });
  const rows = all.filter((r) => per.garde(etabDe(r.caisseCode)) && (!per.caisse || r.caisseCode === per.caisse)
    && (!du || jourDe(r.createdAt) >= du) && (!au || jourDe(r.createdAt) <= au) && (!sp.statut || r.status === sp.statut) && (!sp.client || contient(r.customerName, sp.client))
    && (!q || refResa(r.number).toLowerCase().includes(q) || r.lines.some((l) => l.name.toLowerCase().includes(q) || (l.sku ?? "").toLowerCase().includes(q))));
  const colonnes: ColDef[] = [
    { cle: "numero", label: "N° réservation", groupe: "Réservation" }, { cle: "date", label: "Faite le", groupe: "Réservation" }, { cle: "retrait", label: "Retrait avant le", groupe: "Réservation" },
    { cle: "client", label: "Client", groupe: "Réservation" }, { cle: "etab", label: "Établissement", groupe: "Réservation" }, { cle: "caisse", label: "Caisse", groupe: "Réservation" }, { cle: "vendeur", label: "Vendeur", groupe: "Réservation" },
    { cle: "articles", label: "Articles", groupe: "Montants" }, { cle: "total", label: "Total TTC", groupe: "Montants", num: true, accent: true }, { cle: "arrhes", label: "Arrhes versées", groupe: "Montants", num: true },
    { cle: "sort", label: "Arrhes : sort", groupe: "Montants" }, { cle: "statut", label: "Statut", groupe: "Réservation" },
  ];
  const initial = await colonnesInitiales("tbl-reservations", colonnes, ["numero", "date", "retrait", "client", "etab", "caisse", "articles", "total", "arrhes", "sort", "statut"]);
  const lignes: LigneT[] = rows.map((r) => ({
    id: r.id, href: `/app/ventes/reservations/${r.id}`,
    cells: {
      numero: refResa(r.number), date: dateFr(jourDe(r.createdAt)), retrait: dateFr(r.retraitLe), client: r.customerName, etab: nomEtab(etabDe(r.caisseCode)), caisse: caisses.find((c) => c.code === r.caisseCode)?.label ?? r.caisseCode ?? "", vendeur: r.createdBy,
      articles: r.lines.map((l) => `${l.quantity} × ${l.name}`).join(", "), total: euros(r.totalCents), arrhes: r.arrhesCents ? euros(r.arrhesCents) : "", sort: r.arrhesCents ? (r.arrhesSort ? SORT_ARRHES[r.arrhesSort] ?? r.arrhesSort : r.status === "annulee" ? "" : "En attente") : "", statut: STATUTS_RESA[r.status]?.label ?? r.status,
    },
    tons: { statut: STATUTS_RESA[r.status]?.ton ?? "#6b7280" }, liens: {},
  }));
  const total = rows.reduce((a, r) => a + r.totalCents, 0), arrhes = rows.reduce((a, r) => a + r.arrhesCents, 0);
  return (
    <>
      <h1>RÉSERVATIONS</h1>
      <form data-filtres key={`${du}|${au}|${sp.client}|${sp.statut}|${sp.etab}|${sp.caisse}`} className="card row ach-filtres filtres-1l" style={{ alignItems: "center", marginBottom: ".5rem" }}>
        {per.autres && <ChoixEtablissements options={per.visibles} value={per.choix} />}
        <ChoixCaisse caisses={per.caisses} value={per.caisse} />
        <div className="field"><label htmlFor="r-du">Du</label><input id="r-du" type="date" name="du" defaultValue={du} /></div>
        <div className="field"><label htmlFor="r-au">Au</label><input id="r-au" type="date" name="au" defaultValue={au} /></div>
        <div className="field"><label htmlFor="r-cl">Client</label><RechercheAssistee type="client" id="r-cl" name="client" defaultValue={sp.client ?? ""} placeholder="Tous" ariaLabel="Client" /></div>
        <div className="field"><label htmlFor="r-st">Statut</label><select id="r-st" name="statut" defaultValue={sp.statut ?? ""}><option value="">Tous</option>{Object.entries(STATUTS_RESA).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
        <div className="field"><label htmlFor="r-q">N° ou article</label><input id="r-q" name="q" defaultValue={sp.q ?? ""} style={{ width: "8rem" }} /></div>
        <Link className="btn" href="/app/ventes/reservations?du=&au=">Tout afficher</Link>
      </form>
      <ZoneAjustee>
        <TableauColonnes tableId="tbl-reservations" colonnes={colonnes} lignes={lignes} initial={initial} lienCle="numero" pied={{ numero: `${rows.length} réservation${rows.length > 1 ? "s" : ""}`, total: euros(total), arrhes: euros(arrhes) }} vide="Aucune réservation sur cette période." />
      </ZoneAjustee>
    </>
  );
}
