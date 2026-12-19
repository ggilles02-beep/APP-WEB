import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { naturesActives, refDoc, statut, type TypeDoc } from "@/lib/negoce";
import { LigneClic } from "@/components/LigneClic";

/** Génération : transformer les pièces en attente en pièces suivantes. */
export default async function GenerationNegoce({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const { tenant } = await requireRight("gestion");
  const { err } = await searchParams;
  const actives = naturesActives(tenant.settings.company);
  const on = (...t: TypeDoc[]) => t.every((x) => actives.includes(x));
  const all = await db.query.salesDocs.findMany({ where: eq(schema.salesDocs.tenantId, tenant.id), orderBy: [asc(schema.salesDocs.customerName), asc(schema.salesDocs.date)] });
  const blocs = [
    { op: "devis_commande", ok: on("devis", "commande"), titre: "Devis → commandes", aide: "Chaque devis coché devient une commande client.", bouton: "Créer les commandes", docs: all.filter((d) => d.type === "devis" && ["envoye", "accepte", "brouillon"].includes(d.status)) },
    { op: "proforma_commande", ok: on("proforma", "commande"), titre: "Proformas → commandes", aide: "Chaque proforma cochée devient une commande client.", bouton: "Créer les commandes", docs: all.filter((d) => d.type === "proforma" && ["envoye", "brouillon"].includes(d.status)) },
    { op: "commande_preparation", ok: on("preparation"), titre: "Commandes → bons de préparation", aide: "Prépare tout le reste à livrer de chaque commande cochée (le stock sortira à la livraison).", bouton: "Créer les bons de préparation", docs: all.filter((d) => d.type === "commande" && ["en_cours", "partielle"].includes(d.status)) },
    { op: "preparations_livraison", ok: on("preparation"), titre: "Préparations → bons de livraison", aide: "Chaque bon de préparation coché devient un bon de livraison (sortie de stock).", bouton: "Créer les livraisons", docs: all.filter((d) => d.type === "preparation" && d.status !== "livree") },
    { op: "commande_livraison", ok: true, titre: "Commandes → bons de livraison", aide: "Livre tout le reste à livrer de chaque commande cochée (sortie de stock). Pour une livraison partielle, clique sur la ligne de la commande.", bouton: "Créer les livraisons", docs: all.filter((d) => d.type === "commande" && ["en_cours", "partielle"].includes(d.status)) },
    { op: "livraisons_facture", ok: true, titre: "Livraisons → factures", aide: "Une facture par client, qui regroupe ses bons de livraison cochés ; les acomptes versés sont déduits.", bouton: "Créer les factures", docs: all.filter((d) => d.type === "livraison" && d.status === "livree") },
    { op: "commande_facture", ok: true, titre: "Commandes → factures directes", aide: "Facture le reste d'une commande sans bon de livraison (le stock sort à la facture).", bouton: "Facturer les commandes", docs: all.filter((d) => d.type === "commande" && ["en_cours", "partielle"].includes(d.status)) },
    { op: "retours_avoir", ok: on("retour", "avoir"), titre: "Retours → avoirs", aide: "Un avoir par client, qui crédite ses bons de retour cochés.", bouton: "Créer les avoirs", docs: all.filter((d) => d.type === "retour" && d.status === "recu") },
  ].filter((b) => b.ok);
  const qte = (d: (typeof all)[number]) => d.lines.reduce((t, l) => t + Math.max(0, (Number(l.qty) || 0) - (Number((l as { done?: number }).done) || 0)), 0);
  return (
    <>
      <h1>Génération des ventes négoce</h1>
      {err === "vide" && <p className="error">Coche au moins une pièce.</p>}
      {err === "nature" && <p className="error">Cette nature de pièce n&apos;est pas activée.</p>}
      {blocs.map((b) => (
        <div key={b.op}>
          <h2 id={b.op}>{b.titre}</h2>
          {b.docs.length ? (
            <table className="list an-liste">
              <thead><tr><th>N°</th><th>Date</th><th>Client</th><th className="num">Lignes</th><th className="num">Reste à traiter</th><th className="num">Montant HT</th><th>Statut</th></tr></thead>
              <tbody>{b.docs.map((d) => { const st = statut(d.type, d.status); return (
                <LigneClic key={d.id} href={`/app/negoce/generation/piece?op=${b.op}&ids=${d.id}`}>
                  <td><b>{refDoc(d.type, d.number)}</b></td><td>{d.date.split("-").reverse().join("/")}</td><td>{d.customerName}</td><td className="num">{d.lines.length}</td>
                  <td className="num">{qte(d).toLocaleString("fr-FR")}</td><td className="num">{euros(d.totalHtCents)}</td>
                  <td><span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span></td>
                </LigneClic>
              ); })}</tbody>
            </table>
          ) : <p className="card muted">Aucune pièce en attente.</p>}
        </div>
      ))}
    </>
  );
}
