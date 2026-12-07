import Link from "next/link";
import { redirect } from "next/navigation";
import { enVente } from "@/lib/articles";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { PRODUCT_TYPES, formatVat } from "@/lib/metiers";

export default async function ArticlesPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string }>;
}) {
  const { user, tenant } = await requireRight("gestion");
  const { edit } = await searchParams;
  // Ancienne adresse de modification : la fiche article a sa propre page.
  if (edit) redirect(edit === "new" ? "/app/articles/fiche" : `/app/articles/fiche?id=${encodeURIComponent(edit)}`);
  const settings = tenant.settings;
  const isManager = user.role === "gerant";

  const cats = await db.query.categories.findMany({
    where: eq(schema.categories.tenantId, tenant.id),
    orderBy: asc(schema.categories.position),
  });
  const prods = await db.query.products.findMany({
    where: eq(schema.products.tenantId, tenant.id),
    orderBy: asc(schema.products.name),
  });
  // Les déclinaisons sont regroupées sous leur référence (nombre et stock total).
  const kids = new Map<string, typeof prods>();
  for (const k of prods) if (k.parentId) kids.set(k.parentId, [...(kids.get(k.parentId) ?? []), k]);
  const refs = prods.filter((x) => !x.parentId);
  const catName = (id: string | null) => cats.find((c) => c.id === id)?.name ?? "—";

  return (
    <>
      <div className="row">
        <h1>Articles</h1>
        <span className="spacer" />
        {isManager && (
          <Link className="btn btn-primary" href="/app/articles/fiche">+ Nouvel article</Link>
        )}
      </div>

      <table className="list">
        <thead>
          <tr>
            <th>Code</th>
            <th>Article</th>
            <th>Catégorie</th>
            <th>Type</th>
            {settings.productFields.slice(0, 2).map((f) => <th key={f.key}>{f.label}</th>)}
            <th className="num">TVA</th>
            <th className="num">Prix TTC</th>
            {settings.modules.stock && <th className="num">Stock</th>}
          </tr>
        </thead>
        <tbody>
          {refs.map((p) => { const ks = (kids.get(p.id) ?? []).filter((k) => k.active); const st = ks.length ? ks.reduce((n, k) => n + (k.stock ?? 0), 0) : p.stock; return (
            <tr key={p.id} style={{ opacity: p.active && enVente(p.profile) ? 1 : 0.5 }}>
              <td className="muted">{p.sku ?? "—"}</td>
              <td>{isManager ? <Link href={`/app/articles/fiche?id=${p.id}`}>{p.name}</Link> : p.name}{ks.length > 0 && <span className="badge" style={{ marginLeft: ".4rem" }}>{ks.length} déclinaisons</span>}{!enVente(p.profile) && <small className="muted"> · hors vente</small>}</td>
              <td>{catName(p.categoryId)}</td>
              <td><span className="badge">{PRODUCT_TYPES[p.type as keyof typeof PRODUCT_TYPES] ?? p.type}</span></td>
              {settings.productFields.slice(0, 2).map((f) => <td key={f.key}>{String(p.attributes[f.key] ?? "")}</td>)}
              <td className="num">{formatVat(p.vatRate)}</td>
              <td className="num">{euros(p.priceCents)}{p.type === "poids" ? " /kg" : ""}</td>
              {settings.modules.stock && <td className="num">{st ?? "—"}</td>}
            </tr>
          ); })}
          {!refs.length && <tr><td colSpan={9} className="muted">Aucun article pour l&apos;instant.</td></tr>}
        </tbody>
      </table>

      {isManager && (
        <p className="muted" style={{ marginTop: "1.2rem" }}>
          Les catégories se créent et se modifient dans <a href="/app/parametres/categories">Paramètres &gt; Catégories</a>.
        </p>
      )}
    </>
  );
}
