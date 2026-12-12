import Link from "next/link";
import { requireRight } from "@/lib/auth";
import { readFilters } from "@/lib/encaissements";
import { DEFAULT_ENTREES, DEFAULT_MARKDOWN } from "@/lib/metiers";
import { euros } from "@/lib/money";
import { articleRows } from "@/lib/recherche";
import { dimensionsFor } from "@/lib/societe";
import { colonnesArticle, cellulesArticle, colonnesInitiales } from "@/lib/stock-colonnes";
import { AFFICHAGES, estAffichage } from "@/lib/stock-generiques";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { ecrirePreference, lirePreference } from "@/app/app/preferences-actions";
import { lignesInternes, TRIS } from "@/lib/lignes-internes";

/** Lignes des mouvements internes : une ligne par article des mouvements exceptionnels, avec filtres, tri et export. */
export default async function LignesInternes({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const f = readFilters({ du: sp.du ?? new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" }), au: sp.au ?? new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" }) });
  const motifs = [...(tenant.settings.markdownReasons ?? DEFAULT_MARKDOWN), ...(tenant.settings.entryReasons ?? DEFAULT_ENTREES), "Écart de transfert"];
  const filtres = { from: f.from, to: f.to, type: sp.type, q: sp.q, motif: sp.motif, par: sp.par, tri: sp.tri, sens: sp.sens };
  const toutes = await lignesInternes(tenant.id, { from: f.from, to: f.to }, motifs);
  const rows = await lignesInternes(tenant.id, filtres, motifs);
  const users = [...new Set(toutes.map((l) => l.par).filter(Boolean))].sort();
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ du: f.from, au: f.to, type: sp.type, q: sp.q, motif: sp.motif, par: sp.par, tri: sp.tri, sens: sp.sens, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `?${p.toString()}`;
  };
  const triCol = (k: string, label: string, groupe: string, num = false): ColDef => {
    const actif = (sp.tri ?? "date") === k;
    const sens = actif && sp.sens !== "asc" ? "asc" : "desc";
    return { cle: k, label: `${label}${actif ? (sp.sens === "asc" ? " ▲" : " ▼") : ""}`, groupe, num, href: qs({ tri: k, sens }) };
  };
  const { rows: arts } = await articleRows(tenant.id, tenant.settings, tenant.metier);
  const art = new Map(arts.map((a) => [a.id, a]));
  const dims = dimensionsFor(tenant.settings, tenant.metier);
  const prefs = (await lirePreference("colonnes_tableaux")) as Record<string, string[]> | null;
  const aff = estAffichage(sp.aff) ? sp.aff : estAffichage(prefs?.["aff:tbl-lignes-internes"]?.[0]) ? (prefs!["aff:tbl-lignes-internes"][0] as (typeof AFFICHAGES)[number]["v"]) : "tous";
  if (estAffichage(sp.aff) && sp.aff !== prefs?.["aff:tbl-lignes-internes"]?.[0]) await ecrirePreference("colonnes_tableaux", { ...(prefs ?? {}), "aff:tbl-lignes-internes": [sp.aff] });
  // Les mouvements portent toujours sur un article précis : « Génériques seulement » regroupe les déclinaisons sous leur générique.
  const rowsAff = aff === "dimensionnes" ? rows.filter((l) => art.get(l.productId)?.parentId) : rows;
  const colonnes: ColDef[] = [
    triCol("date", "Date", "Mouvement"),
    { cle: "numero", label: "N°", groupe: "Mouvement" },
    ...colonnesArticle(tenant.settings, tenant.metier, ["name"]).map((c) => (c.cle === "code" ? c : c)),
    triCol("article", "Article", "Identification"),
    { cle: "dimension", label: "Dimension", groupe: "Dimensions" },
    { cle: "sens", label: "Sens", groupe: "Mouvement" },
    triCol("quantite", "Quantité", "Mouvement", true),
    { cle: "stockApres", label: "Stock après", groupe: "Mouvement", num: true },
    triCol("motif", "Motif", "Mouvement"),
    { cle: "etab", label: "Établissement", groupe: "Mouvement" },
    { cle: "commentaire", label: "Commentaire", groupe: "Mouvement" },
    triCol("par", "Utilisateur", "Mouvement"),
    { cle: "valeur", label: "Valeur PA", groupe: "Mouvement", num: true },
  ];
  const initial = await colonnesInitiales("tbl-lignes-internes", colonnes, ["date", "numero", "code", "date", "article", "dimension", "sens", "quantite", "stockApres", "motif", "etab", "commentaire", "par"].filter((c, i, a) => a.indexOf(c) === i));
  const lignes: LigneT[] = rowsAff.map((l) => {
    const pid = aff === "generiques" ? art.get(l.productId)?.parentId : null;
    const a = art.get(pid ?? l.productId);
    return { id: l.id, href: `/app/stock/article?id=${pid ?? l.productId}`, tons: { quantite: l.quantite < 0 ? "#dc2626" : "#059669" }, cells: {
      ...cellulesArticle(a, dims.nb, l.code), article: pid ? a?.name ?? l.article : l.article, date: l.date.toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }),
      numero: l.numero, dimension: pid ? "" : l.dimension, sens: l.type === "sortie" ? "Sortie" : "Entrée", quantite: `${l.quantite > 0 ? "+" : ""}${l.quantite.toLocaleString("fr-FR")}`,
      stockApres: l.stockApres?.toLocaleString("fr-FR") ?? "—", motif: l.motif, etab: l.etablissement, commentaire: l.commentaire, par: l.par, valeur: euros(l.valeurCents) } };
  });
  const sorties = rows.filter((l) => l.type === "sortie");
  const entrees = rows.filter((l) => l.type === "entree");
  return (
    <>
      <div className="row">
        <h1>Lignes des mouvements internes</h1>
        <span className="spacer" />
        <a className="btn" href={`/app/stock-lignes-export${qs({})}`}>⬇ Export CSV</a>
      </div>
      <form data-filtres className="card ach-filtres" style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", alignItems: "flex-end", marginBottom: "1rem" }}>
        <div className="field" style={{ margin: 0 }}><label htmlFor="du">Du</label><input id="du" name="du" type="date" defaultValue={f.from} /></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="au">Au</label><input id="au" name="au" type="date" defaultValue={f.to} /></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="type">Sens</label><select id="type" name="type" defaultValue={sp.type ?? ""}><option value="">Entrées et sorties</option><option value="sortie">Sorties</option><option value="entree">Entrées</option></select></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="motif">Motif</label><select id="motif" name="motif" defaultValue={sp.motif ?? ""}><option value="">Tous</option>{[...motifs, "Entrée"].filter((x, i, a) => a.indexOf(x) === i).map((x) => <option key={x} value={x}>{x}</option>)}</select></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="par">Utilisateur</label><select id="par" name="par" defaultValue={sp.par ?? ""}><option value="">Tous</option>{users.map((x) => <option key={x} value={x}>{x}</option>)}</select></div>
        <div className="field" style={{ margin: 0, minWidth: 200 }}><label htmlFor="q">Article</label><input id="q" name="q" defaultValue={sp.q} placeholder="N° de pièce, code, nom…" /></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="aff">Affichage</label><select id="aff" name="aff" defaultValue={aff}>{AFFICHAGES.map((x) => <option key={x.v} value={x.v}>{x.label}</option>)}</select></div>
        {sp.tri && <input type="hidden" name="tri" value={sp.tri} />}{sp.sens && <input type="hidden" name="sens" value={sp.sens} />}
      </form>
      <div className="stats">
        <div className="card stat"><div className="muted">Lignes</div><div className="value">{rows.length}</div></div>
        <div className="card stat"><div className="muted">Quantité sortie</div><div className="value">{sorties.reduce((s, l) => s + l.quantite, 0).toLocaleString("fr-FR")}</div></div>
        <div className="card stat"><div className="muted">Quantité entrée</div><div className="value">{entrees.reduce((s, l) => s + l.quantite, 0).toLocaleString("fr-FR")}</div></div>
        <div className="card stat"><div className="muted">Valeur (prix d&apos;achat)</div><div className="value">{euros(rows.reduce((s, l) => s + l.valeurCents, 0))}</div></div>
      </div>
      <ZoneAjustee>
        <TableauColonnes tableId="tbl-lignes-internes" colonnes={colonnes} lignes={lignes} initial={initial} lienCle="article" titre="Lignes mouvements internes" vide="Aucune ligne sur la période." />
      </ZoneAjustee>
    </>
  );
}
