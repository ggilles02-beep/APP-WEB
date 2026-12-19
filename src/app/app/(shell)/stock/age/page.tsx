import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { codesEtab } from "@/lib/stock-etab";
import { etablissementsFor } from "@/lib/societe";
import { ExportTableau } from "@/components/ExportTableau";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { ageStock, TRANCHES_AGE, type CleTranche } from "@/lib/age-stock";

const REGROUPEMENTS = { categorie: "Catégorie", famille: "Famille", rayon: "Rayon", fournisseur: "Fournisseur", article: "Article" } as const;
type Regroupement = keyof typeof REGROUPEMENTS;
const COLONNES: { cle: CleTranche; label: string }[] = [...TRANCHES_AGE.map((t) => ({ cle: t.cle as CleTranche, label: t.label })), { cle: "inconnu", label: "Inconnue" }];

export default async function AgeStock({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const par: Regroupement = sp.par && sp.par in REGROUPEMENTS ? (sp.par as Regroupement) : "categorie";
  const enValeur = sp.vue === "valeur";
  const etab = codesEtab(sp.etab, tenant.settings);
  const articles = await ageStock(tenant.id, new Date(), { etab, settings: tenant.settings });

  type G = { refs: number; qty: number; valeur: number; t: Partial<Record<CleTranche, number>>; sommeAge: number; qteDatee: number; derniere: Date | null };
  const groupes = new Map<string, G>();
  for (const a of articles) {
    const k = par === "categorie" ? a.category : par === "famille" ? a.famille : par === "rayon" ? a.rayon : par === "fournisseur" ? a.fournisseur : `${a.sku ? a.sku + " · " : ""}${a.name}`;
    const g = groupes.get(k) ?? { refs: 0, qty: 0, valeur: 0, t: {}, sommeAge: 0, qteDatee: 0, derniere: null };
    g.refs += 1; g.qty += a.qty; g.valeur += Math.round(a.qty * a.unitValo);
    for (const [c, q] of Object.entries(a.parTranche) as [CleTranche, number][]) g.t[c] = (g.t[c] ?? 0) + (enValeur ? Math.round(q * a.unitValo) : q);
    const datee = a.qty - (a.parTranche.inconnu ?? 0);
    if (a.ageMoyen != null) { g.sommeAge += a.ageMoyen * datee; g.qteDatee += datee; }
    if (a.derniereEntree && (!g.derniere || a.derniereEntree > g.derniere)) g.derniere = a.derniereEntree;
    groupes.set(k, g);
  }
  const lignes = [...groupes.entries()].sort((x, y) => x[0].localeCompare(y[0], "fr"));
  const tot: G = { refs: 0, qty: 0, valeur: 0, t: {}, sommeAge: 0, qteDatee: 0, derniere: null };
  for (const [, g] of lignes) {
    tot.refs += g.refs; tot.qty += g.qty; tot.valeur += g.valeur; tot.sommeAge += g.sommeAge; tot.qteDatee += g.qteDatee;
    for (const c of COLONNES) tot.t[c.cle] = (tot.t[c.cle] ?? 0) + (g.t[c.cle] ?? 0);
  }
  const nb = (v: number) => v.toLocaleString("fr-FR");
  const cell = (v: number | undefined) => (v ? (enValeur ? euros(v) : nb(v)) : "");
  const pct = (v: number | undefined, base: number) => (v && base ? `${Math.round((v / base) * 100)} %` : "");
  const base = enValeur ? tot.valeur : tot.qty;

  return (
    <>
      <h1>Âge du stock</h1>
      <form data-filtres className="card row filtres" method="get">
        {etablissementsFor(tenant.settings).etablissements.length > 1 && <ChoixEtablissements options={etablissementsFor(tenant.settings).etablissements} value={etab} />}
        <select name="par" defaultValue={par} aria-label="Regroupement">
          {(Object.keys(REGROUPEMENTS) as Regroupement[]).map((r) => <option key={r} value={r}>Par {REGROUPEMENTS[r].toLowerCase()}</option>)}
        </select>
        <select name="vue" defaultValue={enValeur ? "valeur" : "qte"} aria-label="Afficher">
          <option value="qte">En quantités</option>
          <option value="valeur">En valeur (prix de revient)</option>
        </select>
      </form>
      <ZoneAjustee>
        <ExportTableau cible="tbl-age" titre="Âge du stock" />
        <table className="list age-stock" id="tbl-age">
          <thead><tr>
            <th>{REGROUPEMENTS[par]}</th><th className="num">Articles</th><th className="num">Unités</th><th className="num">Valeur</th>
            {COLONNES.map((c) => <th key={c.cle} className="num">{c.label}</th>)}
            <th className="num">Âge moyen</th><th>Dern. entrée</th>
          </tr></thead>
          <tbody>
            {lignes.map(([k, g]) => (
              <tr key={k}>
                <td>{k}</td><td className="num">{g.refs}</td><td className="num">{nb(g.qty)}</td><td className="num">{euros(g.valeur)}</td>
                {COLONNES.map((c) => <td key={c.cle} className="num" data-tranche={c.cle}>{cell(g.t[c.cle])}</td>)}
                <td className="num">{g.qteDatee ? `${Math.round(g.sommeAge / g.qteDatee)} j` : ""}</td>
                <td>{g.derniere ? g.derniere.toLocaleDateString("fr-FR") : ""}</td>
              </tr>
            ))}
            {!lignes.length && <tr><td colSpan={COLONNES.length + 6} className="muted">Aucun article en stock.</td></tr>}
          </tbody>
          {lignes.length > 0 && (
            <tfoot><tr className="total">
              <td>Total</td><td className="num">{tot.refs}</td><td className="num">{nb(tot.qty)}</td><td className="num">{euros(tot.valeur)}</td>
              {COLONNES.map((c) => <td key={c.cle} className="num" data-total={c.cle}>{cell(tot.t[c.cle])}</td>)}
              <td className="num">{tot.qteDatee ? `${Math.round(tot.sommeAge / tot.qteDatee)} j` : ""}</td><td />
            </tr>
            <tr className="muted"><td>Part</td><td /><td /><td />
              {COLONNES.map((c) => <td key={c.cle} className="num">{pct(tot.t[c.cle], base)}</td>)}<td /><td />
            </tr></tfoot>
          )}
        </table>
      </ZoneAjustee>
    </>
  );
}
