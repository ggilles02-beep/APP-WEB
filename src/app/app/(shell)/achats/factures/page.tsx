import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { STATUTS_FF, TYPES_FF, refPieceFf, signeFf } from "@/lib/factures-fournisseurs";

/** Factures fournisseurs. */
export default async function FacturesFournisseurs({ searchParams }: { searchParams: Promise<{ statut?: string; q?: string; nature?: string }> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const rows = await db.query.facturesFournisseurs.findMany({ where: and(eq(schema.facturesFournisseurs.tenantId, tenant.id), sp.statut ? eq(schema.facturesFournisseurs.status, sp.statut) : undefined, sp.nature ? eq(schema.facturesFournisseurs.type, sp.nature) : undefined), orderBy: [desc(schema.facturesFournisseurs.date), desc(schema.facturesFournisseurs.createdAt)], limit: 500 });
  const q = (sp.q ?? "").trim().toLowerCase();
  const liste = rows.filter((x) => !q || refPieceFf(x.type, x.number).toLowerCase().includes(q) || x.supplier.toLowerCase().includes(q) || (x.supplierRef ?? "").toLowerCase().includes(q));
  return (
    <>
      <div className="row"><h1>Factures et avoirs fournisseurs</h1><span className="spacer" /><Link className="btn btn-primary" href="/app/achats/generation#receptions">Générer depuis les réceptions</Link></div>
      <form className="row" style={{ gap: ".5rem", marginBottom: "1rem" }}>
        <select name="nature" defaultValue={sp.nature ?? ""} aria-label="Nature"><option value="">Factures et avoirs</option>{Object.entries(TYPES_FF).map(([k, v]) => <option key={k} value={k}>{v.court}</option>)}</select>
        <select name="statut" defaultValue={sp.statut ?? ""} aria-label="Statut"><option value="">Tous les statuts</option>{Object.entries(STATUTS_FF).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
        <input name="q" defaultValue={sp.q} placeholder="N°, fournisseur, n° fournisseur" aria-label="Recherche" />
        <button className="btn">Afficher</button>
      </form>
      <ZoneAjustee>
        <table className="list">
          <thead><tr><th>N°</th><th>Nature</th><th>Date</th><th>Fournisseur</th><th>N° fournisseur</th><th>Échéance</th><th className="num">HT</th><th className="num">TTC</th><th>Statut</th></tr></thead>
          <tbody>
            {liste.map((x) => { const st = STATUTS_FF[x.status] ?? STATUTS_FF.a_payer; return (
              <tr key={x.id}>
                <td><Link href={`/app/achats/factures/fiche?id=${x.id}`}><b>{refPieceFf(x.type, x.number)}</b></Link></td><td>{TYPES_FF[x.type as "facture"]?.court ?? x.type}</td>
                <td>{x.date.split("-").reverse().join("/")}</td><td>{x.supplier}</td><td>{x.supplierRef ?? "—"}</td>
                <td>{x.dueDate ? x.dueDate.split("-").reverse().join("/") : "—"}</td>
                <td className="num">{euros(signeFf(x.type) * x.totalHtCents)}</td><td className="num">{euros(signeFf(x.type) * x.totalTtcCents)}</td>
                <td><span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span></td>
              </tr>
            ); })}
            {!liste.length && <tr><td colSpan={9} className="muted">Aucune facture fournisseur.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
