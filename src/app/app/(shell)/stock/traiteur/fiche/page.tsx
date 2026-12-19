import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { ajouterLigne, changerStatut, creerPieceVente, modifierEvenement, retirerLigne } from "../actions";
import { refDoc } from "@/lib/negoce";
import { LIB_STATUT } from "@/lib/traiteur";

const eur = (c: number) => (c / 100).toFixed(2).replace(".", ",") + " €";
const q = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");

export default async function FicheEvenement({ searchParams }: { searchParams: Promise<{ id?: string; ok?: string; err?: string; piece?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  if (!tenant.settings.modules.recettes) redirect("/app/stock");
  const { id = "", ok, err, piece } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const e = await db.query.evenementsTraiteur.findFirst({ where: and(eq(schema.evenementsTraiteur.id, id), eq(schema.evenementsTraiteur.tenantId, tenant.id)) });
  if (!e) notFound();
  const [lignes, produits, clients] = await Promise.all([
    db.select().from(schema.evenementLignes).where(eq(schema.evenementLignes.evenementId, e.id)).orderBy(asc(schema.evenementLignes.position)),
    db.select({ id: schema.products.id, name: schema.products.name, priceCents: schema.products.priceCents }).from(schema.products).where(and(eq(schema.products.tenantId, tenant.id), eq(schema.products.active, true))).orderBy(asc(schema.products.name)).limit(2000),
    db.select({ id: schema.customers.id, name: schema.customers.name }).from(schema.customers).where(and(eq(schema.customers.tenantId, tenant.id), eq(schema.customers.type, "client"))).orderBy(asc(schema.customers.name)).limit(500),
  ]);
  const nom = new Map(produits.map((p) => [p.id, p.name]));
  const docs = (await Promise.all([e.devisDocId, e.commandeDocId].map(async (x) => (x ? db.query.salesDocs.findFirst({ where: and(eq(schema.salesDocs.id, x), eq(schema.salesDocs.tenantId, tenant.id)) }) : null)))).filter(Boolean).map((d) => ({ id: d!.id, label: `${d!.type === "devis" ? "Devis" : "Commande"} ${refDoc(d!.type, d!.number)}` }));
  const total = lignes.reduce((n, l) => n + Math.round(l.qte * l.prixCents), 0);
  return (
    <>
      <div className="row"><h1>{e.number} · {e.nom}</h1><span className="spacer" /><span className="badge">{LIB_STATUT[e.statut]}</span><Link className="btn hors-fenetre" href="/app/stock/traiteur">← Événements</Link></div>
      {ok && <p className="ok">✅ Enregistré.</p>}
      {err === "ligne" && <p className="error">Choisis un article et une quantité.</p>}
      {err === "client" && <p className="error">Choisis un client et enregistre avant de créer la pièce de vente.</p>}
      {err === "vide" && <p className="error">Ajoute au moins une ligne.</p>}
      {err === "nature" && <p className="error">Cette nature de pièce n&apos;est pas activée dans Administration, Vente négoce.</p>}
      {piece && <p className="ok">✅ Pièce créée dans la vente négoce.</p>}
      <form action={modifierEvenement} className="card trt-form">
        <input type="hidden" name="id" value={e.id} />
        <input name="nom" defaultValue={e.nom} aria-label="Nom" maxLength={120} />
        <select name="clientId" defaultValue={e.clientId ?? ""} aria-label="Client"><option value="">— Client —</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <input type="date" name="date" defaultValue={e.dateEvenement} aria-label="Date" />
        <input name="convives" inputMode="numeric" defaultValue={e.convives || ""} placeholder="Convives" aria-label="Convives" className="court" />
        <input name="note" defaultValue={e.note} placeholder="Note" aria-label="Note" maxLength={500} />
        {ecrire && <button className="btn btn-primary">Enregistrer</button>}
      </form>
      <div className="card" style={{ padding: 0, marginTop: ".5rem" }}>
        <table className="t">
          <thead><tr><th>Article</th><th>Quantité</th><th>Prix TTC</th><th>Total TTC</th><th></th></tr></thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.id}><td>{nom.get(l.productId) ?? "?"}</td><td>{q(l.qte)}</td><td>{eur(l.prixCents)}</td><td>{eur(Math.round(l.qte * l.prixCents))}</td>
                <td>{ecrire && <form action={retirerLigne}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="ligne" value={l.id} /><button className="btn btn-sm" aria-label="Retirer">×</button></form>}</td></tr>
            ))}
            <tr><td colSpan={3}><b>Total</b>{e.convives > 0 && <span className="muted"> · {eur(Math.round(total / e.convives))} par convive</span>}</td><td><b>{eur(total)}</b></td><td></td></tr>
          </tbody>
        </table>
      </div>
      {ecrire && (
        <form action={ajouterLigne} className="card trt-form" style={{ marginTop: ".5rem" }}>
          <input type="hidden" name="id" value={e.id} />
          <select name="productId" aria-label="Article" required><option value="">— Article —</option>{produits.map((p) => <option key={p.id} value={p.id}>{p.name} ({eur(p.priceCents)})</option>)}</select>
          <input name="qte" inputMode="decimal" placeholder="Quantité" aria-label="Quantité" className="court" required />
          <input name="prix" inputMode="decimal" placeholder="Prix TTC" aria-label="Prix TTC" className="court" />
          <button className="btn btn-sm">Ajouter la ligne</button>
        </form>
      )}
      <div className="trt-actions">
        {docs.map((d) => <Link key={d.id} className="btn btn-sm" href={`/app/negoce/fiche?id=${d.id}`}>{d.label}</Link>)}
        {ecrire && !e.devisDocId && <form action={creerPieceVente}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="type" value="devis" /><button className="btn btn-sm">Créer le devis de vente</button></form>}
        {ecrire && !e.commandeDocId && <form action={creerPieceVente}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="type" value="commande" /><button className="btn btn-sm btn-primary">Créer la commande (acompte, facture)</button></form>}
        <Link className="btn" href={`/app/stock/traiteur/devis?id=${e.id}`}>Devis imprimable</Link>
        <Link className="btn" href={`/app/stock/traiteur/production?id=${e.id}`}>Production et courses</Link>
        {ecrire && ["devis", "confirme", "realise", "annule"].filter((s) => s !== e.statut).map((s) => (
          <form key={s} action={changerStatut}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="statut" value={s} /><button className="btn btn-sm">Passer en « {LIB_STATUT[s]} »</button></form>
        ))}
      </div>
    </>
  );
}
