import Link from "next/link";
import { eq, isNotNull, and } from "drizzle-orm";
import { db, schema } from "@/db";
import { euros } from "@/lib/money";
import { ZoneAjustee } from "@/components/ZoneAjustee";

const pad = (n: number) => String(n).padStart(5, "0");
const jj = (d: string) => d.split("-").reverse().join("/");
const pct = (x: number | null) => (x == null ? "—" : `${x.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`);

/** Gestion des revients par article : dernier et moyen, comparaison achat / PMP / vente et marge, historique des calculs. */
export default async function HistoriqueRevients({ tenantId, sp }: { tenantId: string; sp: Record<string, string | undefined> }) {
  const recs = await db.query.receptions.findMany({ where: and(eq(schema.receptions.tenantId, tenantId), isNotNull(schema.receptions.revient)), columns: { id: true, number: true, supplier: true, revient: true } });
  type Calc = { recId: string; ref: string; supplier: string; date: string; qty: number; pa: number; frais: number; eco: number; unit: number };
  const parArticle = new Map<string, Calc[]>();
  for (const r of recs) for (const l of r.revient?.lignes ?? []) {
    const a = parArticle.get(l.productId) ?? [];
    a.push({ recId: r.id, ref: `R${pad(r.number)}`, supplier: r.supplier, date: r.revient!.date, qty: l.qty, pa: l.paNetCents, frais: l.fraisCents, eco: l.ecoCents, unit: l.revientUnitCents });
    parArticle.set(l.productId, a);
  }
  const prods = parArticle.size ? await db.query.products.findMany({ where: eq(schema.products.tenantId, tenantId), columns: { id: true, name: true, sku: true, costCents: true, priceCents: true, vatRate: true, profile: true } }) : [];
  const pm = new Map(prods.filter((p) => parArticle.has(p.id)).map((p) => [p.id, p]));
  const q = (sp.q ?? "").trim().toLowerCase();

  if (sp.article && pm.has(sp.article)) {
    const p = pm.get(sp.article)!;
    const calcs = [...parArticle.get(p.id)!].sort((a, b) => b.date.localeCompare(a.date));
    return (
      <>
        <div className="row" style={{ marginBottom: ".4rem" }}>
          <b>{p.sku ? `${p.sku} · ` : ""}{p.name}</b><span className="spacer" />
          <Link className="btn btn-sm" href={`/app/articles/fiche?id=${p.id}`}>Fiche article</Link>
          <Link className="btn btn-sm" href="/app/achats/traitements?type=revient&vue=articles">Tous les articles</Link>
        </div>
        <ZoneAjustee>
          <table className="list grille-saisie">
            <thead><tr><th>Date du calcul</th><th>Réception</th><th>Fournisseur</th><th className="num">Qté</th><th className="num">PA HT net</th><th className="num">Frais / unité</th><th className="num">Éco</th><th className="num">Revient unitaire</th><th className="num">Écart / précédent</th><th /></tr></thead>
            <tbody>
              {calcs.map((c, i) => {
                const prec = calcs[i + 1];
                return (
                  <tr key={c.recId + i}>
                    <td>{jj(c.date)}</td><td>{c.ref}</td><td>{c.supplier}</td><td className="num">{c.qty.toLocaleString("fr-FR")}</td>
                    <td className="num">{euros(c.pa)}</td><td className="num">{euros(c.qty ? Math.round(c.frais / c.qty) : 0)}</td><td className="num">{c.eco ? euros(c.eco) : ""}</td>
                    <td className="num"><b>{euros(c.unit)}</b></td>
                    <td className="num">{prec ? pct(prec.unit ? ((c.unit - prec.unit) / prec.unit) * 100 : null) : ""}</td>
                    <td><Link href={`/app/achats/traitements?type=revient&reception=${c.recId}`}>Recalculer</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ZoneAjustee>
      </>
    );
  }

  const lignes = [...pm.values()].filter((p) => !q || p.name.toLowerCase().includes(q) || (p.sku ?? "").toLowerCase().includes(q)).map((p) => {
    const calcs = parArticle.get(p.id)!;
    const qte = calcs.reduce((a, c) => a + c.qty, 0);
    const moyen = qte ? Math.round(calcs.reduce((a, c) => a + c.unit * c.qty, 0) / qte) : 0;
    const dernier = [...calcs].sort((a, b) => b.date.localeCompare(a.date))[0];
    const pvHt = Math.round(p.priceCents / (1 + p.vatRate / 10000));
    const marge = pvHt - dernier.unit;
    const pmp = typeof p.profile.pmpCents === "number" ? p.profile.pmpCents : null;
    return { p, n: calcs.length, moyen, dernier, pvHt, marge, taux: pvHt ? (marge / pvHt) * 100 : null, coef: dernier.unit ? p.priceCents / dernier.unit : null, pmp };
  }).sort((a, b) => a.p.name.localeCompare(b.p.name, "fr"));
  return (
    <>
      <form className="row" style={{ gap: ".5rem", marginBottom: ".5rem" }}>
        <input type="hidden" name="type" value="revient" /><input type="hidden" name="vue" value="articles" />
        <input name="q" defaultValue={sp.q} placeholder="Code ou nom d'article" aria-label="Recherche" style={{ width: "16rem", height: 26, minHeight: 0 }} />
        <button className="btn btn-sm">Afficher</button>
      </form>
      <ZoneAjustee>
        <table className="list grille-saisie">
          <thead><tr><th>Code</th><th>Article</th><th className="num">PA HT</th><th className="num">PMP</th><th className="num">Dernier revient</th><th>Le</th><th className="num">Revient moyen</th><th className="num">Calculs</th><th className="num">PV HT</th><th className="num">Marge / revient</th><th className="num">Taux de marque</th><th className="num">Coef. TTC</th></tr></thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.p.id} className={l.marge < 0 ? "imp-err" : undefined}>
                <td>{l.p.sku ?? ""}</td>
                <td><Link href={`/app/achats/traitements?type=revient&vue=articles&article=${l.p.id}`}>{l.p.name}</Link></td>
                <td className="num">{l.p.costCents != null ? euros(l.p.costCents) : "—"}</td>
                <td className="num">{l.pmp != null ? euros(l.pmp) : "—"}</td>
                <td className="num"><b>{euros(l.dernier.unit)}</b></td><td>{jj(l.dernier.date)} · {l.dernier.ref}</td>
                <td className="num">{euros(l.moyen)}</td><td className="num">{l.n}</td>
                <td className="num">{euros(l.pvHt)}</td><td className="num">{euros(l.marge)}</td><td className="num">{pct(l.taux)}</td>
                <td className="num">{l.coef ? l.coef.toLocaleString("fr-FR", { maximumFractionDigits: 2 }) : "—"}</td>
              </tr>
            ))}
            {!lignes.length && <tr><td colSpan={12} className="muted">Aucun prix de revient calculé pour le moment.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
