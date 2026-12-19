import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { ChoixCaisse } from "@/components/ChoixCaisse";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { perimetreVentes } from "@/lib/ventes-perimetre";
import { caissesFor } from "@/lib/metiers";
import { etablissementDeCaisse } from "@/lib/depots-caisse";

const fmt = (d: Date | null) => (d ? d.toLocaleString("fr-FR", { timeZone: FUSEAU, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

export default async function Historique({ searchParams }: { searchParams: Promise<{ ferme?: string; z?: string; etab?: string; caisse?: string }> }) {
  const { tenant, d: droits } = await requireUser();
  const sp = await searchParams;
  const per = await perimetreVentes(tenant.settings, droits, sp.etab, sp.caisse);
  const caisses = caissesFor(tenant.settings);
  const etabDe = (code: string | null) => { const c = caisses.find((x) => x.code === code); return c ? etablissementDeCaisse(tenant.settings, c) : per.etablissements[0]?.code ?? ""; };
  const tous = await db
    .select({ d: schema.days, z: schema.closures.number })
    .from(schema.days)
    .leftJoin(schema.closures, eq(schema.closures.id, schema.days.closureId))
    .where(eq(schema.days.tenantId, tenant.id))
    .orderBy(desc(schema.days.openedAt))
    .limit(200);
  const rows = tous.filter(({ d }) => per.garde(etabDe(d.caisseCode)) && (!per.caisse || d.caisseCode === per.caisse));
  return (
    <>
      <h1>Historique des journées</h1>
      {(per.autres || per.caisses.length > 1) && (
        <form data-filtres className="card row filtres" style={{ marginBottom: ".5rem", alignItems: "flex-end" }}>
          {per.autres && <ChoixEtablissements options={per.visibles} value={per.choix} />}
          <ChoixCaisse caisses={per.caisses} value={per.caisse} />
        </form>
      )}
      {sp.ferme && <p className="ok">✅ Journée fermée{sp.z ? ` et clôture Z N° ${sp.z} faite` : ""}.</p>}
      <div className="table-wrap">
        <table className="list">
          <thead>
            <tr><th>Journée</th><th>Établissement</th><th>Caisse</th><th>Ouverture</th><th>Fermeture</th><th>Vendeur</th><th className="num">Fonds</th><th className="num">Ventes</th><th className="num">Espèces attendues</th><th className="num">Comptées</th><th className="num">Écart</th><th>Z</th></tr>
          </thead>
          <tbody>
            {rows.map(({ d, z }) => {
              const ecart = d.countedCashCents !== null && d.expectedCashCents !== null ? d.countedCashCents - d.expectedCashCents : null;
              return (
                <tr key={d.id}>
                  <td>{d.workDate.split("-").reverse().join("/")}<br /><Link href={`/app/ticket/jour/${d.id}`} target="_blank" className="muted"><small>{d.status === "open" ? "Ticket X" : "Ticket Z"}</small></Link></td>
                  <td>{etabDe(d.caisseCode)}</td>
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
            {!rows.length && <tr><td colSpan={12} className="muted">Aucune journée pour l&apos;instant. <Link href="/app/journee/ouverture">Ouvrir une journée</Link></td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
