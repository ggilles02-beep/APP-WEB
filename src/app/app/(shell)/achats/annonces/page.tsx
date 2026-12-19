import { FUSEAU } from "@/lib/fuseau";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { contient } from "@/lib/recherche-texte";
import { RechercheAssistee } from "@/components/RechercheAssistee";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { colonnesInitiales } from "@/lib/stock-colonnes";
import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { ref } from "@/lib/achats";
import { STATUTS_AL, annoncesActives, refAl } from "@/lib/annonces";

/** Annonces de livraison (avis d'expédition fournisseur) : statut et génération de la réception. */
export default async function Annonces({ searchParams }: { searchParams: Promise<{ statut?: string; q?: string; fournisseur?: string; du?: string; au?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const rows = await db.query.annonces.findMany({ where: and(eq(schema.annonces.tenantId, tenant.id), sp.statut ? eq(schema.annonces.status, sp.statut) : undefined), orderBy: desc(schema.annonces.number), limit: 500 });
  const cmds = await db.query.purchaseOrders.findMany({ where: eq(schema.purchaseOrders.tenantId, tenant.id), columns: { id: true, number: true } });
  const nCmd = new Map(cmds.map((c) => [c.id, c.number]));
  const jour = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: FUSEAU });
  const auj = jour(new Date());
  const du = sp.du ?? auj, au = sp.au ?? auj;
  const q = (sp.q ?? "").trim().toLowerCase();
  const liste = rows.filter((a) => (!sp.fournisseur || contient(a.supplier, sp.fournisseur)) && (!du || jour(a.createdAt) >= du) && (!au || jour(a.createdAt) <= au) && (!q || refAl(a.number).toLowerCase().includes(q) || a.supplier.toLowerCase().includes(q) || (a.reference ?? "").toLowerCase().includes(q)));
  const colonnes: ColDef[] = [
    { cle: "numero", label: "N°", groupe: "Annonce" }, { cle: "date", label: "Date", groupe: "Annonce" }, { cle: "fournisseur", label: "Fournisseur", groupe: "Annonce" }, { cle: "expedition", label: "N° d'expédition", groupe: "Annonce" },
    { cle: "commande", label: "Commande", groupe: "Annonce" }, { cle: "prevue", label: "Livraison prévue", groupe: "Annonce" }, { cle: "annonce", label: "Annoncé", groupe: "Quantités", num: true }, { cle: "recu", label: "Reçu", groupe: "Quantités", num: true },
    { cle: "statut", label: "Statut", groupe: "Annonce" }, { cle: "actions", label: "Actions", groupe: "Annonce" },
  ];
  const initial = await colonnesInitiales("tbl-annonces", colonnes, ["numero", "date", "fournisseur", "expedition", "commande", "annonce", "recu", "statut", "actions"]);
  const lignes: LigneT[] = liste.map((a) => {
    const st = STATUTS_AL[a.status] ?? STATUTS_AL.annoncee;
    const qa = a.lines.reduce((s, l) => s + l.qty, 0), qr = a.lines.reduce((s, l) => s + l.recu, 0);
    return { id: a.id, href: `/app/achats/annonces/fiche?id=${a.id}`,
      cells: { numero: refAl(a.number), date: a.createdAt.toLocaleDateString("fr-FR", { timeZone: FUSEAU }), fournisseur: a.supplier, expedition: a.reference ?? "—", commande: a.orderId && nCmd.has(a.orderId) ? ref("C", nCmd.get(a.orderId)!) : "—",
        prevue: a.expectedDate ? a.expectedDate.split("-").reverse().join("/") : "—", annonce: qa.toLocaleString("fr-FR"), recu: qr.toLocaleString("fr-FR"), statut: st.label, actions: "" },
      brut: { annonce: qa, recu: qr }, tons: { statut: st.color },
      liens: ecrire && (a.status === "annoncee" || a.status === "partielle") ? { actions: { href: `/app/stock/receptions/fiche?annonce=${a.id}`, label: "Réceptionner" } } : undefined };
  });
  const actif = annoncesActives(tenant.settings.company);
  return (
    <>
      <div className="row">
        <h1>Annonces de livraison</h1>
        <span className="spacer" />
        {ecrire && actif && <Link className="btn btn-primary" href="/app/achats/annonces/fiche">+ Nouvelle annonce</Link>}
        {ecrire && actif && <Link className="btn" href="/app/achats/import?cible=annonce">Importer (CSV, Excel)</Link>}
      </div>
      {!actif && <p className="error">La nature « Annonce de livraison » est désactivée (Gestion › Vente négoce › Natures de pièces).</p>}
      <form data-filtres key={`${sp.statut}|${sp.fournisseur}|${du}|${au}`} className="card row ach-filtres filtres-1l" style={{ alignItems: "center", marginBottom: ".5rem" }}>
        <div className="field"><label htmlFor="a-four">Fournisseur</label><RechercheAssistee type="fournisseur" id="a-four" name="fournisseur" defaultValue={sp.fournisseur ?? ""} placeholder="Tous" ariaLabel="Fournisseur" /></div>
        <div className="field"><label htmlFor="a-st">Statut</label><select id="a-st" name="statut" defaultValue={sp.statut ?? ""}><option value="">Tous</option>{Object.entries(STATUTS_AL).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
        <div className="field"><label htmlFor="a-du">Du</label><input id="a-du" type="date" name="du" defaultValue={du} /></div>
        <div className="field"><label htmlFor="a-au">Au</label><input id="a-au" type="date" name="au" defaultValue={au} /></div>
        <div className="field"><label htmlFor="a-q">N° ou expédition</label><input id="a-q" name="q" defaultValue={sp.q ?? ""} style={{ width: "8rem" }} /></div>
        <Link className="btn" href="/app/achats/annonces?du=&au=">Tout afficher</Link>
      </form>
      <ZoneAjustee>
        <TableauColonnes tableId="tbl-annonces" colonnes={colonnes} lignes={lignes} initial={initial} lienCle="numero" pied={{ numero: `${liste.length} annonce${liste.length > 1 ? "s" : ""}` }} vide="Aucune annonce de livraison." />
      </ZoneAjustee>
    </>
  );
}
