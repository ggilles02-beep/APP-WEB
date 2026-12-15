import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq, ilike, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { depotsInfo, stockParDepot } from "@/lib/transferts";
import { etabTravail } from "@/lib/transferts-demande";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { dimInfos } from "@/lib/dimfiltre";
import { dimensionsFor } from "@/lib/societe";
import { lirePreference } from "@/app/app/preferences-actions";

/** Disponible article du magasin et du magasin central, pour les caisses : jamais de prix d'achat (aucune colonne de prix n'est lue ici). */
export default async function DisponibleMagasin({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireUser();
  if (!d.gerant && !d.action("demandeTransfert") && !d.action("stockAutres") && d.module("stock") === "aucun") redirect("/app?refus=1");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 60);
  const depots = depotsInfo(tenant.settings).filter((x) => !x.ferme);
  const mienEtab = etabTravail(tenant.settings, (await lirePreference("etablissement")) as string | null);
  const mien = depots.find((x) => x.etablissement === mienEtab && x.principal) ?? depots.find((x) => x.etablissement === mienEtab);
  const central = depots.find((x) => x.central) ?? depots.find((x) => x.principal);
  const colonnes = [mien, central && central.code !== mien?.code ? central : null].filter(Boolean) as typeof depots;
  const motif = `%${q.replace(/[%_\\]/g, "")}%`;
  const TAILLE = 200;
  const page = Math.max(1, Number(sp.page) || 1);
  const cond = and(eq(schema.products.tenantId, tenant.id), eq(schema.products.active, true), sql`${schema.products.stock} is not null`, ...(q ? [or(ilike(schema.products.name, motif), ilike(schema.products.sku, motif))!] : []));
  const [{ n: total }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.products).where(cond);
  const pages = Math.max(1, Math.ceil(total / TAILLE));
  const prods = await db.query.products.findMany({
    where: cond,
    columns: { id: true, name: true, sku: true, variant: true, parentId: true },
    orderBy: [asc(schema.products.name), asc(schema.products.sku)],
    limit: TAILLE,
    offset: (Math.min(page, pages) - 1) * TAILLE,
  });
  const dimInfo = prods.some((p) => p.variant?.values?.length) ? await dimInfos(tenant.id) : new Map<string, { dimVals: Record<number, string> }>();
  const noms = dimensionsFor(tenant.settings, tenant.metier).noms;
  const dimsUtilisees = [1, 2].filter((i) => prods.some((p) => dimInfo.get(p.id)?.dimVals[i]));
  const stocks = prods.length ? await stockParDepot(tenant.id, tenant.settings, prods.map((p) => p.id)) : new Map<string, Map<string, number>>();
  const peutDemander = d.gerant || d.action("demandeTransfert");
  const libelle = (x: (typeof depots)[number]) => (x.code === mien?.code ? "Mon magasin" : x.code === central?.code ? "Magasin central" : x.etabName);
  return (
    <>
      <h1>Disponible magasin et central</h1>
      <form data-filtres className="card row filtres" style={{ marginBottom: ".5rem", alignItems: "flex-end" }}>
        <div className="field" style={{ margin: 0, flex: "0 1 24rem" }}><label htmlFor="q">Article (code ou désignation)</label><input id="q" name="q" defaultValue={q} autoComplete="off" /></div>
        <button className="btn btn-primary">Chercher</button>
        <span className="spacer" />
        <span className="muted">{total.toLocaleString("fr-FR")} article{total > 1 ? "s" : ""}</span>
      </form>
      {!prods.length ? <p className="muted">Aucun article trouvé.</p> : (<>
      <ZoneAjustee>
        <table className="list an-liste">
          <thead><tr><th>Code</th><th>Désignation</th>{dimsUtilisees.map((i) => <th key={i}>{noms[i - 1]}</th>)}{colonnes.map((c) => <th key={c.code} className="num">{libelle(c)}</th>)}{peutDemander && <th />}</tr></thead>
          <tbody>
            {prods.map((p) => {
              const s = stocks.get(p.id);
              return (
                <tr key={p.id}>
                  <td>{p.sku}</td><td>{p.name}</td>
                  {dimsUtilisees.map((i) => <td key={i}>{dimInfo.get(p.id)?.dimVals[i] ?? ""}</td>)}
                  {colonnes.map((c) => { const v = s?.get(c.code) ?? 0; return <td key={c.code} className="num" style={v <= 0 ? { color: "#b91c1c" } : undefined}>{v}</td>; })}
                  {peutDemander && <td className="num"><Link className="btn btn-sm" href={`/app/stock/transferts/demande?article=${p.id}${central && central.code !== mien?.code ? `&de=${central.code}` : ""}`}>Demander</Link></td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </ZoneAjustee>
      {pages > 1 && (
        <div className="row" style={{ marginTop: ".4rem", justifyContent: "center", gap: ".6rem" }}>
          {page > 1 ? <Link className="btn btn-sm" href={`?${new URLSearchParams({ ...(q ? { q } : {}), page: String(page - 1) })}`}>‹ Précédent</Link> : <span className="btn btn-sm" aria-disabled style={{ opacity: .4 }}>‹ Précédent</span>}
          <span className="muted">Page {Math.min(page, pages)} sur {pages}</span>
          {page < pages ? <Link className="btn btn-sm" href={`?${new URLSearchParams({ ...(q ? { q } : {}), page: String(page + 1) })}`}>Suivant ›</Link> : <span className="btn btn-sm" aria-disabled style={{ opacity: .4 }}>Suivant ›</span>}
        </div>
      )}
      </>)}
    </>
  );
}
