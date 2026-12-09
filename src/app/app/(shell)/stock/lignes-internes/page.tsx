import Link from "next/link";
import { requireRight } from "@/lib/auth";
import { readFilters } from "@/lib/encaissements";
import { DEFAULT_ENTREES, DEFAULT_MARKDOWN } from "@/lib/metiers";
import { euros } from "@/lib/money";
import { lignesInternes, TRIS } from "@/lib/lignes-internes";

/** Lignes des mouvements internes : une ligne par article des mouvements exceptionnels, avec filtres, tri et export. */
export default async function LignesInternes({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const f = readFilters({ du: sp.du ?? new Date(Date.now() - 30 * 86400000).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" }), au: sp.au ?? new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" }) });
  const motifs = [...(tenant.settings.markdownReasons ?? DEFAULT_MARKDOWN), ...(tenant.settings.entryReasons ?? DEFAULT_ENTREES), "Écart de transfert"];
  const filtres = { from: f.from, to: f.to, type: sp.type, q: sp.q, motif: sp.motif, par: sp.par, tri: sp.tri, sens: sp.sens };
  const toutes = await lignesInternes(tenant.id, { from: f.from, to: f.to }, motifs);
  const rows = await lignesInternes(tenant.id, filtres, motifs);
  const users = [...new Set(toutes.map((l) => l.par).filter(Boolean))].sort();
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ du: f.from, au: f.to, type: sp.type, q: sp.q, motif: sp.motif, par: sp.par, tri: sp.tri, sens: sp.sens, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `?${p.toString()}`;
  };
  const triLien = (k: string, label: string, num = false) => {
    const actif = (sp.tri ?? "date") === k;
    const sens = actif && sp.sens !== "asc" ? "asc" : "desc";
    return <th className={num ? "num" : ""}><Link href={qs({ tri: k, sens })}>{label}{actif ? (sp.sens === "asc" ? " ▲" : " ▼") : ""}</Link></th>;
  };
  const sorties = rows.filter((l) => l.type === "sortie");
  const entrees = rows.filter((l) => l.type === "entree");
  return (
    <>
      <div className="row">
        <h1>Lignes des mouvements internes</h1>
        <span className="spacer" />
        <a className="btn" href={`/app/stock-lignes-export${qs({})}`}>⬇ Export CSV</a>
      </div>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Chaque article des <Link href="/app/stock/exceptionnels?liste=1">mouvements exceptionnels</Link> (casse, perte, vol, usage interne, entrée hors commande). Les ventes et réceptions sont dans <Link href="/app/stock/mouvements">Mouvements de stock</Link>.</p>
      <form className="card ach-filtres" style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", alignItems: "flex-end", marginBottom: "1rem" }}>
        <div className="field" style={{ margin: 0 }}><label htmlFor="du">Du</label><input id="du" name="du" type="date" defaultValue={f.from} /></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="au">Au</label><input id="au" name="au" type="date" defaultValue={f.to} /></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="type">Sens</label><select id="type" name="type" defaultValue={sp.type ?? ""}><option value="">Entrées et sorties</option><option value="sortie">Sorties</option><option value="entree">Entrées</option></select></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="motif">Motif</label><select id="motif" name="motif" defaultValue={sp.motif ?? ""}><option value="">Tous</option>{[...motifs, "Entrée"].filter((x, i, a) => a.indexOf(x) === i).map((x) => <option key={x} value={x}>{x}</option>)}</select></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="par">Utilisateur</label><select id="par" name="par" defaultValue={sp.par ?? ""}><option value="">Tous</option>{users.map((x) => <option key={x} value={x}>{x}</option>)}</select></div>
        <div className="field" style={{ margin: 0, minWidth: 200 }}><label htmlFor="q">Article</label><input id="q" name="q" defaultValue={sp.q} placeholder="N° de pièce, code, nom…" /></div>
        {sp.tri && <input type="hidden" name="tri" value={sp.tri} />}{sp.sens && <input type="hidden" name="sens" value={sp.sens} />}
        <button className="btn btn-primary">Afficher</button>
      </form>
      <div className="stats">
        <div className="card stat"><div className="muted">Lignes</div><div className="value">{rows.length}</div></div>
        <div className="card stat"><div className="muted">Quantité sortie</div><div className="value">{sorties.reduce((s, l) => s + l.quantite, 0).toLocaleString("fr-FR")}</div></div>
        <div className="card stat"><div className="muted">Quantité entrée</div><div className="value">{entrees.reduce((s, l) => s + l.quantite, 0).toLocaleString("fr-FR")}</div></div>
        <div className="card stat"><div className="muted">Valeur (prix d&apos;achat)</div><div className="value">{euros(rows.reduce((s, l) => s + l.valeurCents, 0))}</div></div>
      </div>
      <div className="grille-scroll">
        <table className="list grille-saisie">
          <thead><tr>{triLien("date", "Date")}<th>N°</th><th>Code</th>{triLien("article", "Article")}<th>Dimension</th><th>Sens</th>{triLien("quantite", "Quantité", true)}<th className="num">Stock après</th>{triLien("motif", "Motif")}<th>Établissement</th><th>Commentaire</th>{triLien("par", "Utilisateur")}</tr></thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.id}>
                <td>{l.date.toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                <td className="muted">{l.numero}</td>
                <td>{l.code}</td>
                <td><Link href={`/app/stock/article?id=${l.productId}`}>{l.article}</Link></td>
                <td>{l.dimension}</td>
                <td>{l.type === "sortie" ? "Sortie" : "Entrée"}</td>
                <td className="num" style={{ color: l.quantite < 0 ? "#dc2626" : "#059669", fontWeight: 600 }}>{l.quantite > 0 ? "+" : ""}{l.quantite.toLocaleString("fr-FR")}</td>
                <td className="num">{l.stockApres?.toLocaleString("fr-FR") ?? "—"}</td>
                <td>{l.motif}</td><td>{l.etablissement}</td><td>{l.commentaire}</td><td>{l.par}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={12} className="muted">Aucune ligne sur la période.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ fontSize: ".85rem" }}>Tri : clique sur l&apos;intitulé d&apos;une colonne ({Object.values(TRIS).join(", ")}).</p>
    </>
  );
}
