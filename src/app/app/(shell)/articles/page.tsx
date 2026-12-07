import Link from "next/link";
import { redirect } from "next/navigation";
import { articleRows } from "@/lib/recherche";
import { ArticleSearch } from "@/components/ArticleSearch";
import { requireRight } from "@/lib/auth";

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

  const { rows, conf } = await articleRows(tenant.id, settings, tenant.metier);

  return (
    <>
      <div className="row">
        <h1>Articles</h1>
        <span className="spacer" />
        {isManager && (
          <Link className="btn btn-primary" href="/app/articles/fiche">+ Nouvel article</Link>
        )}
      </div>

      <ArticleSearch rows={rows} conf={conf} mode="gestion" showStock={settings.modules.stock} />

      {isManager && (
        <p className="muted" style={{ marginTop: "1.2rem" }}>
          Les catégories se créent et se modifient dans <a href="/app/parametres/categories">Paramètres &gt; Catégories</a>.
        </p>
      )}
    </>
  );
}
