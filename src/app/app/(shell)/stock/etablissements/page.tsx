import Link from "next/link";
import { and, asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { depotsInfo, stockParDepot } from "@/lib/transferts";

/** Disponible par établissement et par dépôt (dépôt central, magasins), en lecture seule, avec demande de transfert. */
export default async function ParEtablissement({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireRight("gestion");
  const sp = await searchParams;
  const autres = d.action("stockAutres");
  const tous = depotsInfo(tenant.settings).filter((x) => !x.ferme);
  // « Mon » dépôt : celui choisi en haut de l'écran (par défaut le principal). Sans le droit, seulement celui-là.
  const mien = tous.find((x) => x.code === sp.mien) ?? tous.find((x) => x.principal) ?? tous[0];
  const visibles = autres ? tous.filter((x) => x.code === mien?.code || x.visible || d.gerant) : tous.filter((x) => x.code === mien?.code);
  const q = (sp.q ?? "").trim().toLowerCase();
  const prods = await db.query.products.findMany({
    where: and(eq(schema.products.tenantId, tenant.id), sql`${schema.products.stock} is not null`),
    columns: { id: true, name: true, sku: true, variant: true, costCents: true, parentId: true },
    orderBy: asc(schema.products.name),
  });
  const parents = new Set(prods.map((p) => p.parentId).filter(Boolean));
  const stocks = await stockParDepot(tenant.id, tenant.settings);
  const liste = prods
    .filter((p) => !parents.has(p.id))
    .map((p) => ({ ...p, dim: (p.variant?.values ?? []).join(" / "), s: stocks.get(p.id) ?? new Map<string, number>() }))
    .filter((p) => !q || [p.name, p.sku ?? "", p.dim].some((v) => v.toLowerCase().includes(q)))
    .filter((p) => sp.avec !== "1" || visibles.some((v) => v.code !== mien?.code && (p.s.get(v.code) ?? 0) > 0));
  const tot = (code: string) => liste.reduce((a, p) => a + Math.max(0, p.s.get(code) ?? 0), 0);
  const val = (code: string) => liste.reduce((a, p) => a + Math.max(0, p.s.get(code) ?? 0) * (p.costCents ?? 0), 0);
  const transit = liste.reduce((a, p) => a + (p.s.get("transit") ?? 0), 0);
  return (
    <>
      <div className="row">
        <h1>Disponible par établissement</h1>
        <span className="spacer" />
        <Link className="btn" href="/app/stock/transferts">Transferts</Link>
      </div>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Stock de chaque dépôt (dépôt central et magasins), en lecture seule. Le lien « Demander » prépare une demande de transfert vers ton dépôt.{!autres && " Ton profil ne permet pas de voir le stock des autres établissements."}</p>
      <form className="card ach-filtres" style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", alignItems: "flex-end", marginBottom: "1rem" }}>
        <div className="field" style={{ margin: 0 }}><label htmlFor="mien">Mon dépôt</label><select id="mien" name="mien" defaultValue={mien?.code}>{tous.map((x) => <option key={x.code} value={x.code}>{x.code} · {x.name} ({x.etabName})</option>)}</select></div>
        <div className="field" style={{ margin: 0, minWidth: 220 }}><label htmlFor="q">Article</label><input id="q" name="q" defaultValue={sp.q} placeholder="Code, nom, dimension…" /></div>
        {autres && <label className="chk" style={{ margin: 0 }}><input type="checkbox" name="avec" value="1" defaultChecked={sp.avec === "1"} /><span>Seulement ce qui est disponible ailleurs</span></label>}
        <button className="btn btn-primary">Afficher</button>
      </form>
      <div className="stats">
        {visibles.map((v) => (
          <div key={v.code} className="card stat"><div className="muted">{v.code} · {v.name}{v.central ? " (dépôt central)" : ""}</div><div className="value">{tot(v.code).toLocaleString("fr-FR")}</div><div className="muted" style={{ fontSize: ".8rem" }}>{v.etabName} · {euros(val(v.code))}</div></div>
        ))}
        {transit > 0 && <div className="card stat"><div className="muted">En transit</div><div className="value">{transit.toLocaleString("fr-FR")}</div></div>}
      </div>
      <div className="grille-scroll">
        <table className="list grille-saisie">
          <thead><tr><th>Code</th><th>Article</th><th>Dimension</th>{visibles.map((v) => <th key={v.code} className="num" title={`${v.name} (${v.etabName})`}>{v.code === mien?.code ? <b>{v.name} ★</b> : v.name}</th>)}<th className="num">Transit</th></tr></thead>
          <tbody>
            {liste.slice(0, 1000).map((p) => (
              <tr key={p.id}>
                <td>{p.sku ?? ""}</td>
                <td><Link href={`/app/stock/article?id=${p.id}`}>{p.name}</Link></td>
                <td>{p.dim}</td>
                {visibles.map((v) => {
                  const n = p.s.get(v.code) ?? 0;
                  return (
                    <td key={v.code} className="num" style={{ color: n < 0 ? "#dc2626" : n === 0 ? "#9ca3af" : undefined }}>
                      {n.toLocaleString("fr-FR")}
                      {v.code !== mien?.code && n > 0 && mien && <> <Link className="mini-lien" href={`/app/stock/transferts/fiche?de=${v.code}&vers=${mien.code}&article=${p.id}`} title={`Demander un transfert de ${v.name} vers ${mien.name}`}>Demander</Link></>}
                    </td>
                  );
                })}
                <td className="num muted">{p.s.get("transit") ? p.s.get("transit")!.toLocaleString("fr-FR") : ""}</td>
              </tr>
            ))}
            {!liste.length && <tr><td colSpan={visibles.length + 4} className="muted">Aucun article.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ fontSize: ".85rem" }}>Ventes et réceptions mouvementent le dépôt principal ({tous.find((x) => x.principal)?.name}) ; les autres dépôts sont alimentés par les transferts.</p>
    </>
  );
}
