import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, eq, ilike } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { loadTicket } from "@/lib/ticket";
import { reglage } from "@/lib/reglages-caisse";
import { emetteurDe } from "@/lib/documents";
import { DocImpression } from "@/components/DocImpression";
import { RechercheAssistee } from "@/components/RechercheAssistee";
import { refTicket } from "@/lib/numerotation-caisse";
import { clientComplet, coordonnees, donneesFactureTicket, journaliserImpression, motifRefus } from "@/lib/facture-ticket";
import { preparerClientFacture } from "../../actions-facture";

/** Ticket imprimé en facture A4 : même ticket, même numéro, modèle « Facture » (fiche caisse > Ticket de caisse > Facture). */
export default async function FactureDuTicket({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ client?: string; q?: string; err?: string; modele?: string; apercu?: string }> }) {
  const { user, tenant, d } = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const t = await loadTicket(tenant, id);
  if (!t) notFound();
  const retour = `/app/ticket/${id}`;
  if (!d.action("factureTicket")) return <main className="pa-page"><p className="error">Tu n&apos;as pas le droit d&apos;imprimer un ticket en facture (Administration &gt; Droits et autorisations).</p><Link className="btn" href={retour}>Retour au ticket</Link></main>;
  const refus = await motifRefus(tenant.id, t.sale);
  if (refus) return <main className="pa-page"><p className="error">{refus}</p><Link className="btn" href={retour}>Retour au ticket</Link></main>;

  // Client : celui du lien, celui cherché par son nom, sinon celui du ticket.
  const parId = sp.client && /^[0-9a-f-]{36}$/i.test(sp.client) ? sp.client : null;
  const parNom = !parId && sp.q?.trim() ? await db.query.customers.findFirst({ where: and(eq(schema.customers.tenantId, tenant.id), eq(schema.customers.type, "client"), ilike(schema.customers.name, sp.q.trim())) }) : null;
  const cid = parId ?? parNom?.id ?? t.sale.customerId;
  const client = cid ? await db.query.customers.findFirst({ where: and(eq(schema.customers.id, cid), eq(schema.customers.tenantId, tenant.id)) }) : null;

  if (!client || !clientComplet(client)) {
    const k = client ? coordonnees(client) : { nom: sp.q ?? "", adresse1: "", adresse2: "", zip: "", city: "", country: "", tva: "", siret: "" };
    return (
      <main className="page" style={{ maxWidth: 760, margin: "0 auto", padding: "1rem" }}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <h1 style={{ margin: 0 }}>Facture du ticket n° {refTicket(t.sale)}</h1>
          <Link className="btn" href={retour}>Retour au ticket</Link>
        </div>
        {sp.err && <p className="error">{sp.err}</p>}
        <form className="card row filtres" method="get" style={{ alignItems: "flex-end" }}>
          {sp.apercu && <input type="hidden" name="apercu" value="1" />}
          <div className="field"><label htmlFor="fq">Client existant</label><RechercheAssistee type="client" name="q" id="fq" largeur="16rem" defaultValue={sp.q ?? ""} /></div>
        </form>
        <form className="card" action={preparerClientFacture} style={{ marginTop: ".5rem" }}>
          <input type="hidden" name="sale" value={id} /><input type="hidden" name="apercu" value={sp.apercu ?? ""} /><input type="hidden" name="client" value={client?.id ?? ""} />
          <div className="form-grid">
            <div className="field"><label htmlFor="f-nom">Raison sociale ou nom</label><input id="f-nom" name="nom" defaultValue={k.nom} required /></div>
            <div className="field"><label htmlFor="f-a1">Adresse</label><input id="f-a1" name="adresse1" defaultValue={k.adresse1} required /></div>
            <div className="field"><label htmlFor="f-a2">Complément</label><input id="f-a2" name="adresse2" defaultValue={k.adresse2} /></div>
            <div className="field"><label htmlFor="f-zip">Code postal</label><input id="f-zip" name="zip" defaultValue={k.zip} required /></div>
            <div className="field"><label htmlFor="f-city">Ville</label><input id="f-city" name="city" defaultValue={k.city} required /></div>
            <div className="field"><label htmlFor="f-pays">Pays</label><input id="f-pays" name="country" defaultValue={k.country} /></div>
            <div className="field"><label htmlFor="f-tva">N° de TVA (entreprise)</label><input id="f-tva" name="tva" defaultValue={k.tva} /></div>
            <div className="field"><label htmlFor="f-siret">SIRET (entreprise)</label><input id="f-siret" name="siret" defaultValue={k.siret} /></div>
          </div>
          <button className="btn btn-primary" style={{ marginTop: ".5rem" }}>Voir la facture A4</button>
        </form>
      </main>
    );
  }

  const rang = await journaliserImpression(tenant, user, t.sale, client.name);
  const data = donneesFactureTicket(tenant, t, client, rang, t.conditionsA4);
  const modele = sp.modele ?? (reglage<string>(t.caisse?.prefs, "factModele") || undefined);
  const { logoUrl } = emetteurDe(tenant as never);
  return <>{sp.apercu && <style>{`.dr-barre{display:none!important}.dr-imprimer{padding-top:0!important}`}</style>}<DocImpression company={tenant.settings.company} nature="facture" data={data} logoUrl={logoUrl} modeleId={modele} gerant={d.gerant} retour={retour} exemplaires={Number(reglage<number>(t.caisse?.prefs, "factExemplaires")) || 1} format={reglage<string>(t.caisse?.prefs, "factFormat")} /></>;
}
