import { ExportTableau } from "@/components/ExportTableau";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { INV_STATUS, ref } from "@/lib/achats";

export default async function Inventaires({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const rows = await db.query.inventories.findMany({ where: eq(schema.inventories.tenantId, tenant.id), orderBy: desc(schema.inventories.number) });
  return (
    <>
      <h1>Inventaires</h1>
      {sp.ok === "abandon" && <p className="ok">Inventaire abandonné : aucun stock n&apos;a été modifié.</p>}
      {sp.err === "vide" && <p className="error">Aucun article suivi en stock pour cet inventaire.</p>}
      <div className="row" style={{ margin: ".3rem 0" }}><Link className="btn btn-primary btn-sm" href="/app/stock/inventaires/nouveau">Créer un inventaire</Link></div>
      <ZoneAjustee>
        <ExportTableau cible="tbl-inventaires" titre="Inventaires" />
        <table className="list" id="tbl-inventaires">
          <thead><tr><th>N°</th><th>Type</th><th>Date</th><th>Libellé</th><th>Stock bloqué le</th><th className="num">Articles</th><th className="num">Comptés</th><th className="num">Avec écart</th><th>Statut</th></tr></thead>
          <tbody>
            {rows.map((i) => {
              const counted = i.lines.filter((l) => l.counted !== null);
              const st = INV_STATUS[i.status] ?? INV_STATUS.en_cours;
              return (
                <tr key={i.id}>
                  <td><Link href={`/app/stock/inventaires/fiche?id=${i.id}`}>{ref("I", i.number)}</Link></td>
                  <td>{i.type === "total" ? "Total" : "Tournant"}</td>
                  <td>{i.dateInventaire ? i.dateInventaire.split("-").reverse().join("/") : ""}</td>
                  <td>{i.label}</td>
                  <td>{i.createdAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })} · {i.createdBy}</td>
                  <td className="num">{i.lines.length}</td>
                  <td className="num">{counted.length}</td>
                  <td className="num">{counted.filter((l) => l.counted !== l.expected).length}</td>
                  <td><span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>{i.validatedAt && <small className="muted"> le {i.validatedAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</small>}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={9} className="muted">Aucun inventaire.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
