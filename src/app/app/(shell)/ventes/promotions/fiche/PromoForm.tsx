"use client";

import { useMemo, useState } from "react";
import { CIBLES_PROMO, CLIENTS_PROMO, JOURS, TYPES_PROMO, type CiblePromo, type PromoDef, type TypePromo } from "@/lib/promotions";
import { enregistrerPromo } from "../actions";

type Valeurs = {
  articles: { id: string; sku: string; name: string; actif: boolean; pv: number; tva: number; pa: number | null; pr: number | null }[];
  categorie: { id: string; name: string }[];
  famille: string[]; rayon: string[]; marque: string[]; collection: string[]; fournisseur: string[];
};
const eur = (c: number | undefined) => (c ? (c / 100).toFixed(2).replace(".", ",") : "");
const prix = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));
const parse = (v: string) => { const n = Number(v.replace(/\s/g, "").replace(",", ".")); return v.trim() && Number.isFinite(n) ? Math.round(n * 100) : null; };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Fiche d'une promotion : avantage, conditions (période, jours, heures, établissements, clients) et articles concernés. */
export function PromoForm({ promo, valeurs, etablissements, depots = [], voirPA = true, ecrire }: {
  promo: PromoDef | null; valeurs: Valeurs; etablissements: { code: string; name: string }[];
  depots?: { code: string; name: string; etablissement: string }[]; voirPA?: boolean; ecrire: boolean;
}) {
  const r = promo?.regle;
  const [type, setType] = useState<TypePromo>(r?.type ?? "pct");
  const [totalMode, setTotalMode] = useState<"pct" | "montant">(r?.totalMode ?? "pct");
  const [cible, setCible] = useState<CiblePromo>(r?.cible ?? "tous");
  const [choix, setChoix] = useState<Set<string>>(new Set(r?.valeurs ?? []));
  const [q, setQ] = useState("");
  const [seulsChoisis, setSeulsChoisis] = useState(false);
  // Établissements et dépôts qui font la promotion (GYL 10 déc.).
  const [etabs, setEtabs] = useState<Set<string>>(new Set(r?.etablissements ?? []));
  const depotsProposes = depots.filter((d) => !etabs.size || etabs.has(d.etablissement));
  // Prix promotionnel de chaque article (type « Prix promotionnel par article »).
  const [prixA, setPrixA] = useState<Record<string, string>>(Object.fromEntries(Object.entries(r?.prixArticles ?? {}).map(([k, v]) => [k, prix(v)])));
  const parArticle = type === "prixArticle";
  const art = useMemo(() => new Map(valeurs.articles.map((a) => [a.id, a])), [valeurs.articles]);

  // Éléments proposés pour la cible : identifiant (envoyé) et libellé (affiché).
  const options = useMemo<{ v: string; l: string }[]>(() => {
    if (cible === "articles") return valeurs.articles.map((a) => ({ v: a.id, l: `${a.sku ? a.sku + " · " : ""}${a.name}${a.actif ? "" : " (inactif)"}` }));
    if (cible === "categorie") return valeurs.categorie.map((c) => ({ v: c.id, l: c.name }));
    if (cible === "tous") return [];
    const liste = valeurs[cible];
    // Une valeur déjà choisie mais absente des listes reste proposée.
    return [...new Set([...liste, ...[...choix].filter((x) => !liste.includes(x))])].map((x) => ({ v: x, l: x }));
  }, [cible, valeurs, choix]);
  const qn = norm(q);
  const visibles = options.filter((o) => (!seulsChoisis || choix.has(o.v)) && (!qn || norm(o.l).includes(qn))).slice(0, 400);
  const changerCible = (c: CiblePromo) => { setCible(c); setChoix(new Set()); setQ(""); setSeulsChoisis(false); };
  const basculer = (v: string) => setChoix((s) => { const n = new Set(s); if (n.has(v)) n.delete(v); else n.add(v); return n; });

  const ro = !ecrire;
  return (
    <form action={enregistrerPromo} className="promo-fiche">
      {promo && <input type="hidden" name="id" value={promo.id} />}
      {[...choix].map((v) => <input key={v} type="hidden" name="valeurs" value={v} />)}
      <fieldset disabled={ro} className="promo-g">
        <div className="card">
          <h2>Promotion</h2>
          <div className="field"><label htmlFor="nom">Nom</label><input id="nom" name="nom" required maxLength={80} defaultValue={promo?.nom ?? ""} placeholder="Ex. Soldes d'été" /></div>
          <div className="promo-l2">
            <div className="field"><label htmlFor="debut">Du</label><input id="debut" name="debut" type="date" defaultValue={promo ? promo.debut ?? "" : new Date().toISOString().slice(0, 10)} /></div>
            <div className="field"><label htmlFor="fin">Au</label><input id="fin" name="fin" type="date" defaultValue={promo?.fin ?? ""} /></div>
          </div>
          <div className="promo-l2">
            <div className="field"><label htmlFor="priorite">Priorité</label><input id="priorite" name="priorite" type="number" step={1} defaultValue={r?.priorite || ""} /></div>
            <label className="chk"><input type="checkbox" name="actif" defaultChecked={promo?.actif ?? true} /><span>Active</span></label>
          </div>
          <h2>Avantage</h2>
          <div className="field"><label htmlFor="type">Type</label>
            <select id="type" name="type" value={type} onChange={(e) => { const t = e.target.value as TypePromo; setType(t); if (t === "prixArticle" && cible !== "articles") changerCible("articles"); }}>
              {Object.entries(TYPES_PROMO).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
          {type === "pct" && <div className="field"><label htmlFor="valeur">Remise (%)</label><input id="valeur" name="valeur" inputMode="decimal" defaultValue={r?.type === "pct" ? String(r.valeur).replace(".", ",") : ""} /></div>}
          {type === "montant" && <div className="field"><label htmlFor="valeur">Remise par article (€)</label><input id="valeur" name="valeur" inputMode="decimal" defaultValue={r?.type === "montant" ? eur(r.valeur) : ""} /></div>}
          {type === "prix" && <div className="field"><label htmlFor="valeur">Prix promotionnel TTC (€)</label><input id="valeur" name="valeur" inputMode="decimal" defaultValue={r?.type === "prix" ? eur(r.valeur) : ""} /></div>}
          {type === "xpoury" && (
            <div className="promo-l2">
              <div className="field"><label htmlFor="acheter">Achetés</label><input id="acheter" name="acheter" type="number" min={2} step={1} defaultValue={r?.acheter ?? 3} /></div>
              <div className="field"><label htmlFor="payer">Payés</label><input id="payer" name="payer" type="number" min={0} step={1} defaultValue={r?.payer ?? 2} /></div>
            </div>
          )}
          {type === "lot" && (
            <div className="promo-l2">
              <div className="field"><label htmlFor="lotQte">Quantité du lot</label><input id="lotQte" name="lotQte" type="number" min={2} step={1} defaultValue={r?.lotQte ?? 3} /></div>
              <div className="field"><label htmlFor="lotPrix">Prix du lot (€)</label><input id="lotPrix" name="lotPrix" inputMode="decimal" defaultValue={eur(r?.lotPrixCents)} /></div>
            </div>
          )}
          {type === "total" && (
            <>
              <div className="promo-l2">
                <div className="field"><label htmlFor="totalMode">Remise</label>
                  <select id="totalMode" name="totalMode" value={totalMode} onChange={(e) => setTotalMode(e.target.value as "pct" | "montant")}><option value="pct">En %</option><option value="montant">En €</option></select>
                </div>
                <div className="field"><label htmlFor="valeur">{totalMode === "pct" ? "Taux (%)" : "Montant (€)"}</label><input id="valeur" name="valeur" inputMode="decimal" defaultValue={r?.type === "total" ? (r.totalMode === "montant" ? eur(r.valeur) : String(r.valeur).replace(".", ",")) : ""} /></div>
              </div>
              <div className="field"><label htmlFor="seuil">Dès (€ d&apos;achat TTC)</label><input id="seuil" name="seuil" inputMode="decimal" defaultValue={eur(r?.seuilCents)} /></div>
            </>
          )}
          <div className="promo-l2">
            <div className="field"><label htmlFor="plafond">Plafond par ticket (€)</label><input id="plafond" name="plafond" inputMode="decimal" defaultValue={eur(r?.plafondCents)} /></div>
            {type !== "total" && <div className="field"><label htmlFor="quantiteMax">Qté max. par ticket</label><input id="quantiteMax" name="quantiteMax" type="number" min={0} step={1} defaultValue={r?.quantiteMax ?? ""} /></div>}
          </div>
        </div>

        <div className="card">
          <h2>Conditions</h2>
          <div className="field"><label>Jours</label>
            <div className="promo-jours">
              {JOURS.map((j, i) => <label key={j} className="chk"><input type="checkbox" name="jours" value={i + 1} defaultChecked={r?.jours.includes(i + 1)} /><span>{j}</span></label>)}
            </div>
          </div>
          <div className="promo-l2">
            <div className="field"><label htmlFor="heureDebut">De (heure)</label><input id="heureDebut" name="heureDebut" type="time" defaultValue={r?.heureDebut ?? ""} /></div>
            <div className="field"><label htmlFor="heureFin">À (heure)</label><input id="heureFin" name="heureFin" type="time" defaultValue={r?.heureFin ?? ""} /></div>
          </div>
          <div className="field"><label htmlFor="clients">Clients</label>
            <select id="clients" name="clients" defaultValue={r?.clients ?? "tous"}>{Object.entries(CLIENTS_PROMO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </div>
          <label className="chk"><input type="checkbox" name="cumulable" defaultChecked={r?.cumulable} /><span>Cumulable avec les autres promotions</span></label>
          {etablissements.length > 0 && (
            <div className="field"><label>Établissements {etabs.size ? `(${etabs.size})` : "(tous)"}</label>
              <div className="promo-liste" style={{ maxHeight: "7rem" }}>
                {etablissements.map((e) => <label key={e.code} className="chk"><input type="checkbox" name="etablissements" value={e.code} checked={etabs.has(e.code)} onChange={(ev) => setEtabs((x) => { const n = new Set(x); if (ev.target.checked) n.add(e.code); else n.delete(e.code); return n; })} /><span>{e.code} · {e.name}</span></label>)}
              </div>
            </div>
          )}
          {depots.length > 1 && (
            <div className="field"><label>Dépôts</label>
              <div className="promo-liste" style={{ maxHeight: "7rem" }}>
                {depotsProposes.map((d) => <label key={d.code} className="chk"><input type="checkbox" name="depots" value={d.code} defaultChecked={r?.depots?.includes(d.code)} /><span>{d.code} · {d.name}</span></label>)}
                {!depotsProposes.length && <span className="muted">Aucun dépôt.</span>}
              </div>
            </div>
          )}
        </div>

        <div className={`card promo-cible${cible === "articles" ? " promo-cible-art" : ""}`}>
          <h2>Articles concernés</h2>
          <div className="promo-l2">
            <div className="field"><label htmlFor="cible">Cible</label>
              <select id="cible" name="cible" value={cible} disabled={parArticle} onChange={(e) => changerCible(e.target.value as CiblePromo)}>{Object.entries(CIBLES_PROMO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </div>
            {cible !== "tous" && <div className="field"><label htmlFor="cq">Rechercher</label><input id="cq" value={q} onChange={(e) => setQ(e.target.value)} placeholder={cible === "articles" ? "Code ou libellé" : "Valeur"} /></div>}
          </div>
          {cible !== "tous" && (
            <>
              <div className="row" style={{ gap: ".5rem", flexWrap: "nowrap" }}>
                <b data-choisis={choix.size}>{choix.size} choisi{choix.size > 1 ? "s" : ""}</b>
                <label className="chk"><input type="checkbox" checked={seulsChoisis} onChange={(e) => setSeulsChoisis(e.target.checked)} /><span>Seulement les choisis</span></label>
                <span className="spacer" />
                <button type="button" className="btn btn-sm" title="Cocher les éléments affichés" onClick={() => setChoix((s) => new Set([...s, ...visibles.map((o) => o.v)]))}>Tout</button>
                <button type="button" className="btn btn-sm" title="Décocher les éléments affichés" onClick={() => setChoix((s) => { const n = new Set(s); visibles.forEach((o) => n.delete(o.v)); return n; })}>Aucun</button>
              </div>
              {cible === "articles" ? (
                <div className="promo-liste promo-art">
                  <table className="list">
                    <thead><tr><th /><th>Article</th>{voirPA && <th className="num">PA HT</th>}{voirPA && <th className="num">Revient</th>}<th className="num">PV TTC</th>{parArticle && <th className="num">Prix promo</th>}{parArticle && <th className="num">Remise</th>}{parArticle && voirPA && <th className="num">Marge</th>}</tr></thead>
                    <tbody>
                      {visibles.map((o) => {
                        const a = art.get(o.v)!;
                        const pp = parse(prixA[o.v] ?? "");
                        const ht = pp != null ? pp / (1 + a.tva / 10000) : null;
                        const cout = a.pr ?? a.pa;
                        const marge = ht != null && cout != null && ht > 0 ? ((ht - cout) * 100) / ht : null;
                        return (
                          <tr key={o.v} className={choix.has(o.v) ? "on" : ""}>
                            <td><input type="checkbox" aria-label={`Choisir ${a.name}`} checked={choix.has(o.v)} onChange={() => basculer(o.v)} /></td>
                            <td className="promo-art-nom" title={o.l}>{o.l}</td>
                            {voirPA && <td className="num">{prix(a.pa)}</td>}
                            {voirPA && <td className="num">{prix(a.pr)}</td>}
                            <td className="num">{prix(a.pv)}</td>
                            {parArticle && (
                              <td className="num"><input name={choix.has(o.v) ? `prix_${o.v}` : undefined} aria-label={`Prix promo ${a.name}`} inputMode="decimal" value={prixA[o.v] ?? ""} disabled={!choix.has(o.v)}
                                onChange={(e) => setPrixA((x) => ({ ...x, [o.v]: e.target.value }))} /></td>
                            )}
                            {parArticle && <td className="num">{pp != null && a.pv > 0 ? `−${Math.round(((a.pv - pp) * 100) / a.pv)} %` : ""}</td>}
                            {parArticle && voirPA && <td className={`num${marge != null && marge < 0 ? " neg" : ""}`} title={marge != null && marge < 0 ? "Prix promo sous le prix de revient" : undefined}>{marge != null ? `${marge.toFixed(1).replace(".", ",")} %` : ""}</td>}
                          </tr>
                        );
                      })}
                      {!visibles.length && <tr><td colSpan={8} className="muted">Aucun article.</td></tr>}
                    </tbody>
                  </table>
                </div>
              ) : (
              <div className="promo-liste">
                {visibles.map((o) => <label key={o.v} className="chk"><input type="checkbox" checked={choix.has(o.v)} onChange={() => basculer(o.v)} /><span>{o.l}</span></label>)}
                {!visibles.length && <span className="muted">Aucun élément.</span>}
              </div>
              )}
            </>
          )}
        </div>
      </fieldset>
      {ecrire && <div style={{ marginTop: ".5rem" }}><button className="btn btn-primary">Enregistrer</button></div>}
    </form>
  );
}
