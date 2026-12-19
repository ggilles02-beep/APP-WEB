import { conditionsAchat } from "@/lib/conditions-serveur";
import { TiersPlus } from "@/components/TiersPlus";
import { taxesNature } from "@/lib/taxes-pieces";
import { and, desc, eq, inArray } from "drizzle-orm";
import { RepriseSource } from "@/components/RepriseSource";
import { sourceAchat } from "@/lib/achats-copie";
import { annoncesActives, refAl } from "@/lib/annonces";
import { EnteteInfos } from "@/components/EnteteInfos";
import { CrumbExtra } from "@/components/CrumbExtra";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { knownSuppliers, productsForLines, ref } from "@/lib/achats";
import { dimOptions } from "@/lib/dimfiltre";
import { LinesEditor } from "@/components/LinesEditor";
import { AffectationLignes } from "@/components/AffectationLignes";
import { receptionner } from "../../achats-actions";

export default async function FicheReception({ searchParams }: { searchParams: Promise<{ commande?: string; annonce?: string; source?: string; copie?: string; err?: string }> }) {
  const { tenant, user } = await requireManager();
  const sp0 = await searchParams;
  // « Reprendre les lignes » (GYL 11 déc.) : source = C:<commande> ou A:<annonce>.
  const sp = { ...sp0, ...(sp0.source?.startsWith("C:") ? { commande: sp0.source.slice(2) } : sp0.source?.startsWith("A:") ? { annonce: sp0.source.slice(2) } : {}) };
  // Génération depuis une annonce de livraison : quantités annoncées restant à recevoir, modifiables (contrôle des écarts).
  const an = sp.annonce ? await db.query.annonces.findFirst({ where: and(eq(schema.annonces.id, sp.annonce), eq(schema.annonces.tenantId, tenant.id)) }) : undefined;
  const o = !an && sp.commande ? await db.query.purchaseOrders.findFirst({ where: and(eq(schema.purchaseOrders.id, sp.commande), eq(schema.purchaseOrders.tenantId, tenant.id)) }) : undefined;
  const [products, suppliers] = await Promise.all([productsForLines(tenant.id), knownSuppliers(tenant.id)]);
  // Copie d'une autre pièce (Achat › Duplication « en réception ») : lignes reprises, réception libre enregistrée à la validation.
  const [ct, ci] = (sp.copie ?? "").split(":");
  const copie = !an && !o && ct && ci ? await sourceAchat(tenant.id, ct, ci) : null;
  // Génération depuis une commande ou une annonce : rien n'est affecté d'office, l'utilisateur affecte tout ou ligne par ligne.
  const sku = new Map(products.map((p) => [p.id, p.sku ?? null]));
  const source = an ? an.lines.map((l) => ({ ...l, deja: l.recu })) : o ? o.lines.map((l) => ({ ...l, deja: l.received })) : [];
  const lignesAff = source.map((l, i) => ({ cle: String(i), code: sku.get(l.productId) ?? null, designation: l.name, source: l.qty, deja: l.deja ?? 0, prixCents: l.unitCostCents }));
  return (
    <>
      <h1>{an ? `Réception de l'annonce AL${String(an.number).padStart(5, "0")}` : o ? `Réception de la commande ${ref("C", o.number)}` : copie ? `Réception (copie de ${copie.label})` : "Réception sans commande"}</h1>
      {(an || o) && <CrumbExtra texte={an ? `Réception de l'annonce AL${String(an.number).padStart(5, "0")}` : `Réception de la commande ${ref("C", o!.number)}`} />}
      {sp.err === "fournisseur" && <p className="error">Indique le fournisseur.</p>}
      {sp.err === "vide" && <p className="error">Aucune quantité reçue : indique au moins une ligne.</p>}
      {(
        <RepriseSource
          label="Depuis une annonce ou une commande" nom="source" caches={{ type: "reception" }} valeur={an ? `A:${an.id}` : o ? `C:${o.id}` : ""}
          groupes={[
            { titre: "Annonces de livraison", options: annoncesActives(tenant.settings.company) ? (await db.query.annonces.findMany({ where: and(eq(schema.annonces.tenantId, tenant.id), inArray(schema.annonces.status, ["annoncee", "partielle"])), orderBy: desc(schema.annonces.number), limit: 200 })).map((a) => ({ value: `A:${a.id}`, label: `${refAl(a.number)} · ${a.supplier}` })) : [] },
            { titre: "Commandes", options: (await db.query.purchaseOrders.findMany({ where: and(eq(schema.purchaseOrders.tenantId, tenant.id), inArray(schema.purchaseOrders.status, ["envoyee", "partielle", "brouillon"])), orderBy: desc(schema.purchaseOrders.number), limit: 200 })).map((c) => ({ value: `C:${c.id}`, label: `${ref("C", c.number)} · ${c.supplier}` })) },
          ]}
        />
      )}
      <form action={receptionner} className="card" title="La validation entre les quantités en stock ; en cas d'erreur, fais un mouvement exceptionnel.">
        <input type="hidden" name="orderId" value={o?.id ?? ""} />
        <input type="hidden" name="annonceId" value={an?.id ?? ""} />
        <div className="entete">
          <div className="field">
            <label htmlFor="supplier">Fournisseur</label>
            {an ? <input id="supplier" value={an.supplier} disabled /> : o ? <input id="supplier" value={o.supplier} disabled /> : <><input id="supplier" name="supplier" list="suppliers" required defaultValue={copie?.supplier} /><datalist id="suppliers">{suppliers.map((s) => <option key={s} value={s} />)}</datalist><TiersPlus kind="fournisseur" cible="supplier" /></>}
          </div>
          <div className="field"><label htmlFor="deliveryNote">N° du bon de livraison</label><input id="deliveryNote" name="deliveryNote" defaultValue={an?.reference ?? ""} /></div>
          <EnteteInfos tenant={tenant} infos={o?.infos ?? an?.infos} utilisateur={user.name} />
          <label className="chk entete-chk" title="Le prix saisi devient le prix d'achat de la fiche article (valorisation du stock)."><input type="checkbox" name="majPrixAchat" defaultChecked /><span>Mettre à jour le prix d&apos;achat des articles</span></label>
        </div>
        {an || o ? (
          <>
            <input type="hidden" name="mode" value="affectation" />
            <h3 className="titre-lignes">Affecte les quantités reçues (toutes ou ligne par ligne) : la réception n&apos;est générée qu&apos;à la validation</h3>
            <AffectationLignes lignes={lignesAff} nomQte="aff" libelleSource={an ? "Annoncé" : "Commandé"} libelleDeja="Déjà reçu" libelleValider="Valider et générer la réception" prixModifiable depasser />
          </>
        ) : (
          <>
            <h3 className="titre-lignes">Articles reçus</h3>
            <LinesEditor conditions={await conditionsAchat(tenant.id, tenant.settings)} dimOpts={dimOptions(tenant.settings, tenant.metier)} products={products} initial={(copie?.lines ?? []).map((l) => ({ productId: l.productId, qty: l.qty, costCents: l.unitCostCents, ecoCents: l.ecoCents }))} qtyLabel="Reçu" pied={{ zones: taxesNature(tenant.settings.company, "reception"), remise: true, port: true, acompte: true, tva: true, valider: true, tauxTva: tenant.settings.vatRates, enregistrer: "Enregistrer", fermer: "/app/stock/receptions" }} />
          </>
        )}
      </form>
    </>
  );
}
