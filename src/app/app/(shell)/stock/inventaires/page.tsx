import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { INV_STATUS, ref } from "@/lib/achats";
import { creerInventaire } from "../achats-actions";
import { dimOptions } from "@/lib/dimfiltre";
import { DimSelects } from "@/components/DimSelects";

export default async function Inventaires({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const [rows, cats] = await Promise.all([
    db.query.inventories.findMany({ where: eq(schema.inventories.tenantId, tenant.id), orderBy: desc(schema.inventories.number) }),
    db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id), orderBy: asc(schema.categories.position) }),
  ]);
  return (
    <>
      <h1>Inventaires</h1>
      {sp.ok === "abandon" && <p className="ok">Inventaire abandonné : aucun stock n&apos;a été modifié.</p>}
      {sp.err === "vide" && <p className="error">Aucun article suivi en stock pour cet inventaire.</p>}
      <form action={creerInventaire} className="card row" style={{ alignItems: "flex-end", marginBottom: "1.5rem", flexWrap: "wrap" }}>
        <div className="field" style={{ margin: 0, flex: 1, minWidth: 220 }}><label htmlFor="label">Nouvel inventaire</label><input id="label" name="label" placeholder="Ex. Inventaire annuel" /></div>
        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="categoryId">Articles</label>
          <select id="categoryId" name="categoryId" defaultValue="">
            <option value="">Tous les articles suivis en stock</option>
            {cats.map((c) => <option key={c.id} value={c.id}>Catégorie : {c.name}</option>)}
          </select>
        </div>
        <DimSelects opts={dimOptions(tenant.settings, tenant.metier)} values={{}} idPrefix="inv" />
        <button className="btn btn-primary">Commencer le comptage</button>
      </form>
      <table className="list">
        <thead><tr><th>N°</th><th>Libellé</th><th>Commencé</th><th className="num">Articles</th><th className="num">Comptés</th><th className="num">Avec écart</th><th>Statut</th></tr></thead>
        <tbody>
          {rows.map((i) => {
            const counted = i.lines.filter((l) => l.counted !== null);
            const st = INV_STATUS[i.status] ?? INV_STATUS.en_cours;
            return (
              <tr key={i.id}>
                <td><Link href={`/app/stock/inventaires/fiche?id=${i.id}`}>{ref("I", i.number)}</Link></td>
                <td>{i.label}</td>
                <td>{i.createdAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })} · {i.createdBy}</td>
                <td className="num">{i.lines.length}</td>
                <td className="num">{counted.length}</td>
                <td className="num">{counted.filter((l) => l.counted !== l.expected).length}</td>
                <td><span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>{i.validatedAt && <small className="muted"> le {i.validatedAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</small>}</td>
              </tr>
            );
          })}
          {!rows.length && <tr><td colSpan={7} className="muted">Aucun inventaire.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
