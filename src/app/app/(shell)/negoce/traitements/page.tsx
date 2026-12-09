import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { MODES_REGLEMENT, naturesActives, refDoc, statut, type TypeDoc } from "@/lib/negoce";
import { traiter } from "../actions";

const VUES = {
  devis: { titre: "Devis et proformas", types: ["devis", "proforma"], actions: [["envoyer", "Marquer envoyés"], ["accepter", "Acceptés par le client (devis)"], ["refuser", "Refusés"]], filtre: ["brouillon", "envoye", "accepte"] },
  commande: { titre: "Commandes clients en cours", types: ["commande"], actions: [["solder", "Solder (livrées en partie)"], ["annuler", "Annuler (pas encore livrées)"]], filtre: ["en_cours", "partielle"] },
  preparation: { titre: "Bons de préparation", types: ["preparation"], actions: [["preparee", "Marquer préparés"]], filtre: ["a_preparer", "preparee"] },
  facture: { titre: "Factures et acomptes à régler", types: ["facture", "acompte"], actions: [["regler", "Marquer réglées"]], filtre: ["a_regler"] },
  avoir: { titre: "Avoirs à rembourser", types: ["avoir", "avoir_stock"], actions: [["rembourser", "Remboursés ou imputés"]], filtre: ["a_rembourser"] },
} as const;

/** Traitements par lot sur les pièces de vente négoce. */
export default async function TraitementsNegoce({ searchParams }: { searchParams: Promise<{ vue?: string; ok?: string; err?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const actives = naturesActives(tenant.settings.company);
  const vues = (Object.keys(VUES) as (keyof typeof VUES)[]).filter((k) => VUES[k].types.some((t) => actives.includes(t as TypeDoc)));
  const vue = (sp.vue && vues.includes(sp.vue as keyof typeof VUES) ? sp.vue : "facture") as keyof typeof VUES;
  const V = VUES[vue];
  const docs = (await db.query.salesDocs.findMany({ where: eq(schema.salesDocs.tenantId, tenant.id), orderBy: [asc(schema.salesDocs.dueDate), asc(schema.salesDocs.date)] }))
    .filter((d) => (V.types as readonly string[]).includes(d.type) && (V.filtre as readonly string[]).includes(d.status));
  const auj = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  const back = `/app/negoce/traitements?vue=${vue}`;
  return (
    <>
      <h1>Traitements des ventes négoce</h1>
      <div className="chips">
        {vues.map((k) => <Link key={k} className={`chip ${vue === k ? "on" : ""}`} href={`/app/negoce/traitements?vue=${k}`}>{VUES[k].titre}</Link>)}
      </div>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err === "vide" && <p className="error">Coche au moins une pièce.</p>}
      <form action={traiter}>
        <input type="hidden" name="back" value={back} />
        <table className="list an-liste">
          <thead><tr><th /><th>N°</th><th>Date</th><th>Client</th><th>{vue === "facture" ? "Échéance" : vue === "devis" ? "Valable jusqu'au" : vue === "avoir" ? "Sur" : "Pour le"}</th><th className="num">Total TTC</th><th>Statut</th></tr></thead>
          <tbody>
            {docs.map((d) => { const st = statut(d.type, d.status); const retard = vue === "facture" && d.dueDate && d.dueDate < auj; return (
              <tr key={d.id}>
                <td><input type="checkbox" name="id" value={d.id} aria-label={`Choisir ${refDoc(d.type, d.number)}`} /></td>
                <td><Link href={`/app/negoce/fiche?id=${d.id}`}>{refDoc(d.type, d.number)}</Link></td>
                <td>{d.date.split("-").reverse().join("/")}</td><td>{d.customerName}</td>
                <td style={retard ? { color: "#dc2626", fontWeight: 600 } : undefined}>{d.dueDate ? d.dueDate.split("-").reverse().join("/") : "—"}{retard ? " (en retard)" : ""}</td>
                <td className="num">{euros(d.totalTtcCents)}</td>
                <td><span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span></td>
              </tr>
            ); })}
            {!docs.length && <tr><td colSpan={7} className="muted">Aucune pièce.</td></tr>}
          </tbody>
          {(vue === "facture" || vue === "avoir") && docs.length > 0 && <tfoot><tr><th colSpan={5}>{vue === "avoir" ? "Reste à rembourser" : "Reste à encaisser"}</th><th className="num">{euros(docs.reduce((s, d) => s + d.totalTtcCents, 0))}</th><th /></tr></tfoot>}
        </table>
        {docs.length > 0 && ecrire && (
          <div className="card row" style={{ marginTop: "1rem", alignItems: "flex-end" }}>
            <div className="field" style={{ margin: 0 }}><label htmlFor="nt-action">Traitement</label>
              <select id="nt-action" name="action">{V.actions.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            {(vue === "facture" || vue === "avoir") && <div className="field" style={{ margin: 0 }}><label htmlFor="nt-mode">Mode de règlement</label><select id="nt-mode" name="mode" defaultValue="virement">{Object.entries(MODES_REGLEMENT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>}
            <button className="btn btn-primary">Appliquer</button>
          </div>
        )}
      </form>
    </>
  );
}
