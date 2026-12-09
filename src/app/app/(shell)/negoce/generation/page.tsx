import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { naturesActives, refDoc, statut, type TypeDoc } from "@/lib/negoce";
import { generer } from "../actions";
import { LigneClic } from "@/components/LigneClic";

/** Génération : transformer les pièces en attente en pièces suivantes. */
export default async function GenerationNegoce({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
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
  return (
    <>
      <h1>Génération des ventes négoce</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Clique sur une ligne pour ouvrir la pièce : tu affectes les quantités (toutes d&apos;un coup ou ligne par ligne) et la nouvelle pièce n&apos;est générée qu&apos;à la validation. Le bouton du bas génère en une fois tout le reste des pièces cochées.</p>
      {err === "vide" && <p className="error">Coche au moins une pièce.</p>}
      {err === "nature" && <p className="error">Cette nature de pièce n&apos;est pas activée.</p>}
      {blocs.map((b) => (
        <details key={b.op} className="card ach-groupe" open={b.docs.length > 0}>
          <summary><b>{b.titre}</b> <span className="muted">({b.docs.length})</span></summary>
          <form action={generer}>
            <input type="hidden" name="op" value={b.op} />
            <p className="muted" style={{ margin: ".3rem 0" }}>{b.aide}</p>
            {b.docs.length > 0 ? (
              <>
                <table className="list an-liste">
                  <thead><tr><th /><th>N°</th><th>Date</th><th>Client</th><th className="num">Total HT</th><th>Statut</th></tr></thead>
                  <tbody>
                    {b.docs.map((d) => { const st = statut(d.type, d.status); return (
                      <LigneClic key={d.id} href={`/app/negoce/generation/piece?op=${b.op}&ids=${d.id}`}>
                        <td><input type="checkbox" name="id" value={d.id} defaultChecked aria-label={`Choisir ${refDoc(d.type, d.number)}`} /></td>
                        <td><Link href={`/app/negoce/fiche?id=${d.id}`}>{refDoc(d.type, d.number)}</Link></td>
                        <td>{d.date.split("-").reverse().join("/")}</td><td>{d.customerName}</td><td className="num">{euros(d.totalHtCents)}</td>
                        <td><span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span></td>
                      </LigneClic>
                    ); })}
                  </tbody>
                </table>
                {ecrire && <button className="btn btn-primary" style={{ marginTop: ".6rem" }}>{b.bouton} (tout le reste)</button>}
              </>
            ) : <p className="muted">Rien à générer.</p>}
          </form>
        </details>
      ))}
    </>
  );
}
