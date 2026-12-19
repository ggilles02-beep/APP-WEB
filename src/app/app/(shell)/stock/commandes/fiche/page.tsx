import { FUSEAU } from "@/lib/fuseau";
import { TiersPlus } from "@/components/TiersPlus";
import { taxesNature } from "@/lib/taxes-pieces";
import Link from "next/link";
import { conditionsAchat } from "@/lib/conditions-serveur";
import { EnteteInfos } from "@/components/EnteteInfos";
import { CrumbExtra } from "@/components/CrumbExtra";
import { and, desc, eq, inArray } from "drizzle-orm";
import { RepriseSource } from "@/components/RepriseSource";
import { sourceAchat } from "@/lib/achats-copie";
import { annoncesActives, refAl } from "@/lib/annonces";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { ORDER_STATUS, knownSuppliers, productsForLines, ref } from "@/lib/achats";
import { dimOptions } from "@/lib/dimfiltre";
import { LinesEditor } from "@/components/LinesEditor";
import { saveCommande, statutCommande } from "../../achats-actions";

export default async function FicheCommande({ searchParams }: { searchParams: Promise<{ id?: string; ok?: string; err?: string; annonce?: string }> }) {
  const { tenant, user } = await requireManager();
  const sp = await searchParams;
  const o = sp.id ? await db.query.purchaseOrders.findFirst({ where: and(eq(schema.purchaseOrders.id, sp.id), eq(schema.purchaseOrders.tenantId, tenant.id)) }) : undefined;
  const [products, suppliers] = await Promise.all([productsForLines(tenant.id), knownSuppliers(tenant.id)]);
  const editable = !o || o.status === "brouillon" || o.status === "envoyee";
  const st = o ? ORDER_STATUS[o.status] : null;
  // GYL 11 déc. : l'annonce vient en premier ; la commande peut reprendre les lignes d'une annonce.
  const avecAnnonces = !o && annoncesActives(tenant.settings.company);
  // GYL 11 déc. 21 h 53 : une annonce reprise dans une commande (orderId renseigné) n'est plus proposée.
  const listeAnnonces = avecAnnonces ? (await db.query.annonces.findMany({ where: and(eq(schema.annonces.tenantId, tenant.id), inArray(schema.annonces.status, ["annoncee", "partielle"])), orderBy: desc(schema.annonces.number), limit: 200 })).filter((a) => !a.orderId) : [];
  const depuis = sp.annonce && listeAnnonces.some((a) => a.id === sp.annonce) ? await sourceAchat(tenant.id, "annonce", sp.annonce) : null;
  const canReceive = o && (o.status === "envoyee" || o.status === "partielle" || o.status === "brouillon") && o.lines.length > 0;
  return (
    <>
      <div className="row">
        <h1>{o ? `Commande ${ref("C", o.number)}` : "Nouvelle commande fournisseur"}</h1>
        {o && <CrumbExtra texte={`Commande ${ref("C", o.number)}`} />}
        {st && <span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>}
      </div>
      {sp.ok && <p className="ok">✅ Enregistré</p>}
      {sp.err === "fournisseur" && <p className="error">Indique le fournisseur.</p>}
      {sp.err === "statut" && <p className="error">Cette commande ne peut plus être modifiée.</p>}
      {avecAnnonces && (
        <RepriseSource label="Depuis une annonce de livraison" nom="annonce" caches={{ type: "commande" }} valeur={depuis ? sp.annonce : ""}
          groupes={[{ titre: "Annonces de livraison", options: listeAnnonces.map((a) => ({ value: a.id, label: `${refAl(a.number)} · ${a.supplier}` })) }]} />
      )}
      <form action={saveCommande} className="card" key={depuis ? sp.annonce : "vide"}>
        <input type="hidden" name="id" value={o?.id ?? ""} />
        {depuis && <input type="hidden" name="annonceId" value={sp.annonce} />}
        <div className="entete">
          <div className="field">
            <label htmlFor="supplier">Fournisseur</label>
            <input id="supplier" name="supplier" defaultValue={o?.supplier === "À préciser" ? "" : o?.supplier ?? depuis?.supplier} list="suppliers" required disabled={!editable} />
            {editable && <TiersPlus kind="fournisseur" cible="supplier" />}
            <datalist id="suppliers">{suppliers.map((s) => <option key={s} value={s} />)}</datalist>
          </div>
          <div className="field"><label htmlFor="expectedDate">Livraison prévue le</label><input id="expectedDate" name="expectedDate" type="date" defaultValue={o?.expectedDate ?? ""} disabled={!editable} /></div>
          <EnteteInfos tenant={tenant} numero={o ? ref("C", o.number) : null} infos={o?.infos} utilisateur={user.name} disabled={!editable} />
          <div className="field large"><label htmlFor="note">Remarque</label><input id="note" name="note" defaultValue={o?.note ?? ""} disabled={!editable} /></div>
        </div>
        <h3 className="titre-lignes">Articles commandés</h3>
        <LinesEditor conditions={await conditionsAchat(tenant.id, tenant.settings)}
          dimOpts={dimOptions(tenant.settings, tenant.metier)}
          products={products}
          initial={depuis ? depuis.lines.map((l) => ({ productId: l.productId, qty: l.qty, costCents: l.unitCostCents, ecoCents: l.ecoCents })) : (o?.lines ?? []).map((l) => ({ productId: l.productId, qty: l.qty, costCents: l.unitCostCents, info: l.received ? `${l.received}` : "", ecoCents: l.ecoCents }))}
          readOnly={!editable}
          infoLabel={o && o.lines.some((l) => l.received) ? "Déjà reçu" : undefined}
          pied={{ zones: taxesNature(tenant.settings.company, "achat_commande"), remise: true, port: true, acompte: true, tva: true, valider: true, initial: o?.pied, tauxTva: tenant.settings.vatRates, imprimer: o ? `/app/achats/imprimer?doc=commande&id=${o.id}` : undefined, fermer: "/app/stock/commandes" }}
        />
      </form>
      {o && (
        <div className="soc-actions" style={{ marginTop: "1rem" }}>
          {canReceive && <Link className="btn btn-primary" href={`/app/stock/receptions/fiche?commande=${o.id}`}>Réceptionner</Link>}
          <a className="btn" href={`/app/achats/imprimer?doc=commande&id=${o.id}`} target="_blank" rel="noreferrer">Imprimer le bon de commande</a>
          {(o.status === "envoyee" || o.status === "partielle") && <Link className="btn" href={`/app/achats/annonces/fiche?commande=${o.id}`}>Saisir une annonce de livraison</Link>}
          {o.status === "brouillon" && (
            <form action={statutCommande}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="statut" value="envoyee" /><button className="btn">Marquer comme envoyée</button></form>
          )}
          {(o.status === "brouillon" || o.status === "envoyee") && (
            <form action={statutCommande}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="statut" value="annulee" /><button className="btn btn-danger">Annuler la commande</button></form>
          )}
          <span className="muted" style={{ alignSelf: "center" }}>Créée le {o.createdAt.toLocaleDateString("fr-FR", { timeZone: FUSEAU })} par {o.createdBy}</span>
        </div>
      )}
    </>
  );
}
