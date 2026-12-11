import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { joinValue } from "@/lib/valeurs";
import { estSousFamille, listesArticlesItems, sousFamillesFor, type ListeArticleKey } from "@/lib/societe";
import { ValuesTable } from "@/components/ValuesTable";
import { enregistrerListeArticle, enregistrerSousFamilles } from "../actions";
import { SousFamilles } from "./SousFamilles";

const TITRES: Record<string, string> = { rayons: "Rayons", familles: "Familles", "sous-familles": "Sous-familles", saisons: "Saisons" };
const CHAMP: Record<string, string> = { rayons: "rayon", familles: "famille", saisons: "saison" };

/** Paramètres › Articles : rayons, familles, sous-familles et saisons proposés dans la fiche article. */
export default async function ListeParamArticles({ params, searchParams }: { params: Promise<{ liste: string }>; searchParams: Promise<{ ok?: string }> }) {
  const { liste } = await params;
  if (!TITRES[liste]) notFound();
  const { tenant, ecrire } = await requireManager();
  const { ok } = await searchParams;
  const s = tenant.settings;
  const prods = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), columns: { profile: true, parentId: true } });
  const items = listesArticlesItems(s);
  const entete = (
    <>
      <div className="row"><h1>{TITRES[liste]}</h1></div>
      {ok && <p className="ok">✅ Enregistré</p>}
    </>
  );

  if (liste === "sous-familles") {
    const familles = items.familles;
    const sf = sousFamillesFor(s);
    const meres = prods.filter((p) => !p.parentId);
    return (
      <>
        {entete}
        {familles.length ? (
          <form action={enregistrerSousFamilles} className="pa-liste">
            <SousFamilles
              familles={familles.map((f) => ({ label: f.label, value: joinValue(f), active: f.active }))}
              initial={sf.map((x) => ({ ...x, n: meres.filter((p) => estSousFamille(p.profile, x, familles)).length }))}
              ecrire={ecrire}
            />
          </form>
        ) : (
          <p className="muted">Aucune famille. <Link href="/app/parametres/articles/familles">Créer les familles</Link></p>
        )}
      </>
    );
  }

  const k = liste as ListeArticleKey;
  const champ = CHAMP[k];
  const counts: Record<string, number> = {};
  const used = new Set<string>();
  for (const p of prods) {
    const v = p.profile[champ];
    if (typeof v !== "string" || !v) continue;
    used.add(v);
    if (!p.parentId) counts[v] = (counts[v] ?? 0) + 1;
  }
  // Une famille qui a des sous-familles ne se supprime pas et garde son libellé (lien des sous-familles).
  if (k === "familles") for (const x of sousFamillesFor(s)) used.add(x.famille);
  return (
    <>
      {entete}
      <form action={enregistrerListeArticle} className="pa-liste">
        <input type="hidden" name="liste" value={k} />
        <ValuesTable name={k} initial={items[k]} used={[...used]} counts={counts} />
        {ecrire && <div><button className="btn btn-primary">Enregistrer</button></div>}
      </form>
    </>
  );
}
