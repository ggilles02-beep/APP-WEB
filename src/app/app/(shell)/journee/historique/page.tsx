import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";

const fmt = (d: Date | null) => (d ? d.toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

export default async function Historique({ searchParams }: { searchParams: Promise<{ ferme?: string; z?: string }> }) {
  const { tenant } = await requireUser();
  const sp = await searchParams;
  const rows = await db
    .select({ d: schema.days, z: schema.closures.number })
    .from(schema.days)
    .leftJoin(schema.closures, eq(schema.closures.id, schema.days.closureId))
    .where(eq(schema.days.tenantId, tenant.id))
    .orderBy(desc(schema.days.openedAt))
    .limit(200);
  return (
    <>
      <h1>Historique des journées</h1>
      {sp.ferme && <p className="ok">✅ Journée fermée{sp.z ? ` et clôture Z N° ${sp.z} faite` : ""}.</p>}
      <div className="table-wrap">
        <table className="list">
          <thead>
            <tr><th>Journée</th><th>Caisse</th><th>Ouverture</th><th>Fermeture</th><th>Vendeur</th><th className="num">Fonds</th><th className="num">Ventes</th><th className="num">Espèces attendues</th><th className="num">Comptées</th><th className="num">Écart</th><th>Z</th></tr>
          </thead>
          <tbody>
            {rows.map(({ d, z }) => {
              const ecart = d.countedCashCents !== null && d.expectedCashCents !== null ? d.countedCashCents - d.expectedCashCents : null;
              return (
                <tr key={d.id}>
                  <td>{d.workDate.split("-").reverse().join("/")}</td>
                  <td>{d.caisseLabel}</td>
                  <td>{fmt(d.openedAt)}<br /><small className="muted">{d.openedBy}</small></td>
                  <td>{d.status === "open" ? <Link href={`/app/journee/fermeture?id=${d.id}`} className="badge">En cours · fermer</Link> : <>{fmt(d.closedAt)}<br /><small className="muted">{d.closedBy}</small></>}</td>
                  <td>{d.sellerName}</td>
                  <td className="num">{euros(d.openingFundCents)}</td>
                  <td className="num">{d.totalCents === null ? "—" : <>{euros(d.totalCents)}<br /><small className="muted">{d.salesCount} ticket(s)</small></>}</td>
                  <td className="num">{d.expectedCashCents === null ? "—" : euros(d.expectedCashCents)}</td>
                  <td className="num">{d.countedCashCents === null ? "—" : euros(d.countedCashCents)}</td>
                  <td className="num" style={{ color: ecart === null ? undefined : ecart === 0 ? "#059669" : "#dc2626", fontWeight: 600 }}>{ecart === null ? "—" : `${ecart > 0 ? "+" : ""}${euros(ecart)}`}</td>
                  <td>{z ? `N° ${z}` : d.status === "closed" ? <small className="muted">à faire</small> : ""}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={11} className="muted">Aucune journée pour l&apos;instant. <Link href="/app/journee/ouverture">Ouvrir une journée</Link></td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
