import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { codesEtab } from "@/lib/stock-etab";
import { etablissementsFor } from "@/lib/societe";
import { ExportTableau } from "@/components/ExportTableau";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { METHODES_COURTES, METHODES_VALO, estMethodeValo, valorisationArticles, type MethodeValo } from "@/lib/valorisation";

const REGROUPEMENTS = { categorie: "Catégorie", famille: "Famille", rayon: "Rayon", fournisseur: "Fournisseur", article: "Article" } as const;
type Regroupement = keyof typeof REGROUPEMENTS;

export default async function Valorisation({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const methode: MethodeValo = estMethodeValo(sp.methode) ? sp.methode : "pr";
  const par: Regroupement = sp.par && sp.par in REGROUPEMENTS ? (sp.par as Regroupement) : "categorie";
  const etab = codesEtab(sp.etab, tenant.settings);
  const articles = (await valorisationArticles(tenant.id, { etab, settings: tenant.settings })).filter((a) => a.qty > 0);

  /** Prix unitaire retenu : la méthode, sinon le PA de la fiche (repli), sinon rien. */
  const prix = (a: (typeof articles)[number], m: MethodeValo) => {
    const u = a.unit[m];
    if (u != null) return { u, repli: false, manque: false };
    if (a.fiche != null) return { u: a.fiche, repli: true, manque: false };
    return { u: 0, repli: false, manque: true };
  };

  const totaux = Object.fromEntries(
    (Object.keys(METHODES_VALO) as MethodeValo[]).map((m) => [m, articles.reduce((s, a) => s + Math.round(a.qty * prix(a, m).u), 0)]),
  ) as Record<MethodeValo, number>;

  const groupes = new Map<string, { refs: number; qty: number; valeur: number; vente: number; repli: number; manque: number }>();
  for (const a of articles) {
    const k = par === "categorie" ? a.category : par === "famille" ? a.famille : par === "rayon" ? a.rayon : par === "fournisseur" ? a.fournisseur : `${a.sku ? a.sku + " · " : ""}${a.name}`;
    const g = groupes.get(k) ?? { refs: 0, qty: 0, valeur: 0, vente: 0, repli: 0, manque: 0 };
    const p = prix(a, methode);
    g.refs += 1; g.qty += a.qty;
    g.valeur += Math.round(a.qty * p.u);
    g.vente += Math.round(a.qty * (a.unit.ht ?? 0));
    if (p.repli) g.repli += 1;
    if (p.manque) g.manque += 1;
    groupes.set(k, g);
  }
  const lignes = [...groupes.entries()].sort((x, y) => x[0].localeCompare(y[0], "fr"));
  const t = lignes.reduce((s, [, g]) => ({ refs: s.refs + g.refs, qty: s.qty + g.qty, valeur: s.valeur + g.valeur, vente: s.vente + g.vente, repli: s.repli + g.repli, manque: s.manque + g.manque }), { refs: 0, qty: 0, valeur: 0, vente: 0, repli: 0, manque: 0 });
  const nb = (v: number) => v.toLocaleString("fr-FR");

  return (
    <>
      <h1>Valorisation du stock</h1>
      <form data-filtres className="card row filtres" method="get">
        {etablissementsFor(tenant.settings).etablissements.length > 1 && <ChoixEtablissements options={etablissementsFor(tenant.settings).etablissements} value={etab} />}
        <select name="methode" defaultValue={methode} aria-label="Méthode">
          {(Object.keys(METHODES_VALO) as MethodeValo[]).map((m) => <option key={m} value={m}>{METHODES_VALO[m]}</option>)}
        </select>
        <select name="par" defaultValue={par} aria-label="Regroupement">
          {(Object.keys(REGROUPEMENTS) as Regroupement[]).map((r) => <option key={r} value={r}>Par {REGROUPEMENTS[r].toLowerCase()}</option>)}
        </select>
      </form>
      <table className="list valo-methodes">
        <thead><tr>{(Object.keys(METHODES_VALO) as MethodeValo[]).map((m) => <th key={m} className="num" title={METHODES_VALO[m]}>{m === methode ? <strong>{METHODES_COURTES[m]}</strong> : <a href={`?methode=${m}&par=${par}`}>{METHODES_COURTES[m]}</a>}</th>)}</tr></thead>
        <tbody><tr>{(Object.keys(METHODES_VALO) as MethodeValo[]).map((m) => <td key={m} className="num" data-methode={m}>{euros(totaux[m])}</td>)}</tr></tbody>
      </table>
      <ZoneAjustee>
        <ExportTableau cible="tbl-valorisation" titre="Valorisation" />
        <table className="list" id="tbl-valorisation">
          <thead><tr>
            <th>{REGROUPEMENTS[par]}</th><th className="num">Articles</th><th className="num">Unités</th>
            <th className="num">Valeur ({METHODES_VALO[methode].toLowerCase()})</th><th className="num">Valeur vente HT</th><th className="num">Marge</th>
            <th className="num" title="Articles sans valeur pour cette méthode : leur prix d'achat de la fiche est repris">Valorisés au PA</th>
            <th className="num" title="Articles sans aucun prix">Sans prix</th>
          </tr></thead>
          <tbody>
            {lignes.map(([k, g]) => (
              <tr key={k}>
                <td>{k}</td><td className="num">{g.refs}</td><td className="num">{nb(g.qty)}</td>
                <td className="num">{euros(g.valeur)}</td><td className="num">{euros(g.vente)}</td><td className="num">{euros(g.vente - g.valeur)}</td>
                <td className="num">{g.repli || ""}</td><td className="num">{g.manque || ""}</td>
              </tr>
            ))}
            {!lignes.length && <tr><td colSpan={8} className="muted">Aucun article en stock.</td></tr>}
          </tbody>
          {lignes.length > 0 && (
            <tfoot><tr className="total">
              <td>Total</td><td className="num">{t.refs}</td><td className="num">{nb(t.qty)}</td>
              <td className="num" id="valo-total">{euros(t.valeur)}</td><td className="num">{euros(t.vente)}</td><td className="num">{euros(t.vente - t.valeur)}</td>
              <td className="num">{t.repli || ""}</td><td className="num">{t.manque || ""}</td>
            </tr></tfoot>
          )}
        </table>
      </ZoneAjustee>
    </>
  );
}
