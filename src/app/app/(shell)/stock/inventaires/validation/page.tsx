import { ExportTableau } from "@/components/ExportTableau";
import Link from "next/link";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { INV_STATUS, ref } from "@/lib/achats";
import { validerInventaires } from "../../achats-actions";

const eur = (c: number) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });

/** Validation des inventaires (GYL 12 déc.) : valider à tout moment les inventaires en cours, avec l'aperçu des écarts. */
export default async function ValidationInventaires({ searchParams }: { searchParams: Promise<{ ok?: string; deja?: string; err?: string }> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const rows = await db.query.inventories.findMany({ where: and(eq(schema.inventories.tenantId, tenant.id), eq(schema.inventories.status, "en_cours")), orderBy: (i, { asc }) => asc(i.number) });
  const ids = [...new Set(rows.flatMap((i) => i.lines.map((l) => l.productId)))];
  const cout = new Map((ids.length ? await db.select({ id: schema.products.id, c: schema.products.costCents }).from(schema.products).where(and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, ids))) : []).map((p) => [p.id, p.c ?? 0]));
  const st = INV_STATUS.en_cours;
  return (
    <>
      <h1>Validation des inventaires</h1>
      {sp.ok !== undefined && <p className="ok">{Number(sp.ok)} inventaire(s) validé(s){Number(sp.deja) ? `, ${sp.deja} déjà validé(s) ou introuvable(s)` : ""}. Les mouvements de stock correspondants sont créés.</p>}
      {sp.err === "vide" && <p className="error">Coche au moins un inventaire.</p>}
      <form action={validerInventaires}>
        <div className="row inv-sel-barre" style={{ margin: ".3rem 0" }}>
          <b>{rows.length} inventaire(s) en cours</b>
          <span className="spacer" />
          <label className="row" style={{ gap: ".4rem" }}>Articles non comptés
            <select name="nonComptes" defaultValue="inchanges"><option value="inchanges">laissés inchangés</option><option value="zero">mis à zéro</option></select>
          </label>
          <button className="btn btn-primary btn-sm" disabled={!rows.length}>Valider la sélection</button>
        </div>
        <ZoneAjustee>
          <ExportTableau cible="tbl-inventaires-validation" titre="Validation inventaires" />
        <table className="list" id="tbl-inventaires-validation">
            <thead><tr><th /><th>N°</th><th>Type</th><th>Date</th><th>Libellé</th><th className="num">Articles</th><th className="num">Comptés</th><th className="num">Avec écart</th><th className="num">Valeur de l&apos;écart</th><th>Statut</th></tr></thead>
            <tbody>
              {rows.map((i) => {
                const comptes = i.lines.filter((l) => l.counted !== null);
                const ec = comptes.filter((l) => l.counted !== l.expected);
                const val = ec.reduce((a, l) => a + Math.round(((l.counted ?? 0) - l.expected) * (cout.get(l.productId) ?? 0)), 0);
                return (
                  <tr key={i.id}>
                    <td><input type="checkbox" name="ids" value={i.id} aria-label={`Valider ${ref("I", i.number)}`} /></td>
                    <td><Link href={`/app/stock/inventaires/fiche?id=${i.id}`}>{ref("I", i.number)}</Link></td>
                    <td>{i.type === "total" ? "Total" : "Tournant"}</td>
                    <td>{i.dateInventaire ? i.dateInventaire.split("-").reverse().join("/") : ""}</td>
                    <td>{i.label}</td>
                    <td className="num">{i.lines.length}</td>
                    <td className="num">{comptes.length}</td>
                    <td className="num">{ec.length}</td>
                    <td className="num">{eur(val)}</td>
                    <td><span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span></td>
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={10} className="muted">Aucun inventaire en cours à valider.</td></tr>}
            </tbody>
          </table>
        </ZoneAjustee>
      </form>
    </>
  );
}
