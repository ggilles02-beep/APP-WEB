import { FUSEAU } from "@/lib/fuseau";
import { RechercheAssistee } from "@/components/RechercheAssistee";
import { contient } from "@/lib/recherche-texte";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { articleRows } from "@/lib/recherche";
import { dimensionsFor } from "@/lib/societe";
import { depotsInfo, stockParDepot } from "@/lib/transferts";
import { dimCritFrom, dimInfos, dimOptions, hasDimCrit, matchDims } from "@/lib/dimfiltre";
import { colonnesArticle, cellulesArticle, colonnesInitiales, dimsUtiles } from "@/lib/stock-colonnes";
import { composer, lireSelAff } from "@/lib/stock-generiques";
import { ChoixAffichage } from "@/components/ChoixAffichage";
import { DimSelects } from "@/components/DimSelects";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { ecrirePreference, lirePreference } from "@/app/app/preferences-actions";
import { METHODES_VALO, estMethodeValo, valorisationArticles, type MethodeValo } from "@/lib/valorisation";

const ETATS = [
  { v: "date", label: "Stock à date" },
  { v: "etab", label: "Stock par établissement et dépôt" },
  { v: "valo", label: "Valorisation" },
  { v: "sansmvt", label: "Articles sans mouvement" },
  { v: "rupture", label: "Ruptures et sous-seuil" },
] as const;
type Etat = (typeof ETATS)[number]["v"];
const qt = (n: number) => n.toLocaleString("fr-FR");

/** Stock › Éditions (GYL 12 déc.) : états du stock, avec filtres, colonnes au choix, impression et Excel. L'âge du stock garde sa page. */
export default async function EditionsStock({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const etat: Etat = ETATS.some((e) => e.v === sp.etat) ? (sp.etat as Etat) : "date";
  const aujourdhui = new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU });
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : aujourdhui;
  const jours = Math.max(1, Number(sp.jours) || 90);
  const s = tenant.settings;
  const dims = dimensionsFor(s, tenant.metier);
  const dc = dimCritFrom(sp);
  const { rows: arts } = await articleRows(tenant.id, s, tenant.metier);
  const parents = new Set(arts.map((a) => a.parentId).filter(Boolean));
  let feuilles = arts.filter((a) => !parents.has(a.id) && a.stock != null);
  if (hasDimCrit(dc)) { const di = await dimInfos(tenant.id); feuilles = feuilles.filter((a) => matchDims(di.get(a.id), dc)); }
  const familles = [...new Set(arts.map((a) => a.famille).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  const fournisseurs = [...new Set(arts.map((a) => a.fournisseur).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  if (sp.famille) feuilles = feuilles.filter((a) => a.famille === sp.famille);
  if (sp.fournisseur) feuilles = feuilles.filter((a) => contient(a.fournisseur, sp.fournisseur ?? ""));
  const depots = depotsInfo(s).filter((d) => !d.ferme);
  const etabs = [...new Map(depots.map((d) => [d.etablissement, d.etabName])).entries()];
  const depotsVoulus = depots.filter((d) => (!sp.etab || d.etablissement === sp.etab) && (!sp.depot || d.code === sp.depot));

  // Affichage génériques / dimensionnés, mémorisé.
  const prefs = (await lirePreference("colonnes_tableaux")) as Record<string, string[]> | null;
  const cleAff = "aff:tbl-editions-stock";
  const { sel: choix, aChange, valeurs: affVals } = lireSelAff(sp, prefs?.[cleAff]);
  if (aChange && JSON.stringify(affVals) !== JSON.stringify(prefs?.[cleAff])) await ecrirePreference("colonnes_tableaux", { ...(prefs ?? {}), [cleAff]: affVals });
  feuilles = feuilles.filter((a) => (a.parentId ? choix.dimensionnes || choix.generiques : choix.simples));

  // Stock à la date : dernier stock après mouvement ≤ fin du jour ; sans mouvement avant, stock après le 1er mouvement moins sa quantité ; sans mouvement, stock actuel.
  const stockADate = new Map<string, number>();
  if (etat === "date" || etat === "sansmvt") {
    const fin = new Date(`${date}T23:59:59.999+01:00`);
    const mv = await db.select({ id: schema.stockMovements.productId, apres: schema.stockMovements.stockAfter, q: schema.stockMovements.quantity, le: schema.stockMovements.createdAt })
      .from(schema.stockMovements).where(eq(schema.stockMovements.tenantId, tenant.id)).orderBy(asc(schema.stockMovements.createdAt));
    const dernier = new Map<string, { apres: number | null }>(), premier = new Map<string, { apres: number | null; q: number }>();
    const dateMvt = new Map<string, Date>();
    for (const m of mv) {
      if (!premier.has(m.id)) premier.set(m.id, { apres: m.apres, q: m.q });
      if (m.le <= fin) dernier.set(m.id, { apres: m.apres });
      dateMvt.set(m.id, m.le);
    }
    for (const a of feuilles) {
      const d = dernier.get(a.id), p = premier.get(a.id);
      stockADate.set(a.id, d?.apres != null ? d.apres : p && p.apres != null ? p.apres - p.q : a.stock ?? 0);
    }
    if (etat === "sansmvt") for (const [id, le] of dateMvt) stockADate.set(`mvt:${id}`, le.getTime());
  }
  const parDepot = etat === "etab" ? await stockParDepot(tenant.id, s, feuilles.map((a) => a.id)) : new Map<string, Map<string, number>>();
  const limite = Date.now() - jours * 86400000;

  type A = (typeof feuilles)[number];
  // Base de prix choisie (revient, achat, derniers, pondérés) ; pour « Stock à date », prix tels qu'ils étaient à cette date (historique).
  const BASES: MethodeValo[] = ["pr", "pa", "dernierPa", "dernierPr", "prmp", "dernierPrmp"];
  const base: MethodeValo = estMethodeValo(sp.base) && BASES.includes(sp.base) ? sp.base : "pa";
  const valoPrix = etat === "date" || etat === "valo" || etat === "sansmvt" ? new Map((await valorisationArticles(tenant.id, { date: etat === "date" ? date : undefined })).map((v) => [v.id, v])) : new Map<string, Awaited<ReturnType<typeof valorisationArticles>>[number]>();
  const repli = new Set<string>(), reconst = new Set<string>();
  const prix = (a: A) => {
    const u = valoPrix.get(a.id);
    if (u?.reconstitue) reconst.add(a.id);
    const v = u?.unit[base];
    if (v != null) return v;
    repli.add(a.id);
    return u?.fiche ?? a.costCents ?? 0;
  };
  const cout = prix;
  let colonnes: ColDef[] = [...colonnesArticle(s, tenant.metier)];
  let defaut: string[] = ["code", "ean", "name"];
  const cell = (a: A, extra: Record<string, string>) => ({ ...cellulesArticle(a, dims.nb), ...extra });
  let sel: A[] = feuilles;
  const valeurs = new Map<string, Record<string, string>>();
  let pied: Record<string, string> | undefined;
  if (etat === "date") {
    colonnes.push({ cle: "stock", label: `Stock au ${date.split("-").reverse().join("/")}`, groupe: "Stock", num: true }, { cle: "pa", label: METHODES_VALO[base], groupe: "Prix et valeurs", num: true }, { cle: "val", label: "Valeur (achat)", groupe: "Prix et valeurs", num: true });
    defaut = [...defaut, "stock", "pa", "val"];
    let tq = 0, tv = 0;
    for (const a of sel) { const q = stockADate.get(a.id) ?? 0; tq += q; tv += Math.max(0, q) * cout(a); valeurs.set(a.id, { stock: qt(q), pa: euros(prix(a)), val: euros(Math.round(Math.max(0, q) * cout(a))) }); }
    pied = { name: "Total", stock: qt(tq), val: euros(Math.round(tv)) };
  } else if (etat === "etab") {
    colonnes.push(...depotsVoulus.map((d) => ({ cle: `dep:${d.code}`, label: `${d.name}`, code: d.code, nom: d.name, groupe: "Stock par dépôt", num: true })), ...etabs.filter(([c]) => !sp.etab || c === sp.etab).map(([c, n]) => ({ cle: `etab:${c}`, label: `Établissement ${n}`, code: c, nom: n, groupe: "Stock par établissement", num: true })), { cle: "transit", label: "En transit", groupe: "Stock", num: true }, { cle: "total", label: "Total", groupe: "Stock", num: true });
    defaut = [...defaut, ...depotsVoulus.map((d) => `dep:${d.code}`), "total"];
    const tot: Record<string, number> = {};
    for (const a of sel) {
      const m = parDepot.get(a.id) ?? new Map<string, number>(); const v: Record<string, string> = {};
      let t = 0;
      for (const d of depotsVoulus) { const q = m.get(d.code) ?? 0; v[`dep:${d.code}`] = qt(q); t += q; tot[`dep:${d.code}`] = (tot[`dep:${d.code}`] ?? 0) + q; }
      for (const [c] of etabs) v[`etab:${c}`] = qt(depotsVoulus.filter((d) => d.etablissement === c).reduce((n, d) => n + (m.get(d.code) ?? 0), 0));
      v.transit = m.get("transit") ? qt(m.get("transit")!) : ""; v.total = qt(t); tot.total = (tot.total ?? 0) + t;
      valeurs.set(a.id, v);
    }
    pied = { name: "Total", ...Object.fromEntries(Object.entries(tot).map(([k, v]) => [k, qt(v)])) };
  } else if (etat === "valo") {
    colonnes.push({ cle: "stock", label: "Stock", groupe: "Stock", num: true }, { cle: "pa", label: METHODES_VALO[base], groupe: "Prix et valeurs", num: true }, { cle: "pr", label: "Prix de revient", groupe: "Prix et valeurs", num: true }, { cle: "pv", label: "Prix de vente TTC", groupe: "Prix et valeurs", num: true }, { cle: "val", label: "Valeur (achat)", groupe: "Prix et valeurs", num: true }, { cle: "valv", label: "Valeur (vente TTC)", groupe: "Prix et valeurs", num: true });
    defaut = [...defaut, "famille", "stock", "pa", "pv", "val", "valv"];
    sel = sel.filter((a) => (a.stock ?? 0) > 0);
    let tq = 0, tv = 0, tw = 0;
    for (const a of sel) { const q = a.stock ?? 0; tq += q; tv += q * cout(a); tw += q * a.priceCents; valeurs.set(a.id, { stock: qt(q), pa: euros(prix(a)), pr: "", pv: euros(a.priceCents), val: euros(Math.round(q * cout(a))), valv: euros(Math.round(q * a.priceCents)) }); }
    pied = { name: "Total", stock: qt(tq), val: euros(Math.round(tv)), valv: euros(Math.round(tw)) };
  } else if (etat === "sansmvt") {
    colonnes.push({ cle: "stock", label: "Stock", groupe: "Stock", num: true }, { cle: "dernier", label: "Dernier mouvement", groupe: "Stock" }, { cle: "val", label: "Valeur (achat)", groupe: "Prix et valeurs", num: true });
    defaut = [...defaut, "famille", "stock", "dernier", "val"];
    sel = sel.filter((a) => (a.stock ?? 0) > 0 && (stockADate.get(`mvt:${a.id}`) ?? 0) < limite);
    let tq = 0, tv = 0;
    for (const a of sel) { const le = stockADate.get(`mvt:${a.id}`); const q = a.stock ?? 0; tq += q; tv += q * cout(a); valeurs.set(a.id, { stock: qt(q), dernier: le ? new Date(le).toLocaleDateString("fr-FR", { timeZone: FUSEAU }) : "Jamais", val: euros(Math.round(q * cout(a))) }); }
    pied = { name: "Total", stock: qt(tq), val: euros(Math.round(tv)) };
  } else {
    colonnes.push({ cle: "stock", label: "Stock", groupe: "Stock", num: true }, { cle: "seuil", label: "Seuil d'alerte", groupe: "Stock", num: true }, { cle: "manque", label: "Manque", groupe: "Stock", num: true }, { cle: "statut", label: "État", groupe: "Stock" });
    defaut = [...defaut, "fournisseur", "stock", "seuil", "manque", "statut"];
    sel = sel.filter((a) => (a.stock ?? 0) <= a.seuil);
    for (const a of sel) { const q = a.stock ?? 0; valeurs.set(a.id, { stock: qt(q), seuil: qt(a.seuil), manque: qt(Math.max(0, a.seuil - q)), statut: q <= 0 ? "Rupture" : "Sous le seuil" }); }
  }
  const cleTable = `tbl-editions-${etat}`;
  const initial = await colonnesInitiales(cleTable, colonnes, defaut);
  let lignes: LigneT[] = sel.map((a) => ({ id: a.id, href: `/app/stock/article?id=${a.id}`, cells: cell(a, valeurs.get(a.id) ?? {}), tons: etat === "rupture" ? { stock: (a.stock ?? 0) <= 0 ? "#dc2626" : "#d97706" } : undefined }));
  // Génériques : une ligne cumulée par générique (quantités et valeurs additionnées, prix unitaires du générique), seule ou avant ses déclinaisons.
  const nonAdd = new Set(["pa", "pr", "pv", "seuil", "dernier", "statut"]);
  const nb = (v: string) => (v && /^-?[\d\s\u202f\u00a0]+(,\d+)?(\s|\u00a0|\u202f)*€?$/.test(v) ? Number(v.replace(/[^\d,-]/g, "").replace(",", ".")) : null);
  lignes = composer(lignes, choix, (id) => arts.find((x) => x.id === id)?.parentId ?? undefined, (pid, kids) => {
    const g = arts.find((a) => a.id === pid);
    const cells: Record<string, string> = { ...cellulesArticle(g, dims.nb), ...Object.fromEntries(Object.entries(kids[0].cells).filter(([k]) => !/^(code|ean|autres|name|type|cat|rayon|famille|sousFamille|marque|saison|collection|fournisseur|unite|dim\d|dimc\d|code[A-Z]\w*)$/.test(k))) };
    for (const c of colonnes) {
      if (!c.num || nonAdd.has(c.cle)) continue;
      const vals = kids.map((k) => nb(k.cells[c.cle] ?? "")).filter((v): v is number => v != null);
      if (vals.length) { const t = vals.reduce((a, b) => a + b, 0); cells[c.cle] = /€/.test(kids[0].cells[c.cle] ?? "") ? euros(Math.round(t * 100) / 100) : qt(t); }
    }
    return { id: pid, href: `/app/stock/article?id=${pid}`, cells, tons: kids[0].tons };
  });
  const qs = (patch: Record<string, string>) => `?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([k, v]) => v && k !== "af" && k !== "affm") as [string, string][]), ...patch }).toString()}`;
  const dopts = dimOptions(s, tenant.metier);
  return (
    <>
      <div className="row">
        <h1>Éditions de stock</h1>
        <span className="spacer" />
        <Link className="btn" href="/app/stock/age">Âge du stock</Link>
      </div>
      <div className="chips" style={{ marginBottom: ".35rem" }}>
        {ETATS.map((e) => <Link key={e.v} className={`chip ${etat === e.v ? "on" : ""}`} href={qs({ etat: e.v })}>{e.label}</Link>)}
      </div>
      <form data-filtres className="card ach-filtres" style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", alignItems: "flex-end", marginBottom: ".5rem" }}>
        <input type="hidden" name="etat" value={etat} />
        {etat === "date" && <div className="field" style={{ margin: 0 }}><label htmlFor="date">Date</label><input id="date" name="date" type="date" defaultValue={date} max={aujourdhui} /></div>}
        {(etat === "date" || etat === "valo" || etat === "sansmvt") && <div className="field" style={{ margin: 0 }}><label htmlFor="base">Base de prix</label><select id="base" name="base" defaultValue={base}>{BASES.map((m) => <option key={m} value={m}>{METHODES_VALO[m]}</option>)}</select></div>}
        {etat === "sansmvt" && <div className="field" style={{ margin: 0 }}><label htmlFor="jours">Sans mouvement depuis (jours)</label><input id="jours" name="jours" type="number" min={1} defaultValue={jours} style={{ width: "6rem" }} /></div>}
        {etat === "etab" && <>
          <div className="field" style={{ margin: 0 }}><label htmlFor="etab">Établissement</label><select id="etab" name="etab" defaultValue={sp.etab ?? ""}><option value="">Tous</option>{etabs.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></div>
          <div className="field" style={{ margin: 0 }}><label htmlFor="depot">Dépôt</label><select id="depot" name="depot" defaultValue={sp.depot ?? ""}><option value="">Tous</option>{depots.map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}</select></div>
        </>}
        <div className="field" style={{ margin: 0 }}><label htmlFor="famille">Famille</label><select id="famille" name="famille" defaultValue={sp.famille ?? ""}><option value="">Toutes</option>{familles.map((f) => <option key={f}>{f}</option>)}</select></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="fournisseur">Fournisseur</label><RechercheAssistee type="fournisseur" id="fournisseur" name="fournisseur" defaultValue={sp.fournisseur ?? ""} placeholder="Tous" /></div>
        <ChoixAffichage sel={choix} />
        <DimSelects opts={dopts} values={dc} idPrefix="ed" />
      </form>
      {(etat === "date" || etat === "valo" || etat === "sansmvt") && (
        <div className="muted" style={{ fontSize: ".8rem", margin: "0 0 .25rem" }}>
          Base : {METHODES_VALO[base]}{etat === "date" ? ` · prix au ${date.split("-").reverse().join("/")}` : ""}
          {repli.size > 0 ? ` · ${repli.size} article${repli.size > 1 ? "s" : ""} sans cette valeur (prix d'achat de la fiche)` : ""}
          {reconst.size > 0 ? ` · ${reconst.size} article${reconst.size > 1 ? "s" : ""} avec prix reconstitué (valeur la plus ancienne connue)` : ""}
        </div>
      )}
      <ZoneAjustee>
        <TableauColonnes tableId={cleTable} colonnes={colonnes} lignes={lignes} initial={initial} lienCle="name" titre={ETATS.find((e) => e.v === etat)!.label} pied={pied} vide="Aucun article pour ces critères." />
      </ZoneAjustee>
    </>
  );
}
