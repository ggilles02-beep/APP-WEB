import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireAction } from "@/lib/auth";
import { INV_STATUS, ref } from "@/lib/achats";
import { lirePreference } from "@/app/app/preferences-actions";
import { perimetreCaisse } from "@/lib/inventaire-caisse";
import { listeDepots } from "@/lib/inventaire-depots";
import { creerInventaireCaisse } from "../inventaire-actions";

const ERR: Record<string, string> = { vide: "Aucun article suivi en stock pour cet inventaire.", depot: "Cette caisse n'a pas de dépôt : l'inventaire est impossible.", perimetre: "Cet inventaire n'est pas celui du dépôt de cette caisse." };

/** Inventaires du front office : seulement ceux du dépôt et du magasin de la caisse liée. Aucun prix ni valorisation. */
export default async function InventairesCaisse({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { tenant } = await requireAction("inventaireCaisse");
  const sp = await searchParams;
  const per = await perimetreCaisse(tenant.settings, (await lirePreference("etablissement")) as string | null);
  const produits = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), columns: { profile: true, stock: true } });
  const familles = [...new Set(produits.filter((p) => p.stock !== null).map((p) => String((p.profile as Record<string, unknown>).famille ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  const rows = (await db.query.inventories.findMany({ where: eq(schema.inventories.tenantId, tenant.id), orderBy: desc(schema.inventories.number), limit: 300 }))
    .filter((i) => i.etablissement === per.etab && listeDepots(i.depot).includes(per.depot)).slice(0, 40);
  return (
    <>
      <h1>Inventaires</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Magasin {per.etab} · {per.etabName} · dépôt {per.depot}</p>
      {sp.ok === "abandon" && <p className="ok">Inventaire abandonné : aucun stock n&apos;a été modifié.</p>}
      {sp.err && ERR[sp.err] && <p className="error">{ERR[sp.err]}</p>}
      <form action={creerInventaireCaisse} className="row" style={{ gap: ".6rem", alignItems: "flex-end", margin: ".4rem 0 .8rem" }}>
        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="famille">Périmètre</label>
          <select id="famille" name="famille"><option value="">Inventaire complet du dépôt</option>{familles.map((f) => <option key={f} value={f}>Famille {f}</option>)}</select>
        </div>
        <button className="btn btn-primary" style={{ minHeight: 44 }}>Créer un inventaire</button>
      </form>
      <table className="list an-liste">
        <thead><tr><th>N°</th><th>Date</th><th>Libellé</th><th className="num">Articles</th><th className="num">Comptés</th><th className="num">Avec écart</th><th>Statut</th></tr></thead>
        <tbody>
          {rows.map((i) => {
            const c = i.lines.filter((l) => l.counted !== null);
            const st = INV_STATUS[i.status] ?? INV_STATUS.en_cours;
            return (
              <tr key={i.id}>
                <td><Link href={`/app/stock/magasin/inventaires/fiche?id=${i.id}`}>{ref("I", i.number)}</Link></td>
                <td>{i.dateInventaire ? i.dateInventaire.split("-").reverse().join("/") : ""}</td>
                <td>{i.label}</td>
                <td className="num">{i.lines.length}</td><td className="num">{c.length}</td><td className="num">{c.filter((l) => l.counted !== l.expected).length}</td>
                <td><span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span></td>
              </tr>
            );
          })}
          {!rows.length && <tr><td colSpan={7} className="muted">Aucun inventaire.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
