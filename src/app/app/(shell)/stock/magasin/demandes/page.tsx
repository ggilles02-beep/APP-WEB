import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireAction } from "@/lib/auth";
import { STATUTS_TR, cleStatut, depotsInfo, refTr } from "@/lib/transferts";
import { etabTravail } from "@/lib/transferts-demande";
import { lirePreference } from "@/app/app/preferences-actions";

/** Mes demandes de transfert (celles de mon magasin) et leur statut, pour les caisses : quantités et état, jamais de prix. */
export default async function MesDemandes({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireAction("demandeTransfert");
  const sp = await searchParams;
  const mien = etabTravail(tenant.settings, (await lirePreference("etablissement")) as string | null);
  const depots = depotsInfo(tenant.settings);
  const etabDe = (c: string) => depots.find((x) => x.code === c)?.etablissement ?? "";
  const rows = await db.query.transferts.findMany({ where: eq(schema.transferts.tenantId, tenant.id), orderBy: desc(schema.transferts.number), limit: 400 });
  const liste = rows.filter((t) => etabDe(t.depotTo) === mien && (t.status === "demande" || t.lines.some((l) => l.qtyDemandee != null) || t.infos?.demandeur)).slice(0, 60);
  if (!d.gerant && !d.action("demandeTransfert")) redirect("/app?refus=1");
  return (
    <>
      <h1>Mes demandes de transfert</h1>
      {sp.ok && <p className="ok">{sp.ok}</p>}
      <p><Link className="btn btn-primary" href="/app/stock/transferts/demande">Nouvelle demande</Link></p>
      {!liste.length ? <p className="muted">Aucune demande.</p> : (
        <table className="list an-liste">
          <thead><tr><th>N°</th><th>Date</th><th>Demandé à</th><th>Souhaité le</th><th className="num">Articles</th><th className="num">Quantité</th><th>Statut</th><th>Motif</th></tr></thead>
          <tbody>
            {liste.map((t) => {
              const st = STATUTS_TR[cleStatut(t)] ?? STATUTS_TR.demande;
              const dep = depots.find((x) => x.code === t.depotFrom);
              return (
                <tr key={t.id}>
                  <td>{refTr(t.number)}</td><td>{new Date(t.createdAt).toLocaleDateString("fr-FR", { timeZone: FUSEAU })}</td>
                  <td>{dep ? `${dep.etabName} · ${dep.code}` : t.depotFrom}</td><td>{t.infos?.souhaitLe ?? "—"}</td>
                  <td className="num">{t.lines.length}</td><td className="num">{t.lines.reduce((a, l) => a + (l.qtyDemandee ?? l.qty), 0)}</td>
                  <td><span className="badge" style={{ background: st.bg, color: st.fg }}>{st.label}</span></td>
                  <td>{t.infos?.refus ?? t.note ?? ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}
