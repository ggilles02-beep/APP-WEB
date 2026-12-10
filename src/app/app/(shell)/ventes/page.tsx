import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";

export default async function VentesPage() {
  const { tenant } = await requireUser();
  const list = await db
    .select({
      id: schema.sales.id,
      number: schema.sales.number,
      createdAt: schema.sales.createdAt,
      total: schema.sales.totalCents,
      closureId: schema.sales.closureId,
      cancels: schema.sales.cancelsSaleId,
      extra: schema.sales.extra,
      seller: schema.users.name,
      customer: schema.customers.name,
    })
    .from(schema.sales)
    .leftJoin(schema.users, eq(schema.users.id, schema.sales.userId))
    .leftJoin(schema.customers, eq(schema.customers.id, schema.sales.customerId))
    .where(eq(schema.sales.tenantId, tenant.id))
    .orderBy(desc(schema.sales.number))
    .limit(200);

  const cancelled = new Set(list.map((s) => s.cancels).filter(Boolean));

  return (
    <>
      <h1>Consultation des tickets</h1>
      <ZoneAjustee>
        <table className="list">
          <thead>
            <tr><th>Ticket</th><th>Date</th><th>Vendeur</th>{tenant.settings.modules.clients && <th>Client</th>}<th>Statut</th><th className="num">Montant TTC</th></tr>
          </thead>
          <tbody>
            {list.map((s) => (
              <tr key={s.id}>
                <td><Link href={`/app/ventes/${s.id}`}>N° {s.number}</Link></td>
                <td>{s.createdAt.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" })}</td>
                <td>{s.seller}</td>
                {tenant.settings.modules.clients && <td>{s.customer ?? "—"}</td>}
                <td>
                  {s.cancels && <span className="badge" style={{ background: "#fef2f2", color: "#dc2626", marginRight: 4 }}>Annulation ({s.extra.annulation})</span>}
                  {cancelled.has(s.id) && <span className="badge" style={{ background: "#fef2f2", color: "#dc2626", marginRight: 4 }}>Annulé</span>}
                  {s.closureId ? <span className="badge">Clôturée</span> : <span className="badge" style={{ background: "#ecfdf5", color: "#059669" }}>En cours</span>}
                </td>
                <td className="num">{euros(s.total)}</td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={6} className="muted">Aucune vente.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
