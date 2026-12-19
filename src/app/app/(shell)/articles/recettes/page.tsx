import Link from "next/link";
import { redirect } from "next/navigation";
import { requireRight } from "@/lib/auth";
import { chargerRecettes } from "@/lib/recettes";
import { ALLERGENE_LABEL } from "@/lib/recettes-calc";
import { enregistrerNouveauxCouts } from "./actions";

const eur = (c: number) => (c / 100).toFixed(2).replace(".", ",") + " €";

/** Fiches techniques : coût de revient par unité, prix de vente, marge, allergènes, et alerte quand un prix d'achat a changé le coût. */
export default async function FichesTechniques({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  if (!tenant.settings.modules.recettes) redirect("/app/articles");
  const { ok } = await searchParams;
  const r = await chargerRecettes(tenant.id);
  const lignes = r.prods.filter((p) => r.ficheDe.has(p.id)).map((p) => {
    const a = r.analyser(p.id)!, f = r.ficheDe.get(p.id)!;
    const ht = p.priceCents / (1 + p.vatRate / 10000);
    return { p, f, a, marge: ht > 0 ? (1 - a.cout.parUniteCents / ht) * 100 : null };
  }).sort((x, y) => x.p.name.localeCompare(y.p.name, "fr"));
  const alertes = lignes.filter((l) => l.a.ecartPct !== null && Math.abs(l.a.ecartPct) >= 1);
  return (
    <>
      <div className="row">
        <h1>Fiches techniques</h1>
        <span className="spacer" />
        <Link className="btn btn-primary" href="/app/articles/fiche">Nouvel article</Link>
      </div>
      {ok && <p className="ok">✅ Coûts de revient mis à jour.</p>}
      {alertes.length > 0 && (
        <form action={enregistrerNouveauxCouts} className="card rc-alerte-liste">
          <b>{alertes.length} fiche(s) ont un coût de revient différent de celui enregistré</b> (prix d&apos;achat des ingrédients modifiés).
          {ecrire && <button className="btn btn-sm btn-primary">Enregistrer les nouveaux coûts</button>}
        </form>
      )}
      <div className="card" style={{ padding: 0 }}>
        <table className="t">
          <thead><tr><th>Article</th><th>Rendement</th><th>Coût par unité</th><th>Écart</th><th>Prix TTC</th><th>Marge</th><th>Allergènes</th></tr></thead>
          <tbody>
            {lignes.map(({ p, f, a, marge }) => (
              <tr key={p.id}>
                <td><Link href={`/app/articles/fiche?id=${p.id}&tab=recette`}>{p.name}</Link></td>
                <td>{String(f.rendement).replace(".", ",")} {f.uniteRendement}</td>
                <td>{eur(a.cout.parUniteCents)}</td>
                <td style={{ color: a.ecartPct !== null && Math.abs(a.ecartPct) >= 1 ? "#c2410c" : undefined }}>{a.ecartPct === null ? "—" : `${a.ecartPct > 0 ? "+" : ""}${a.ecartPct.toFixed(1).replace(".", ",")} %`}</td>
                <td>{eur(p.priceCents)}</td>
                <td>{marge === null ? "—" : `${marge.toFixed(1).replace(".", ",")} %`}</td>
                <td>{a.allergenes.map((c) => ALLERGENE_LABEL[c]).join(", ") || "—"}</td>
              </tr>
            ))}
            {!lignes.length && <tr><td colSpan={7} className="muted">Aucune fiche technique. Ouvre un article, onglet Recette, ajoute ses ingrédients puis enregistre.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
