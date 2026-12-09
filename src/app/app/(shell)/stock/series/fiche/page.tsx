import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { depotsInfo } from "@/lib/transferts";
import { STATUTS_SERIE } from "@/lib/series";

const TYPES: Record<string, string> = { reception: "Réception", import: "Import", transfert: "Transfert émis", reception_transfert: "Transfert reçu", vente: "Vente", annulation: "Annulation de vente", sortie: "Sortie", correction: "Correction" };

/** Fiche de traçabilité d'un numéro de série : article, statut, client, historique complet. */
export default async function FicheSerie({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { tenant } = await requireRight("gestion");
  const { id } = await searchParams;
  const s = id ? await db.query.numerosSerie.findFirst({ where: and(eq(schema.numerosSerie.id, id), eq(schema.numerosSerie.tenantId, tenant.id)) }) : undefined;
  if (!s) return <p className="error">Numéro de série introuvable.</p>;
  const p = await db.query.products.findFirst({ where: eq(schema.products.id, s.productId), columns: { id: true, name: true, sku: true } });
  const c = s.customerId ? await db.query.customers.findFirst({ where: eq(schema.customers.id, s.customerId), columns: { id: true, name: true } }) : undefined;
  const st = STATUTS_SERIE[s.statut] ?? STATUTS_SERIE.stock;
  const d = depotsInfo(tenant.settings).find((x) => x.code === s.depot);
  return (
    <>
      <div className="row">
        <h1>N° de série {s.numero}</h1>
        <span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>
        <span className="spacer" />
        <Link className="btn" href="/app/stock/series">Numéros de série</Link>
      </div>
      <div className="card" style={{ marginBottom: "1rem" }}>
        <div className="grid2">
          <div><div className="muted">Article</div><b>{p ? <Link href={`/app/stock/article?id=${p.id}`}>{p.name}</Link> : "—"}</b> {p?.sku ? <span className="muted">({p.sku})</span> : null}</div>
          <div><div className="muted">Dépôt</div>{s.statut === "vendu" ? "—" : d ? `${d.name} (${d.etabName})` : s.depot ?? "—"}</div>
          <div><div className="muted">Client</div>{c ? <Link href={`/app/clients/fiche?id=${c.id}`}>{c.name}</Link> : "—"}</div>
          <div><div className="muted">Ticket</div>{s.saleId ? <Link href={`/app/ticket/${s.saleId}`}>Voir le ticket</Link> : "—"}</div>
        </div>
      </div>
      <h2>Historique</h2>
      <table className="list">
        <thead><tr><th>Date</th><th>Évènement</th><th>Pièce</th><th>Détail</th><th>Par</th></tr></thead>
        <tbody>
          {[...s.historique].reverse().map((e, i) => <tr key={i}><td>{e.date}</td><td>{TYPES[e.type] ?? e.type}</td><td>{e.ref}</td><td>{e.detail ?? ""}</td><td>{e.par ?? ""}</td></tr>)}
        </tbody>
      </table>
    </>
  );
}
