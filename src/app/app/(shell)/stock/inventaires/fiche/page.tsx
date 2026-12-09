import { notFound } from "next/navigation";
import { CrumbExtra } from "@/components/CrumbExtra";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { euros } from "@/lib/money";
import { INV_STATUS, ref } from "@/lib/achats";
import { saisirInventaire } from "../../achats-actions";

export default async function FicheInventaire({ searchParams }: { searchParams: Promise<{ id?: string; ok?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const inv = sp.id ? await db.query.inventories.findFirst({ where: and(eq(schema.inventories.id, sp.id), eq(schema.inventories.tenantId, tenant.id)) }) : undefined;
  if (!inv) notFound();
  const ids = inv.lines.map((l) => l.productId);
  const prods = ids.length ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, ids)), columns: { id: true, costCents: true, stock: true } }) : [];
  const info = new Map(prods.map((p) => [p.id, p]));
  const open = inv.status === "en_cours";
  const st = INV_STATUS[inv.status];
  const counted = inv.lines.filter((l) => l.counted !== null);
  const gap = counted.reduce((s, l) => s + Math.round(((l.counted ?? 0) - l.expected) * (info.get(l.productId)?.costCents ?? 0)), 0);
  return (
    <>
      <div className="row">
        <h1>Inventaire {ref("I", inv.number)}</h1>
        <CrumbExtra texte={`Inventaire ${ref("I", inv.number)}`} />
        <span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>
      </div>
      <p className="muted" style={{ marginTop: "-.5rem" }}>{inv.label} · commencé le {inv.createdAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })} par {inv.createdBy}{inv.validatedAt ? ` · validé le ${inv.validatedAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })} par ${inv.validatedBy}` : ""}</p>
      {sp.ok === "1" && <p className="ok">✅ Comptage enregistré (le stock n&apos;est modifié qu&apos;à la validation).</p>}
      {sp.ok === "valide" && <p className="ok">✅ Inventaire validé : le stock des articles comptés a été mis à jour.</p>}
      <div className="stats">
        <div className="card stat"><div className="muted">Articles</div><div className="value">{inv.lines.length}</div></div>
        <div className="card stat"><div className="muted">Comptés</div><div className="value">{counted.length}</div></div>
        <div className="card stat"><div className="muted">Avec écart</div><div className="value">{counted.filter((l) => l.counted !== l.expected).length}</div></div>
        <div className="card stat"><div className="muted">Écart valorisé (prix d&apos;achat)</div><div className="value" style={{ color: gap < 0 ? "#dc2626" : gap > 0 ? "#059669" : undefined }}>{euros(gap)}</div></div>
      </div>
      <form action={saisirInventaire}>
        <input type="hidden" name="id" value={inv.id} />
        <div className="grille-scroll">
        <table className="list grille-saisie">
          <thead><tr><th>Article</th><th>Catégorie</th><th className="num">Stock théorique</th><th className="num">Compté</th><th className="num">Écart</th></tr></thead>
          <tbody>
            {inv.lines.map((l) => {
              const d = l.counted === null ? null : Math.round((l.counted - l.expected) * 1000) / 1000;
              return (
                <tr key={l.productId} className={open && l.counted === null ? "inv-non-compte" : undefined}>
                  <td>{l.sku && <span className="muted">{l.sku} · </span>}{l.name}</td>
                  <td>{l.category ?? "—"}</td>
                  <td className="num">{l.expected.toLocaleString("fr-FR")}</td>
                  <td className="num">{open ? <input name={`c_${l.productId}`} inputMode="decimal" defaultValue={l.counted ?? ""} className="qty-in" aria-label={`Compté : ${l.name}`} /> : (l.counted ?? "—")}</td>
                  <td className="num" style={{ color: d === null || d === 0 ? undefined : d < 0 ? "#dc2626" : "#059669", fontWeight: 600 }}>{d === null ? "—" : `${d > 0 ? "+" : ""}${d.toLocaleString("fr-FR")}`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
        {open && inv.lines.length - counted.length > 0 && (
          <fieldset className="inv-noncomptes">
            <legend><b>{inv.lines.length - counted.length} article(s) non compté(s)</b> à la validation :</legend>
            <label><input type="radio" name="nonComptes" value="inchanges" defaultChecked /> laisser leur stock inchangé</label>
            <label><input type="radio" name="nonComptes" value="zero" /> mettre leur stock à zéro</label>
          </fieldset>
        )}
        {open && (
          <div className="soc-actions" style={{ marginTop: "1rem" }}>
            <button className="btn" name="action" value="enregistrer">Enregistrer le comptage</button>
            <button className="btn btn-primary" name="action" value="valider">Valider l&apos;inventaire</button>
            <button className="btn btn-danger" name="action" value="abandonner">Abandonner</button>
            <span className="muted" style={{ alignSelf: "center", fontSize: ".85rem" }}>À la validation, les articles comptés prennent la quantité comptée ; les non comptés suivent le choix ci-dessus.</span>
          </div>
        )}
      </form>
    </>
  );
}
