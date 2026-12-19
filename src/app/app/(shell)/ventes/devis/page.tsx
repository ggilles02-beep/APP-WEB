import { FUSEAU } from "@/lib/fuseau";
import { dateFr } from "@/lib/dates";
import Link from "next/link";
import { desc, and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { refDevis, refDoc } from "@/lib/negoce";
import { contient } from "@/lib/recherche-texte";
import { RechercheAssistee } from "@/components/RechercheAssistee";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { colonnesInitiales } from "@/lib/stock-colonnes";
const jj = (x?: string | null) => dateFr(x);

type SP = { ok?: string; err?: string; origine?: string; du?: string; au?: string; client?: string; vendeur?: string; caisse?: string; statut?: string; q?: string };

/** Statut vu de la caisse : en cours, accepté, transformé en vente (ou en commande), refusé, expiré (date de validité dépassée). */
const STATUTS_VUE: Record<string, { label: string; ton?: string }> = {
  en_cours: { label: "En cours" }, accepte: { label: "Accepté", ton: "#047857" }, vendu: { label: "Transformé en vente", ton: "#b4600f" },
  transforme: { label: "Transformé en commande", ton: "#b4600f" }, facture: { label: "Facturé", ton: "#b4600f" }, a_renvoyer: { label: "À renvoyer", ton: "#9a3412" }, remplace: { label: "Remplacé", ton: "#475467" }, refuse: { label: "Refusé", ton: "#991b1b" }, expire: { label: "Expiré", ton: "#9a3412" },
};
function statutVue(status: string, dueDate: string | null, auj: string) {
  if (status === "vendu" || status === "transforme" || status === "refuse" || status === "facture" || status === "remplace") return status;
  if (status === "a_renvoyer") return "a_renvoyer";
  if (dueDate && dueDate < auj) return "expire";
  return status === "accepte" ? "accepte" : "en_cours";
}

/** Consultation des devis établis en caisse (et des devis du négoce) : même liste au poste de caisse et au back office, lecture seule, réimpression A4, transformation en vente. */
export default async function DevisConsultation({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant, d } = await requireUser();
  if (!d.gerant && !d.action("devisConsulter")) return <p className="error">Tu n&apos;as pas le droit de consulter les devis.</p>;
  const sp = await searchParams;
  const auj = new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU });
  const du = sp.du ?? auj, au = sp.au ?? auj;
  // Devis établis en magasin (caisse) seulement : les devis du négoce se consultent dans Vente négoce > Consultation (pièce Devis).
  const origine = "caisse";
  const origDe = (x: { infos?: { origine?: string } | null }) => (x.infos?.origine === "caisse" ? "caisse" : "negoce");
  const all = await db.query.salesDocs.findMany({ where: and(eq(schema.salesDocs.tenantId, tenant.id), eq(schema.salesDocs.type, "devis")), orderBy: [desc(schema.salesDocs.date), desc(schema.salesDocs.createdAt)], limit: 2000 });
  const vendeurs = [...new Set(all.map((x) => x.createdBy).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  const caisses = [...new Set(all.map((x) => x.infos?.caisse).filter((x): x is string => !!x))].sort();
  const q = (sp.q ?? "").trim().toLowerCase();
  const rows = all.filter((x) => (!origine || origDe(x) === origine) && (!du || x.date >= du) && (!au || x.date <= au) && (!sp.client || contient(x.customerName, sp.client)) && (!sp.vendeur || x.createdBy === sp.vendeur) && (!sp.caisse || x.infos?.caisse === sp.caisse)
    && (!sp.statut || statutVue(x.status, x.dueDate, auj) === sp.statut) && (!q || refDevis(x).toLowerCase().includes(q) || x.lines.some((l) => l.name.toLowerCase().includes(q))));
  const colonnes: ColDef[] = [
    { cle: "numero", label: "N° devis", groupe: "Devis" }, { cle: "date", label: "Date", groupe: "Devis" }, { cle: "validite", label: "Valable jusqu'au", groupe: "Devis" },
    { cle: "client", label: "Client", groupe: "Devis" }, { cle: "vendeur", label: "Vendeur", groupe: "Devis" }, { cle: "caisse", label: "Caisse", groupe: "Devis" },
    { cle: "lignes", label: "Lignes", groupe: "Montants", num: true }, { cle: "ttc", label: "Montant TTC", groupe: "Montants", num: true, accent: true },
    { cle: "statut", label: "Statut", groupe: "Devis" }, { cle: "actions", label: "Actions", groupe: "Devis" }, { cle: "facturer", label: "Facture", groupe: "Devis" }, { cle: "version", label: "Version", groupe: "Devis" },
  ];
  const initial = await colonnesInitiales("tbl-devis-caisse", colonnes, ["numero", "date", "validite", "client", "vendeur", "caisse", "ttc", "statut", "actions", "facturer", "version"]);
  const peutFacturer = d.gerant || d.action("devisFacturer");
  const lignes: LigneT[] = rows.map((x) => {
    const sv = statutVue(x.status, x.dueDate, auj);
    const vendable = sv === "en_cours" || sv === "accepte";
    return {
      id: x.id, href: `/app/caisse/devis/${x.id}?retour=liste`,
      cells: { numero: refDevis(x), date: jj(x.date), validite: jj(x.dueDate), client: x.customerName, vendeur: x.createdBy, caisse: x.infos?.caisse ?? "", lignes: String(x.lines.length), ttc: euros(x.totalTtcCents), statut: STATUTS_VUE[sv].label, actions: "", facturer: "", version: "" },
      brut: { ttc: x.totalTtcCents / 100 },
      tons: { ...(STATUTS_VUE[sv].ton ? { statut: STATUTS_VUE[sv].ton! } : {}) },
      liens: { ...(!x.infos?.remplacePar && sv !== "remplace" && sv !== "refuse" && (sv === "accepte" || sv === "vendu" || sv === "facture" || sv === "transforme" || sv === "a_renvoyer") ? { version: { href: `/app/ventes/devis/version?id=${x.id}`, label: "Nouvelle version", titre: "Copie à la révision suivante ; l'ancien devis est remplacé" } } : {}), ...(vendable && peutFacturer ? { facturer: origDe(x) === "caisse" ? { href: `/app/caisse?devis=${x.id}&facture=1`, label: "Facturer en caisse", titre: "Règlement à la caisse (modes de paiement, journée) : le ticket encaissé est édité en facture A4" } : { href: `/app/ventes/devis/facturer?id=${x.id}`, label: "Générer la facture", titre: "Facture négoce liée au devis (sortie de stock à la facture, à régler)" } } : {}), actions: vendable ? { href: `/app/caisse?devis=${x.id}`, label: "Transformer en vente", titre: "Ouvre la caisse avec le client et les lignes du devis" } : { href: `/app/caisse/devis/${x.id}?retour=liste`, label: "A4" } },
    };
  });
  const total = rows.reduce((s, x) => s + x.totalTtcCents, 0);
  return (
    <>
      <h1>CONSULTATION DES DEVIS</h1>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err && <p className="error">{sp.err === "droit" ? "Tu n'as pas le droit de générer une facture." : sp.err === "nature" ? "La nature « Facture » n'est pas activée dans le négoce." : "Ce devis ne peut plus être facturé (déjà vendu, facturé, refusé ou expiré)."}</p>}
      <form data-filtres key={`${du}|${au}|${sp.client}|${sp.vendeur}|${sp.caisse}|${sp.statut}`} className="card row ach-filtres filtres-1l" style={{ alignItems: "center", marginBottom: ".5rem" }}>
        <div className="field"><label htmlFor="f-du">Du</label><input id="f-du" type="date" name="du" defaultValue={du} /></div>
        <div className="field"><label htmlFor="f-au">Au</label><input id="f-au" type="date" name="au" defaultValue={au} /></div>
        <div className="field"><label htmlFor="f-cl">Client</label><RechercheAssistee type="client" id="f-cl" name="client" defaultValue={sp.client ?? ""} placeholder="Tous" ariaLabel="Client" /></div>
        <div className="field"><label htmlFor="f-vd">Vendeur</label><select id="f-vd" name="vendeur" defaultValue={sp.vendeur ?? ""}><option value="">Tous</option>{vendeurs.map((v) => <option key={v}>{v}</option>)}</select></div>
        <div className="field"><label htmlFor="f-ca">Caisse</label><select id="f-ca" name="caisse" defaultValue={sp.caisse ?? ""}><option value="">Toutes</option>{caisses.map((v) => <option key={v}>{v}</option>)}</select></div>
        <div className="field"><label htmlFor="f-st">Statut</label><select id="f-st" name="statut" defaultValue={sp.statut ?? ""}><option value="">Tous</option>{Object.entries(STATUTS_VUE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
        <div className="field"><label htmlFor="f-q">N° ou article</label><input id="f-q" name="q" defaultValue={sp.q ?? ""} style={{ width: "8rem" }} /></div>
        <Link className="btn" href="/app/ventes/devis?du=&au=">Tout afficher</Link>
      </form>
      <ZoneAjustee>
        <TableauColonnes tableId="tbl-devis-caisse" colonnes={colonnes} lignes={lignes} initial={initial} lienCle="numero" pied={{ numero: `${rows.length} devis`, ttc: euros(total) }} vide="Aucun devis sur cette période." />
      </ZoneAjustee>
    </>
  );
}
