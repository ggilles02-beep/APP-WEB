import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { ref } from "@/lib/achats";
import { STATUTS_AL, annoncesActives, refAl } from "@/lib/annonces";

/** Annonces de livraison (avis d'expédition fournisseur) : statut et génération de la réception. */
export default async function Annonces({ searchParams }: { searchParams: Promise<{ statut?: string; q?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const rows = await db.query.annonces.findMany({ where: and(eq(schema.annonces.tenantId, tenant.id), sp.statut ? eq(schema.annonces.status, sp.statut) : undefined), orderBy: desc(schema.annonces.number), limit: 500 });
  const cmds = await db.query.purchaseOrders.findMany({ where: eq(schema.purchaseOrders.tenantId, tenant.id), columns: { id: true, number: true } });
  const nCmd = new Map(cmds.map((c) => [c.id, c.number]));
  const q = (sp.q ?? "").trim().toLowerCase();
  const liste = rows.filter((a) => !q || refAl(a.number).toLowerCase().includes(q) || a.supplier.toLowerCase().includes(q) || (a.reference ?? "").toLowerCase().includes(q));
  const actif = annoncesActives(tenant.settings.company);
  return (
    <>
      <div className="row">
        <h1>Annonces de livraison</h1>
        <span className="spacer" />
        {ecrire && actif && <Link className="btn btn-primary" href="/app/achats/annonces/fiche">+ Nouvelle annonce</Link>}
        {ecrire && actif && <Link className="btn" href="/app/achats/import?cible=annonce">Importer (CSV, Excel)</Link>}
      </div>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Avis d&apos;expédition du fournisseur : la marchandise est attendue mais le stock ne bouge qu&apos;à la réception, générée depuis l&apos;annonce avec contrôle des écarts.</p>
      {!actif && <p className="error">La nature « Annonce de livraison » est désactivée (Gestion › Vente négoce › Natures de pièces).</p>}
      <form className="row" style={{ gap: ".5rem", marginBottom: "1rem", flexWrap: "wrap" }}>
        <select name="statut" defaultValue={sp.statut ?? ""} aria-label="Statut"><option value="">Tous les statuts</option>{Object.entries(STATUTS_AL).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
        <input name="q" defaultValue={sp.q} placeholder="N°, fournisseur, n° d'expédition" aria-label="Recherche" />
        <button className="btn">Afficher</button>
      </form>
      <table className="list">
        <thead><tr><th>N°</th><th>Date</th><th>Fournisseur</th><th>N° d&apos;expédition</th><th>Commande</th><th>Livraison prévue</th><th className="num">Annoncé</th><th className="num">Reçu</th><th>Statut</th><th /></tr></thead>
        <tbody>
          {liste.map((a) => {
            const st = STATUTS_AL[a.status] ?? STATUTS_AL.annoncee;
            const qa = a.lines.reduce((s, l) => s + l.qty, 0), qr = a.lines.reduce((s, l) => s + l.recu, 0);
            return (
              <tr key={a.id}>
                <td><Link href={`/app/achats/annonces/fiche?id=${a.id}`}><b>{refAl(a.number)}</b></Link></td>
                <td>{a.createdAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</td>
                <td>{a.supplier}</td><td>{a.reference ?? "—"}</td>
                <td>{a.orderId && nCmd.has(a.orderId) ? ref("C", nCmd.get(a.orderId)!) : "—"}</td>
                <td>{a.expectedDate ? a.expectedDate.split("-").reverse().join("/") : "—"}</td>
                <td className="num">{qa.toLocaleString("fr-FR")}</td><td className="num">{qr.toLocaleString("fr-FR")}</td>
                <td><span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span></td>
                <td>{ecrire && (a.status === "annoncee" || a.status === "partielle") && <Link className="btn btn-sm" href={`/app/stock/receptions/fiche?annonce=${a.id}`}>Réceptionner</Link>}</td>
              </tr>
            );
          })}
          {!liste.length && <tr><td colSpan={10} className="muted">Aucune annonce de livraison.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
