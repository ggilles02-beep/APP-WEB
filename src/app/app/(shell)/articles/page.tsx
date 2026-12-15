import Link from "next/link";
import { redirect } from "next/navigation";
import { articleRows } from "@/lib/recherche";
import { ArticleSearch } from "@/components/ArticleSearch";
import { requireRight } from "@/lib/auth";
import type { ColDef } from "@/components/TableauColonnes";
import { colonnesArticle, colonnesInitiales } from "@/lib/stock-colonnes";

export default async function ArticlesPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string }>;
}) {
  const { tenant, ecrire } = await requireRight("gestion");
  const { edit } = await searchParams;
  // Ancienne adresse de modification : la fiche article a sa propre page.
  if (edit) redirect(edit === "new" ? "/app/articles/fiche" : `/app/articles/fiche?id=${encodeURIComponent(edit)}`);
  const settings = tenant.settings;
  const isManager = ecrire;

  const { rows, conf } = await articleRows(tenant.id, settings, tenant.metier);

  // Colonnes à choisir, déplacer et ajuster, comme sur les écrans de Stock (choix mémorisé par utilisateur).
  const g = "Prix et stock";
  const colonnes: ColDef[] = [
    ...colonnesArticle(settings, tenant.metier),
    { cle: "pv", label: "Prix TTC", groupe: g, num: true }, { cle: "cout", label: "Prix d'achat", groupe: g, num: true }, { cle: "revient", label: "Prix de revient", groupe: g, num: true },
    { cle: "tva", label: "TVA", groupe: g, num: true }, ...(settings.modules.stock ? [{ cle: "stock", label: "Stock", groupe: g, num: true }, { cle: "seuil", label: "Seuil d'alerte", groupe: g, num: true }] : []),
    { cle: "nature", label: "Nature", groupe: "Fiche" }, { cle: "division", label: "Division commerciale", groupe: "Fiche" }, { cle: "origine", label: "Origine", groupe: "Fiche" }, { cle: "tarif", label: "Tarif", groupe: "Fiche" },
    { cle: "motsCles", label: "Mots-clés", groupe: "Fiche" }, { cle: "cree", label: "Créé le", groupe: "Fiche" }, { cle: "modifie", label: "Modifié le", groupe: "Fiche" },
  ];
  const initialCols = await colonnesInitiales("tbl-articles", colonnes, ["code", "name", "ean", "rayon", "famille", "marque", "pv", ...(settings.modules.stock ? ["stock"] : [])]);

  return (
    <>
      <div className="row">
        <h1>Articles</h1>
        <span className="spacer" />
        {isManager && (
          <Link className="btn btn-primary" href="/app/articles/fiche">+ Nouvel article</Link>
        )}
      </div>

      <ArticleSearch rows={rows} conf={conf} mode="gestion" showStock={settings.modules.stock} colonnes={colonnes} initialCols={initialCols} />

      {isManager && (
        <p className="muted" style={{ marginTop: "1.2rem" }}>
          Les catégories se créent et se modifient dans <a href="/app/parametres/categories">Paramètres &gt; Catégories</a>.
        </p>
      )}
    </>
  );
}
