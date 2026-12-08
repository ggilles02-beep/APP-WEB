import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { refDoc, statut } from "@/lib/negoce";
import { generer } from "../actions";

/** Génération : transformer les pièces en attente en pièces suivantes. */
export default async function GenerationNegoce({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const { err } = await searchParams;
  const all = await db.query.salesDocs.findMany({ where: eq(schema.salesDocs.tenantId, tenant.id), orderBy: [asc(schema.salesDocs.customerName), asc(schema.salesDocs.date)] });
  const blocs = [
    { op: "devis_commande", titre: "Devis → commandes", aide: "Chaque devis coché devient une commande client.", bouton: "Créer les commandes", docs: all.filter((d) => d.type === "devis" && ["envoye", "accepte", "brouillon"].includes(d.status)) },
    { op: "commande_livraison", titre: "Commandes → bons de livraison", aide: "Livre tout le reste à livrer de chaque commande cochée (sortie de stock). Pour une livraison partielle, ouvre la commande puis « Livrer… ».", bouton: "Créer les livraisons", docs: all.filter((d) => d.type === "commande" && ["en_cours", "partielle"].includes(d.status)) },
    { op: "livraisons_facture", titre: "Livraisons → factures", aide: "Une facture par client, qui regroupe tous ses bons de livraison cochés.", bouton: "Créer les factures", docs: all.filter((d) => d.type === "livraison" && d.status === "livree") },
    { op: "commande_facture", titre: "Commandes → factures directes", aide: "Facture une commande pas encore livrée, sans bon de livraison (le stock sort à la facture).", bouton: "Facturer les commandes", docs: all.filter((d) => d.type === "commande" && d.status === "en_cours" && d.lines.every((l) => !l.done)) },
  ];
  return (
    <>
      <h1>Génération des ventes négoce</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Chaque pièce passe à l&apos;étape suivante : devis → commande → livraison → facture. Les pièces d&apos;origine sont mises à jour (transformé, livrée, facturée).</p>
      {err === "vide" && <p className="error">Coche au moins une pièce.</p>}
      {blocs.map((b) => (
        <form key={b.op} action={generer} className="card" style={{ marginBottom: "1rem" }}>
          <input type="hidden" name="op" value={b.op} />
          <h3 style={{ marginTop: 0 }}>{b.titre} <small className="muted">({b.docs.length})</small></h3>
          <p className="muted" style={{ marginTop: 0 }}>{b.aide}</p>
          {b.docs.length > 0 ? (
            <>
              <table className="list an-liste">
                <thead><tr><th /><th>N°</th><th>Date</th><th>Client</th><th className="num">Total HT</th><th>Statut</th></tr></thead>
                <tbody>
                  {b.docs.map((d) => { const st = statut(d.type, d.status); return (
                    <tr key={d.id}>
                      <td><input type="checkbox" name="id" value={d.id} defaultChecked aria-label={`Choisir ${refDoc(d.type, d.number)}`} /></td>
                      <td><Link href={`/app/negoce/fiche?id=${d.id}`}>{refDoc(d.type, d.number)}</Link></td>
                      <td>{d.date.split("-").reverse().join("/")}</td><td>{d.customerName}</td><td className="num">{euros(d.totalHtCents)}</td>
                      <td><span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span></td>
                    </tr>
                  ); })}
                </tbody>
              </table>
              {ecrire && <button className="btn btn-primary" style={{ marginTop: ".6rem" }}>{b.bouton}</button>}
            </>
          ) : <p className="muted">Rien à générer.</p>}
        </form>
      ))}
    </>
  );
}
