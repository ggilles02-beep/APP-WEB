import { TiersPlus } from "@/components/TiersPlus";
import { taxesNature } from "@/lib/taxes-pieces";
import Link from "next/link";
import { conditionsAchat } from "@/lib/conditions-serveur";
import { EnteteInfos } from "@/components/EnteteInfos";
import { CrumbExtra } from "@/components/CrumbExtra";
import { and, eq, desc, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { knownSuppliers, productsForLines, ref } from "@/lib/achats";
import { dimOptions } from "@/lib/dimfiltre";
import { euros } from "@/lib/money";
import { LinesEditor } from "@/components/LinesEditor";
import { STATUTS_AL, annoncesActives, refAl } from "@/lib/annonces";
import { annulerAnnonce, creerAnnonce } from "../../../stock/achats-actions";

/** Fiche annonce de livraison : saisie (libre ou depuis une commande), consultation, génération de la réception. */
export default async function FicheAnnonce({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, ecrire, user } = await requireRight("gestion");
  const sp = await searchParams;
  const a = sp.id ? await db.query.annonces.findFirst({ where: and(eq(schema.annonces.id, sp.id), eq(schema.annonces.tenantId, tenant.id)) }) : undefined;
  // Modification (GYL 11 déc.) : une annonce rien encore reçu se corrige comme à la saisie.
  if (a && sp.modifier && ecrire && a.status === "annoncee" && a.lines.every((l) => !l.recu)) {
    const [products, suppliers] = await Promise.all([productsForLines(tenant.id), knownSuppliers(tenant.id)]);
    return (
      <>
        <h1>Modifier l&apos;annonce {refAl(a.number)}</h1>
        <CrumbExtra texte={`Modifier l'annonce ${refAl(a.number)}`} />
        {sp.err === "fournisseur" && <p className="error">Indique le fournisseur.</p>}
        {sp.err === "vide" && <p className="error">Indique au moins un article et une quantité.</p>}
        <form action={creerAnnonce} className="card">
          <input type="hidden" name="id" value={a.id} />
          <input type="hidden" name="orderId" value={a.orderId ?? ""} />
          <div className="entete">
            <div className="field"><label htmlFor="supplier">Fournisseur</label>{a.orderId ? <input id="supplier" value={a.supplier} disabled /> : <><input id="supplier" name="supplier" list="suppliers" required defaultValue={a.supplier} /><datalist id="suppliers">{suppliers.map((s) => <option key={s} value={s} />)}</datalist><TiersPlus kind="fournisseur" cible="supplier" /></>}</div>
            <div className="field"><label htmlFor="reference">N° d&apos;expédition du fournisseur</label><input id="reference" name="reference" defaultValue={a.reference ?? ""} /></div>
            <div className="field"><label htmlFor="expectedDate">Livraison prévue le</label><input id="expectedDate" name="expectedDate" type="date" defaultValue={a.expectedDate ?? ""} /></div>
            <EnteteInfos tenant={tenant} numero={refAl(a.number)} infos={a.infos} utilisateur={user.name} />
            <div className="field large"><label htmlFor="note">Remarque</label><input id="note" name="note" defaultValue={a.note ?? ""} /></div>
          </div>
          <h3 className="titre-lignes">Articles annoncés</h3>
          <LinesEditor conditions={await conditionsAchat(tenant.id, tenant.settings)} dimOpts={dimOptions(tenant.settings, tenant.metier)} products={products}
            initial={a.lines.map((l) => ({ productId: l.productId, qty: l.qty, costCents: l.unitCostCents, ecoCents: l.ecoCents }))} qtyLabel="Annoncé"
            pied={{ zones: taxesNature(tenant.settings.company, "annonce"), remise: true, port: true, acompte: true, tva: true, valider: true, initial: a.pied, tauxTva: tenant.settings.vatRates, enregistrer: "Enregistrer", fermer: "/app/achats/modification" }} />
        </form>
      </>
    );
  }
  if (a) {
    const st = STATUTS_AL[a.status] ?? STATUTS_AL.annoncee;
    const cmd = a.orderId ? await db.query.purchaseOrders.findFirst({ where: eq(schema.purchaseOrders.id, a.orderId), columns: { id: true, number: true } }) : undefined;
    const recs = await db.query.receptions.findMany({ where: and(eq(schema.receptions.tenantId, tenant.id), eq(schema.receptions.annonceId, a.id)), columns: { id: true, number: true, createdAt: true } });
    return (
      <>
        <div className="row">
          <h1>Annonce de livraison {refAl(a.number)}</h1>
          <CrumbExtra texte={`Annonce ${refAl(a.number)}`} />
          <span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>
          <span className="spacer" />
          <a className="btn" href={`/app/achats/imprimer?doc=annonce&id=${a.id}`} target="_blank">Imprimer</a>
          <Link className="btn" href="/app/achats/annonces">Liste des annonces</Link>
        </div>
        {sp.ok && <p className="ok">✅ {sp.ok}</p>}
        <div className="card" style={{ marginBottom: ".6rem" }}>
          <div className="entete-info">
            <div><div className="muted">Fournisseur</div><b>{a.supplier}</b></div>
            <div><div className="muted">N° d&apos;expédition</div>{a.reference ?? "—"}</div>
            <div><div className="muted">Commande</div>{cmd ? <Link href={`/app/stock/commandes/fiche?id=${cmd.id}`}>{ref("C", cmd.number)}</Link> : "—"}</div>
            <div><div className="muted">Livraison prévue</div>{a.expectedDate ? a.expectedDate.split("-").reverse().join("/") : "—"}</div>
            <div><div className="muted">Réceptions</div>{recs.length ? recs.map((r) => ref("R", r.number)).join(", ") : "—"}</div>
            {a.note && <div><div className="muted">Remarque</div>{a.note}</div>}
          </div>
        </div>
        <table className="list">
          <thead><tr><th>Article</th><th className="num">Annoncé</th><th className="num">Reçu</th><th className="num">Reste</th><th className="num">Prix d&apos;achat HT</th></tr></thead>
          <tbody>
            {a.lines.map((l, i) => (
              <tr key={i}><td>{l.name}</td><td className="num">{l.qty.toLocaleString("fr-FR")}</td><td className="num">{l.recu.toLocaleString("fr-FR")}</td><td className="num">{Math.max(0, Math.round((l.qty - l.recu) * 1000) / 1000).toLocaleString("fr-FR")}</td><td className="num">{l.unitCostCents == null ? "—" : euros(l.unitCostCents)}</td></tr>
            ))}
          </tbody>
        </table>
        {ecrire && (
          <div className="row" style={{ gap: ".5rem", marginTop: "1rem" }}>
            {(a.status === "annoncee" || a.status === "partielle") && <Link className="btn btn-primary" href={`/app/stock/receptions/fiche?annonce=${a.id}`}>Générer la réception</Link>}
            {a.status === "annoncee" && <form action={annulerAnnonce}><input type="hidden" name="id" value={a.id} /><button className="btn btn-danger">Annuler l&apos;annonce</button></form>}
          </div>
        )}
      </>
    );
  }
  if (!annoncesActives(tenant.settings.company)) return <p className="error">La nature « Annonce de livraison » est désactivée (Natures de pièces).</p>;
  const [products, suppliers] = await Promise.all([productsForLines(tenant.id), knownSuppliers(tenant.id)]);
  const cmds = await db.query.purchaseOrders.findMany({ where: and(eq(schema.purchaseOrders.tenantId, tenant.id), inArray(schema.purchaseOrders.status, ["envoyee", "partielle", "brouillon"])), orderBy: desc(schema.purchaseOrders.number), limit: 200 });
  const o = sp.commande ? cmds.find((c) => c.id === sp.commande) : undefined;
  const reste = (o?.lines ?? []).map((l) => ({ productId: l.productId, qty: Math.max(0, Math.round((l.qty - l.received) * 1000) / 1000), costCents: l.unitCostCents, info: `${l.qty}`, ecoCents: l.ecoCents })).filter((l) => l.qty > 0);
  return (
    <>
      <h1>Nouvelle annonce de livraison</h1>
      {sp.err === "fournisseur" && <p className="error">Indique le fournisseur.</p>}
      {sp.err === "vide" && <p className="error">Indique au moins un article et une quantité.</p>}
      {ecrire ? (
        <>
          <form className="row reprise-source" style={{ gap: ".5rem", marginBottom: ".8rem" }}>
            <input type="hidden" name="type" value="annonce" />
            <label htmlFor="commande">Depuis une commande</label>
            <select id="commande" name="commande" defaultValue={o?.id ?? ""}><option value="">— Aucune —</option>{cmds.map((c) => <option key={c.id} value={c.id}>{ref("C", c.number)} · {c.supplier}</option>)}</select>
            <button className="btn">Reprendre les lignes</button>
          </form>
          <form action={creerAnnonce} className="card">
            <input type="hidden" name="orderId" value={o?.id ?? ""} />
            <div className="entete">
              <div className="field"><label htmlFor="supplier">Fournisseur</label>{o ? <input id="supplier" value={o.supplier} disabled /> : <><input id="supplier" name="supplier" list="suppliers" required /><datalist id="suppliers">{suppliers.map((s) => <option key={s} value={s} />)}</datalist><TiersPlus kind="fournisseur" cible="supplier" /></>}</div>
              <div className="field"><label htmlFor="reference">N° d&apos;expédition du fournisseur</label><input id="reference" name="reference" /></div>
              <div className="field"><label htmlFor="expectedDate">Livraison prévue le</label><input id="expectedDate" name="expectedDate" type="date" /></div>
              <EnteteInfos tenant={tenant} infos={o?.infos} utilisateur={user.name} />
              <div className="field large"><label htmlFor="note">Remarque</label><input id="note" name="note" /></div>
            </div>
            <h3 className="titre-lignes">Articles annoncés</h3>
            <LinesEditor conditions={await conditionsAchat(tenant.id, tenant.settings)} dimOpts={dimOptions(tenant.settings, tenant.metier)} products={products} initial={reste} qtyLabel="Annoncé" infoLabel={o ? "Commandé" : undefined} pied={{ zones: taxesNature(tenant.settings.company, "annonce"), remise: true, port: true, acompte: true, tva: true, valider: true, tauxTva: tenant.settings.vatRates, enregistrer: "Enregistrer", fermer: "/app/achats/annonces" }} />
          </form>
        </>
      ) : <p className="muted">Lecture seule.</p>}
    </>
  );
}
