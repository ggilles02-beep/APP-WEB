import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { fournisseurDe, knownSuppliers, tarifsDe } from "@/lib/achats";
import { enregistrerTarifs } from "../actions";

type SP = { fournisseur?: string; q?: string; tous?: string; ok?: string; err?: string };
const eur = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));

/** Tarifs d'achat par fournisseur : référence fournisseur et prix d'achat de chaque article. */
export default async function TarifsAchat({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const suppliers = await knownSuppliers(tenant.id);
  const four = sp.fournisseur ?? "";
  let rows: (typeof schema.products.$inferSelect)[] = [];
  const dernier = new Map<string, number>();
  if (four) {
    const all = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), eq(schema.products.active, true)), orderBy: asc(schema.products.name) });
    const parents = new Set(all.map((p) => p.parentId).filter(Boolean));
    const q = (sp.q ?? "").toLowerCase();
    rows = all.filter((p) => !parents.has(p.id) && (sp.tous === "1" || fournisseurDe(p.profile) === four || tarifsDe(p.profile)[four]) && (!q || p.name.toLowerCase().includes(q) || (p.sku ?? "").toLowerCase().includes(q))).slice(0, 500);
    const recs = await db.query.receptions.findMany({ where: and(eq(schema.receptions.tenantId, tenant.id), eq(schema.receptions.supplier, four)), orderBy: asc(schema.receptions.createdAt) });
    for (const r of recs) for (const l of r.lines) if (l.unitCostCents != null) dernier.set(l.productId, l.unitCostCents);
  }
  return (
    <>
      <h1>Tarifs d&apos;achat par fournisseur</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Un même article peut avoir un prix d&apos;achat et une référence propres à chaque fournisseur. Ce tarif est repris quand on génère les commandes de ce fournisseur.</p>
      {sp.ok && <p className="ok">✅ {sp.ok} article(s) mis à jour</p>}
      {sp.err === "fournisseur" && <p className="error">Choisis un fournisseur.</p>}
      <form className="card row ach-filtres" style={{ alignItems: "flex-end", marginBottom: "1rem" }}>
        <div className="field"><label htmlFor="t-four">Fournisseur</label>
          <select id="t-four" name="fournisseur" defaultValue={four} required><option value="">Choisir…</option>{suppliers.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div className="field"><label htmlFor="t-q">Article ou code</label><input id="t-q" name="q" defaultValue={sp.q ?? ""} /></div>
        <label className="chk"><input type="checkbox" name="tous" value="1" defaultChecked={sp.tous === "1"} /><span>Tous les articles (pas seulement ceux de ce fournisseur)</span></label>
        <button className="btn">Afficher</button>
      </form>
      {!suppliers.length && <p className="muted">Aucun fournisseur : crée-les dans <Link href="/app/parametres/societe/fournisseurs">le fichier fournisseurs</Link>.</p>}
      {four && (
        <form action={enregistrerTarifs}>
          <input type="hidden" name="fournisseur" value={four} />
          <table className="list an-liste">
            <thead><tr><th>Code</th><th>Article</th><th>Fournisseur principal</th><th>Réf. fournisseur</th><th className="num">Prix d&apos;achat HT ({four})</th><th className="num">Dernier prix reçu</th><th className="num">Prix d&apos;achat fiche</th><th className="num">Prix de vente TTC</th></tr></thead>
            <tbody>
              {rows.map((p) => {
                const t = tarifsDe(p.profile)[four];
                return (
                  <tr key={p.id}>
                    <td><input type="hidden" name="pid" value={p.id} />{p.sku ?? "—"}</td>
                    <td><Link href={`/app/articles/fiche?id=${p.id}`}>{p.name}</Link></td>
                    <td>{fournisseurDe(p.profile) || "—"}</td>
                    <td><input name={`ref_${p.id}`} defaultValue={t?.ref ?? ""} className="qty-in" style={{ width: "8rem" }} aria-label={`Référence fournisseur : ${p.name}`} disabled={!ecrire} /></td>
                    <td className="num"><input name={`pa_${p.id}`} inputMode="decimal" defaultValue={eur(t?.paCents)} placeholder={eur(p.costCents)} className="qty-in" aria-label={`Prix d'achat : ${p.name}`} disabled={!ecrire} /></td>
                    <td className="num">{dernier.has(p.id) ? euros(dernier.get(p.id)!) : "—"}</td>
                    <td className="num">{p.costCents != null ? euros(p.costCents) : "—"}</td>
                    <td className="num">{euros(p.priceCents)}</td>
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={8} className="muted">Aucun article pour ce fournisseur. Coche « Tous les articles » pour en ajouter.</td></tr>}
            </tbody>
          </table>
          {rows.length > 0 && ecrire && (
            <div className="card row" style={{ marginTop: "1rem", alignItems: "center" }}>
              <label className="chk"><input type="checkbox" name="majFiche" /><span>Reporter sur le prix d&apos;achat de la fiche quand {four} est le fournisseur principal</span></label>
              <button className="btn btn-primary">Enregistrer les tarifs</button>
            </div>
          )}
        </form>
      )}
    </>
  );
}
