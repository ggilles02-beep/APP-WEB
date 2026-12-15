import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireAction } from "@/lib/auth";
import { INV_STATUS, ref, codesArticle } from "@/lib/achats";
import { lirePreference } from "@/app/app/preferences-actions";
import { perimetreCaisse } from "@/lib/inventaire-caisse";
import { listeDepots } from "@/lib/inventaire-depots";
import { ScanInventaire } from "@/components/ScanInventaire";
import { saisirInventaireCaisse } from "../../inventaire-actions";

/** Comptage d'un inventaire de la caisse : articles, stock bloqué, compté, écart. Aucun prix d'achat ni valorisation. */
export default async function FicheInventaireCaisse({ searchParams }: { searchParams: Promise<{ id?: string; ok?: string; err?: string }> }) {
  const { tenant } = await requireAction("inventaireCaisse");
  const sp = await searchParams;
  const per = await perimetreCaisse(tenant.settings, (await lirePreference("etablissement")) as string | null);
  const inv = sp.id ? await db.query.inventories.findFirst({ where: and(eq(schema.inventories.id, sp.id), eq(schema.inventories.tenantId, tenant.id)) }) : undefined;
  if (!inv) notFound();
  if (inv.etablissement !== per.etab || !listeDepots(inv.depot).includes(per.depot)) redirect("/app/stock/magasin/inventaires?err=perimetre");
  const ids = inv.lines.map((l) => l.productId);
  // Seuls le profil et les attributs (codes) sont lus : jamais de prix d'achat.
  const prods = ids.length ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, ids)), columns: { id: true, profile: true, attributes: true } }) : [];
  const open = inv.status === "en_cours";
  const st = INV_STATUS[inv.status];
  const counted = inv.lines.filter((l) => l.counted !== null);
  return (
    <>
      <div className="row">
        <h1>Inventaire {ref("I", inv.number)}</h1>
        <span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>
        <span className="spacer" />
        <Link className="btn btn-sm" href="/app/stock/magasin/inventaires">Fermer</Link>
      </div>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Magasin {inv.etablissement} · dépôt {inv.depot} · {inv.label}</p>
      {sp.ok === "1" && <p className="ok">✅ Comptage enregistré (le stock n&apos;est modifié qu&apos;à la validation).</p>}
      {sp.ok === "valide" && <p className="ok">✅ Inventaire validé : le stock de ton dépôt a été mis à jour.</p>}
      {sp.err === "deja" && <p className="error">Cet inventaire est déjà validé.</p>}
      <p className="muted" style={{ margin: ".2rem 0" }}>{inv.lines.length} article(s) · {counted.length} compté(s) · {counted.filter((l) => l.counted !== l.expected).length} avec écart</p>
      <form action={saisirInventaireCaisse}>
        <input type="hidden" name="id" value={inv.id} />
        {open && <ScanInventaire lignes={inv.lines.map((l) => { const p = prods.find((x) => x.id === l.productId); const c = p ? codesArticle(p.profile, p.attributes) : { ean: null, codes: [] }; return { id: l.productId, name: l.name, codes: [l.sku ?? "", c.ean ?? "", ...c.codes].filter(Boolean) }; })} />}
        <div className="grille-scroll" style={{ maxHeight: "calc(100vh - 330px)", overflow: "auto" }}>
          <table className="list grille-saisie">
            <thead><tr><th>Article</th><th>Catégorie</th><th className="num">Stock bloqué</th><th className="num">Compté</th><th className="num">Écart</th></tr></thead>
            <tbody>
              {inv.lines.map((l) => {
                const d = l.counted === null ? null : Math.round((l.counted - l.expected) * 1000) / 1000;
                return (
                  <tr key={l.productId} className={open && l.counted === null ? "inv-non-compte" : undefined}>
                    <td>{l.sku && <span className="muted">{l.sku} · </span>}{l.name}</td>
                    <td>{l.category ?? "—"}</td>
                    <td className="num">{l.expected.toLocaleString("fr-FR")}</td>
                    <td className="num">{open ? <input name={`c_${l.productId}`} inputMode="decimal" defaultValue={l.counted ?? ""} className="qty-in" aria-label={`Compté : ${l.name}`} /> : (l.counted === null ? "—" : l.counted.toLocaleString("fr-FR"))}</td>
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
          <div className="row" style={{ marginTop: ".6rem", gap: ".6rem" }}>
            <button className="btn" style={{ minHeight: 44 }} name="action" value="enregistrer">Enregistrer le comptage</button>
            <button className="btn btn-primary" style={{ minHeight: 44 }} name="action" value="valider">Valider l&apos;inventaire</button>
            <button className="btn btn-danger" style={{ minHeight: 44 }} name="action" value="abandonner">Abandonner</button>
          </div>
        )}
      </form>
    </>
  );
}
