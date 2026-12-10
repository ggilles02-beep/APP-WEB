import Link from "next/link";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { knownSuppliers } from "@/lib/achats";
import { lireReferences } from "@/lib/referencement";
import { ZoneAjustee } from "@/components/ZoneAjustee";

const eur = (c: number | null) => (c == null ? "—" : (c / 100).toFixed(2).replace(".", ",") + " €");
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Référencement (GYL 10 déc.) : chaque article et ses fournisseurs, avec la référence, le prix d'achat et les codes-barres de chacun. */
export default async function Referencement({ searchParams }: { searchParams: Promise<{ fournisseur?: string; q?: string; sans?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const four = (sp.fournisseur ?? "").trim(), q = norm((sp.q ?? "").trim()), sans = sp.sans === "1";
  const [prods, fournisseurs] = await Promise.all([
    db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), isNull(schema.products.parentId)), orderBy: asc(schema.products.name), columns: { id: true, sku: true, name: true, profile: true } }),
    knownSuppliers(tenant.id),
  ]);
  type Ligne = { id: string; sku: string | null; name: string; f: string; principal: boolean; ref: string; pa: number | null; codes: string[]; condit: number | null; ean: string };
  const lignes: Ligne[] = [];
  for (const p of prods) {
    const refs = lireReferences(p.profile);
    const ean = typeof p.profile.codeBarre === "string" ? p.profile.codeBarre : "";
    const principal = typeof p.profile.fournisseur === "string" ? p.profile.fournisseur.trim() : "";
    if (!refs.length) { if (sans && !four) lignes.push({ id: p.id, sku: p.sku, name: p.name, f: "", principal: false, ref: "", pa: null, codes: [], condit: null, ean }); continue; }
    if (sans) continue;
    for (const r of refs) lignes.push({ id: p.id, sku: p.sku, name: p.name, f: r.fournisseur, principal: r.fournisseur === principal, ref: r.ref, pa: r.paCents, codes: r.codes, condit: r.condit, ean });
  }
  const vues = lignes
    .filter((l) => !four || l.f === four)
    .filter((l) => !q || norm([l.sku ?? "", l.name, l.f, l.ref, l.ean, ...l.codes].join(" ")).includes(q))
    .slice(0, 2000);
  const tousFourn = [...new Set([...fournisseurs, ...lignes.map((l) => l.f).filter(Boolean)])].sort((a, b) => a.localeCompare(b, "fr"));
  return (
    <>
      <div className="row">
        <h1>Référencement</h1>
        <span className="spacer" />
        <Link className="btn" href="/app/achats/tarifs">Tarifs d&apos;achat par fournisseur</Link>
      </div>
      <form className="card row filtres" style={{ width: "fit-content", flexWrap: "nowrap" }}>
        <div className="field"><label htmlFor="fournisseur">Fournisseur</label><select id="fournisseur" name="fournisseur" defaultValue={four} style={{ maxWidth: "12rem" }}><option value="">Tous</option>{tousFourn.map((f) => <option key={f} value={f}>{f}</option>)}</select></div>
        <div className="field"><label htmlFor="q">Recherche</label><input id="q" name="q" defaultValue={sp.q ?? ""} placeholder="Article, réf. ou code-barres" style={{ width: "14rem" }} /></div>
        <label className="chk"><input type="checkbox" name="sans" value="1" defaultChecked={sans} /><span>Articles sans fournisseur</span></label>
        <button className="btn btn-primary">Afficher</button>
      </form>
      <ZoneAjustee>
        <table className="list">
          <thead><tr><th>Code article</th><th>Libellé</th><th>Code-barres principal</th><th>Fournisseur</th><th>Réf. fournisseur</th><th className="num">PA HT</th><th>Codes-barres du fournisseur</th><th className="num">Condit.</th><th /></tr></thead>
          <tbody>
            {vues.map((l, i) => (
              <tr key={l.id + "|" + l.f + "|" + i}>
                <td>{l.sku ?? ""}</td>
                <td>{l.name}</td>
                <td>{l.ean}</td>
                <td>{l.f ? <>{l.f}{l.principal && <span className="badge" style={{ marginLeft: ".3rem" }}>Principal</span>}</> : <span className="muted">—</span>}</td>
                <td>{l.ref}</td>
                <td className="num">{l.f ? eur(l.pa) : ""}</td>
                <td>{l.codes.join(" ")}</td>
                <td className="num">{l.condit ? l.condit.toLocaleString("fr-FR") : ""}</td>
                <td>{ecrire && <Link href={`/app/articles/fiche?id=${l.id}&tab=refs`}>Modifier</Link>}</td>
              </tr>
            ))}
            {vues.length === 0 && <tr><td colSpan={9} className="muted">Aucun article.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
