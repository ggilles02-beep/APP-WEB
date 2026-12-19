import Link from "next/link";
import { requireAction } from "@/lib/auth";
import { estFrontOffice } from "@/lib/poste";
import { productsForLines } from "@/lib/achats";
import { dimOptions } from "@/lib/dimfiltre";
import { LinesEditor } from "@/components/LinesEditor";
import { lirePreference } from "@/app/app/preferences-actions";
import { etablissementsFor } from "@/lib/societe";
import { etabTravail, fournisseursDemande } from "@/lib/transferts-demande";
import { creerDemandeTransfert } from "../actions";

/** Demande de transfert : un magasin réclame des articles à un autre établissement ou au dépôt central. */
export default async function DemandeTransfert({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireAction("demandeTransfert");
  const sp = await searchParams;
  const mien = etabTravail(tenant.settings, (await lirePreference("etablissement")) as string | null);
  const { etablissements } = etablissementsFor(tenant.settings);
  const fournis = fournisseursDemande(tenant.settings, mien, d.gerant);
  // Front office, ou profil sans le droit « voir les prix d'achat » : aucun prix d'achat n'est envoyé à l'écran (ni coût, ni tarif fournisseur).
  const fo = await estFrontOffice(tenant.settings);
  const sansPrix = fo || (!d.gerant && !d.action("voirPrixAchat"));
  const retour = fo ? "/app/stock/magasin/demandes" : "/app/stock/transferts";
  const products = (await productsForLines(tenant.id)).map((p) => (sansPrix ? { ...p, costCents: null, four: undefined } : p));
  const initial = sp.article && products.some((p) => p.id === sp.article) ? [{ productId: sp.article, qty: Number(sp.qte) || 1, costCents: null }] : [];
  const nomMien = etablissements.find((e) => e.code === mien)?.name ?? mien;
  return (
    <>
      <h1>Créer une demande de transfert</h1>
      {sp.err && <p className="error">{sp.err}</p>}
      <form action={creerDemandeTransfert} className="card">
        <div className="entete">
          {d.gerant ? (
            <div className="field"><label htmlFor="etab">Établissement demandeur</label><select id="etab" name="etab" defaultValue={mien} style={{ minWidth: "max-content" }}>{etablissements.filter((e) => !e.closed).map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}</select></div>
          ) : (
            <div className="field"><label>Établissement demandeur</label><input value={`${mien} · ${nomMien}`} readOnly aria-label="Établissement demandeur" /></div>
          )}
          <div className="field"><label htmlFor="de">Demander à (dépôt)</label>
            <select id="de" name="de" required defaultValue={sp.de ?? ""}><option value="">— Choisir —</option>
              {fournis.map((x) => <option key={x.code} value={x.code}>{x.etablissement} · {x.etabName} · {x.code} {x.name}{x.central ? " · central" : ""}</option>)}
            </select></div>
          <div className="field"><label htmlFor="souhait">Date souhaitée</label><input id="souhait" name="souhait" type="date" /></div>
          <div className="field large"><label htmlFor="note">Remarque</label><input id="note" name="note" placeholder="Ex. : réassort urgent de la vitrine" /></div>
        </div>
        <h3 className="titre-lignes">Articles demandés</h3>
        <LinesEditor sansPrix={sansPrix} dimOpts={dimOptions(tenant.settings, tenant.metier)} products={products} initial={initial} qtyLabel="Quantité" pied={{ tva: false, enregistrer: false, fermer: retour }} />
        <div className="row" style={{ gap: ".5rem" }}>
          <button className="btn btn-primary">Envoyer la demande</button>
          <Link className="btn" href={retour}>Annuler</Link>
        </div>
      </form>
    </>
  );
}
