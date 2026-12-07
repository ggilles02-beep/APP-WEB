"use client";

import { useMemo, useState } from "react";
import type { CustomField } from "@/lib/metiers";
import { CustomFieldInputs } from "@/components/CustomFieldInputs";
import { ARRONDIS, BARCODE_TYPES, CASES, NATURES, eanInterne, eanValide, htFromTtc, marge, prixCalcule, type ArticleProfile } from "@/lib/articles";

type Listes = Record<"rayons" | "familles" | "marques" | "collections" | "divisions" | "tailles" | "couleurs" | "etiquettes" | "tarifs" | "unites", string[]>;
export type ArticleData = {
  id: string;
  sku: string;
  name: string;
  type: string;
  categoryId: string;
  priceCents: number;
  costCents: number | null;
  vatRate: number;
  stock: number | null;
  active: boolean;
  profile: ArticleProfile;
  attributes: Record<string, unknown>;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
};
export type ArticleStats = { qty: number; totalCents: number; last: string; tickets: number } | null;

const eur = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));
const parse = (v: string) => {
  const n = Number(v.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && v.trim() !== "" ? Math.round(n * 100) : null;
};
const pct = (n: number | null) => (n == null ? "—" : `${n.toFixed(1).replace(".", ",")} %`);
const str = (p: ArticleProfile, k: string) => (p[k] == null ? "" : String(p[k]));

function T({ p, n, l, type, wide, ph }: { p: ArticleProfile; n: string; l: string; type?: string; wide?: boolean; ph?: string }) {
  return (
    <div className={`field ${wide ? "wide" : ""}`}>
      <label htmlFor={`a-${n}`}>{l}</label>
      <input id={`a-${n}`} name={n} type={type} defaultValue={str(p, n)} placeholder={ph} />
    </div>
  );
}
function S({ p, n, l, opts, v, none = "<< Aucun >>" }: { p: ArticleProfile; n: string; l: string; opts: string[]; v?: string; none?: string }) {
  const cur = v ?? str(p, n);
  const all = cur && !opts.includes(cur) ? [cur, ...opts] : opts;
  return (
    <div className="field">
      <label htmlFor={`a-${n}`}>{l}</label>
      <select id={`a-${n}`} name={n} defaultValue={cur}>
        <option value="">{none}</option>
        {all.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}
function Soon({ children }: { children: React.ReactNode }) {
  return <p className="af-soon"><span className="soon-badge">à venir</span>{children}</p>;
}

/** Fiche article : onglets Général, Tarification, Caractéristiques, Informations (tous les champs sont envoyés). */
export function ArticleForm({
  a, metier, listes, categories, productTypes, vatRates, defaultVat, suppliers, others, customFields, stockModule,
  autoCode, refRequired, costRequired, nextEan, stats, action,
}: {
  a: ArticleData | null;
  metier: string;
  listes: Listes;
  categories: { id: string; name: string }[];
  productTypes: { key: string; label: string }[];
  vatRates: { rate: number; label: string }[];
  defaultVat: number;
  suppliers: string[];
  others: { id: string; label: string }[];
  customFields: CustomField[];
  stockModule: boolean;
  autoCode: boolean;
  refRequired: boolean;
  costRequired: boolean;
  nextEan: number;
  stats: ArticleStats;
  action: (f: FormData) => Promise<void>;
}) {
  const p = a?.profile ?? {};
  const [tab, setTab] = useState<"general" | "tarif" | "carac" | "infos">("general");

  // ---- Prix : saisie TTC ou HT, l'autre est calculé avec la TVA ----
  const [vat, setVat] = useState(a?.vatRate ?? defaultVat);
  const [ttc, setTtc] = useState(eur(a?.priceCents));
  const [ht, setHt] = useState(a ? eur(htFromTtc(a.priceCents, a.vatRate)) : "");
  const [cost, setCost] = useState(eur(a?.costCents));
  const [revient, setRevient] = useState(eur(p.revientCents as number | undefined));
  const [coef, setCoef] = useState(str(p, "coef"));
  const [coefBase, setCoefBase] = useState(str(p, "coefBase") || "achat");
  const [arrondi, setArrondi] = useState(str(p, "arrondi"));
  const [margeSur, setMargeSur] = useState(str(p, "margeSur") || "achat");
  const [margeMin, setMargeMin] = useState(str(p, "margeMin"));
  const [tenuStock, setTenuStock] = useState(a ? a.stock !== null : stockModule);
  const [ean, setEan] = useState(str(p, "codeBarre") || String(a?.attributes.code_barre ?? ""));
  const [eanType, setEanType] = useState(str(p, "typeCodeBarre") || "EAN 13");

  const onTtc = (v: string) => { setTtc(v); const c = parse(v); setHt(c == null ? "" : eur(htFromTtc(c, vat))); };
  const onHt = (v: string) => { setHt(v); const c = parse(v); setTtc(c == null ? "" : eur(Math.round(c * (1 + vat / 10000)))); };
  const onVat = (r: number) => { setVat(r); const c = parse(ttc); if (c != null) setHt(eur(htFromTtc(c, r))); };

  const pmp = typeof p.pmpCents === "number" ? p.pmpCents : null;
  const baseCoef = coefBase === "revient" ? parse(revient) : parse(cost);
  const calcule = () => {
    const k = Number(coef.replace(",", "."));
    if (!baseCoef || !k) return;
    onTtc(eur(prixCalcule(baseCoef, k, vat, arrondi)));
  };
  const costForMargin = margeSur === "pmp" ? pmp ?? parse(cost) : margeSur === "revient" ? parse(revient) ?? parse(cost) : parse(cost);
  const m = useMemo(() => marge(parse(ttc) ?? 0, vat, costForMargin), [ttc, vat, costForMargin]);
  const sousMin = margeMin.trim() !== "" && m.taux != null && m.taux < Number(margeMin.replace(",", "."));
  const eanOk = !ean || eanValide(ean, eanType);

  const flagOf = (k: string) => (typeof p[k] === "boolean" ? (p[k] as boolean) : CASES.find((c) => c.key === k)!.def);

  return (
    <form
      action={action}
      className="card cf af"
      onInvalidCapture={(e) => {
        // Champ obligatoire dans un onglet caché : on ouvre cet onglet.
        const t = (e.target as HTMLElement).closest("[data-tab]")?.getAttribute("data-tab");
        if (t && t !== tab) setTab(t as typeof tab);
      }}
    >
      <input type="hidden" name="id" value={a?.id ?? ""} />
      <div className="af-head">
        <div className="field af-code">
          <label htmlFor="a-sku">Code article</label>
          <input id="a-sku" name="sku" defaultValue={a?.sku ?? ""} required={refRequired && !autoCode} placeholder={autoCode && !a ? "Attribué à l'enregistrement" : "Ex. AR00012"} />
        </div>
        <div className="af-names">
          <div className="field"><label htmlFor="a-name">Libellé</label><input id="a-name" name="name" required defaultValue={a?.name ?? ""} placeholder="Nom affiché en caisse et sur le ticket" /></div>
          <div className="field"><label htmlFor="a-libelle2" className="sr-only">Libellé (suite)</label><input id="a-libelle2" name="libelle2" defaultValue={str(p, "libelle2")} placeholder="Libellé (suite, facultatif)" /></div>
        </div>
      </div>

      <div className="tabs" style={{ marginBottom: "1rem" }} role="tablist">
        {([["general", "Général"], ["tarif", "Tarification"], ["carac", "Caractéristiques"], ["infos", "Informations"]] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`tab ${tab === k ? "on" : ""}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {/* ---------------- Général ---------------- */}
      <div hidden={tab !== "general"} data-tab="general">
        <div className="cf-grid af-top">
          <S p={p} n="nature" l="Nature" opts={NATURES} v={str(p, "nature") || "Marchandise"} none="—" />
          <div className="field">
            <label htmlFor="a-type">Type de vente</label>
            <select id="a-type" name="type" defaultValue={a?.type}>{productTypes.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select>
          </div>
          <S p={p} n="division" l="Division commerciale" opts={listes.divisions} />
          <div className="field">
            <label htmlFor="a-cat">Catégorie (caisse)</label>
            <select id="a-cat" name="categoryId" defaultValue={a?.categoryId ?? ""}>
              <option value="">— Aucune —</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        </div>

        <fieldset className="af-dims">
          <legend>{metier === "restauration" ? "Options et variantes" : metier === "services" ? "Durée" : "Dimensions"}</legend>
          {metier === "restauration" ? (
            <div className="cf-grid">
              <T p={p} n="variantes" l="Variantes proposées (séparées par des virgules)" wide ph="Ex. Saignant, À point, Bien cuit" />
              <Soon>Choix de la variante au moment de la vente.</Soon>
            </div>
          ) : metier === "services" ? (
            <div className="cf-grid">
              <div className="field"><label htmlFor="a-duree">Durée de la prestation (minutes)</label><input id="a-duree" name="duree" inputMode="numeric" defaultValue={String(a?.attributes.duree ?? str(p, "duree"))} /></div>
              <Soon>Prise de rendez-vous selon la durée.</Soon>
            </div>
          ) : (
            <div className="cf-grid">
              <S p={p} n="taille" l="Taille" opts={listes.tailles} v={str(p, "taille") || String(a?.attributes.taille ?? "")} />
              <S p={p} n="couleur" l="Couleur" opts={listes.couleurs} v={str(p, "couleur") || String(a?.attributes.couleur ?? "")} />
              <Soon>Grilles de tailles et couleurs avec un stock par déclinaison.</Soon>
            </div>
          )}
        </fieldset>

        <div className="field"><label htmlFor="a-comment">Commentaire</label><textarea id="a-comment" name="commentaire" rows={2} defaultValue={str(p, "commentaire")} /></div>

        <div className="cf-cols">
          <div>
            <fieldset>
              <legend>Classement</legend>
              <div className="cf-grid">
                <S p={p} n="rayon" l="Rayon" opts={listes.rayons} />
                <S p={p} n="famille" l="Famille" opts={listes.familles} />
                <S p={p} n="marque" l="Marque" opts={listes.marques} v={str(p, "marque") || String(a?.attributes.marque ?? "")} />
                <S p={p} n="collection" l="Collection" opts={listes.collections} />
              </div>
              <p className="hint">Ces listes se remplissent dans Paramètres &gt; Administration &gt; Listes de choix (articles).</p>
            </fieldset>
            <fieldset style={{ marginTop: "1rem" }}>
              <legend>Options de l&apos;article</legend>
              <div className="af-cases">
                {CASES.map((c) => (
                  <label key={c.key} className="chk">
                    {c.key === "tenuStock" ? (
                      <input type="checkbox" name="tenuStock" checked={tenuStock} disabled={!stockModule} onChange={(e) => setTenuStock(e.target.checked)} />
                    ) : (
                      <input type="checkbox" name={c.key} defaultChecked={flagOf(c.key)} />
                    )}
                    <span>{c.label}{c.applied ? (c.hint ? <small>{c.hint}</small> : null) : <small className="soon-txt">Enregistré, pris en compte plus tard</small>}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <div>
            <fieldset>
              <legend>Vente</legend>
              <div className="af-cases">
                <label className="chk"><input type="checkbox" name="active" defaultChecked={a?.active ?? true} /><span>Visible en caisse</span></label>
                <label className="chk"><input type="checkbox" name="suspendu" defaultChecked={p.suspendu === true} /><span>Suspension de la vente<small>Retiré de la caisse sans être supprimé</small></span></label>
                <label className="chk"><input type="checkbox" name="ferme" defaultChecked={p.ferme === true} /><span>Fermé<small>Article qui n&apos;est plus utilisé</small></span></label>
                <label className="chk"><input type="checkbox" name="invisibleWeb" defaultChecked={p.invisibleWeb === true} /><span>Invisible en vente en ligne<small className="soon-txt">Vente en ligne à venir</small></span></label>
              </div>
              <div className="cf-grid" style={{ marginTop: ".6rem" }}>
                <T p={p} n="supprimeLe" l="Supprimé le" type="date" />
              </div>
            </fieldset>
            <fieldset style={{ marginTop: "1rem" }}>
              <legend>Code-barres et fournisseur</legend>
              <div className="cf-grid">
                <div className="field wide">
                  <label htmlFor="a-ean">Code à barres</label>
                  <div className="af-inline">
                    <input id="a-ean" name="codeBarre" value={ean} onChange={(e) => setEan(e.target.value.trim())} inputMode="numeric" aria-invalid={!eanOk} />
                    <button type="button" className="btn btn-sm" onClick={() => { setEan(eanInterne(nextEan)); setEanType("EAN 13"); }} title="Créer un code EAN 13 interne au magasin">Générer</button>
                  </div>
                  {!eanOk && <small className="err-txt">Clé de contrôle incorrecte pour un {eanType}</small>}
                </div>
                <div className="field">
                  <label htmlFor="a-eantype">Type</label>
                  <select id="a-eantype" name="typeCodeBarre" value={eanType} onChange={(e) => setEanType(e.target.value)}>{BARCODE_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
                </div>
                <S p={p} n="etiquette" l="Modèle d'étiquettes" opts={listes.etiquettes} />
                <div className="field">
                  <label htmlFor="a-fourn">Fournisseur principal</label>
                  <input id="a-fourn" name="fournisseur" list="af-suppliers" defaultValue={str(p, "fournisseur")} />
                  <datalist id="af-suppliers">{suppliers.map((s) => <option key={s} value={s} />)}</datalist>
                </div>
                <div className="field">
                  <label htmlFor="a-remp">Article de remplacement</label>
                  <select id="a-remp" name="remplacement" defaultValue={str(p, "remplacement")}><option value="">— Aucun —</option>{others.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
                </div>
                <div className="field">
                  <label htmlFor="a-subst">Article de substitution</label>
                  <select id="a-subst" name="substitution" defaultValue={str(p, "substitution")}><option value="">— Aucun —</option>{others.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
                </div>
              </div>
              <p className="hint">Le code à barres se scanne dans la recherche de l&apos;écran de vente. Impression des étiquettes : à venir.</p>
            </fieldset>
          </div>
        </div>
        <div className="field" style={{ marginTop: "1rem" }}><label htmlFor="a-mots">Mots-clés</label><input id="a-mots" name="motsCles" defaultValue={str(p, "motsCles")} placeholder="Mots utilisés par la recherche (séparés par des espaces)" /></div>
      </div>

      {/* ---------------- Tarification ---------------- */}
      <div hidden={tab !== "tarif"} data-tab="tarif">
        <div className="cf-cols">
          <div>
            <fieldset>
              <legend>Prix de vente</legend>
              <div className="cf-grid">
                <div className="field"><label htmlFor="a-ttc">Prix de vente TTC (€)</label><input id="a-ttc" name="price" required inputMode="decimal" value={ttc} onChange={(e) => onTtc(e.target.value)} /></div>
                <div className="field"><label htmlFor="a-ht">Prix de vente HT (€)</label><input id="a-ht" inputMode="decimal" value={ht} onChange={(e) => onHt(e.target.value)} /></div>
                <div className="field">
                  <label htmlFor="a-vat">TVA</label>
                  <select id="a-vat" name="vatRate" value={vat} onChange={(e) => onVat(Number(e.target.value))}>{vatRates.map((r) => <option key={r.rate} value={r.rate}>{r.label}</option>)}</select>
                </div>
                <div className="field"><label htmlFor="a-remmax">Remise maximale (%)</label><input id="a-remmax" name="remiseMax" inputMode="decimal" defaultValue={str(p, "remiseMax")} placeholder="Sans limite" /></div>
                <S p={p} n="unite" l="Unité de facturation" opts={listes.unites} v={str(p, "unite") || listes.unites[0] || ""} />
                <div className="field"><label htmlFor="a-qref">Prix indiqué pour une quantité de</label><input id="a-qref" name="qteRef" inputMode="decimal" defaultValue={str(p, "qteRef") || "1"} /></div>
                <S p={p} n="categorieTarif" l="Catégorie de tarif" opts={listes.tarifs} />
                <div className="field"><label>Devise</label><input value="Euro (€)" disabled /><small className="soon-txt">Multi-devises à venir</small></div>
              </div>
            </fieldset>

            <fieldset style={{ marginTop: "1rem" }}>
              <legend>Calcul du prix de vente</legend>
              <div className="cf-grid">
                <div className="field">
                  <label htmlFor="a-coefbase">Calculé à partir du</label>
                  <select id="a-coefbase" name="coefBase" value={coefBase} onChange={(e) => setCoefBase(e.target.value)}><option value="achat">Prix d&apos;achat HT</option><option value="revient">Prix de revient HT</option></select>
                </div>
                <div className="field"><label htmlFor="a-coef">Coefficient</label><input id="a-coef" name="coef" inputMode="decimal" value={coef} onChange={(e) => setCoef(e.target.value)} placeholder="Ex. 2,2" /></div>
                <div className="field">
                  <label htmlFor="a-arr">Arrondi du prix TTC</label>
                  <select id="a-arr" name="arrondi" value={arrondi} onChange={(e) => setArrondi(e.target.value)}>{ARRONDIS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select>
                </div>
                <div className="field af-calc"><button type="button" className="btn" onClick={calcule} disabled={!baseCoef || !Number(coef.replace(",", "."))}>Calculer le prix de vente</button></div>
              </div>
              <label className="chk"><input type="checkbox" name="recalcAuto" defaultChecked={p.recalcAuto === true} /><span>Recalcul automatique<small>À chaque réception avec un nouveau prix d&apos;achat, le prix de vente est recalculé avec ce coefficient.</small></span></label>
            </fieldset>
          </div>

          <div>
            <fieldset>
              <legend>Prix d&apos;achat</legend>
              <div className="cf-grid">
                <div className="field"><label htmlFor="a-cost">Prix d&apos;achat HT par défaut (€)</label><input id="a-cost" name="cost" inputMode="decimal" required={costRequired} value={cost} onChange={(e) => setCost(e.target.value)} /></div>
                <div className="field"><label>Dernier prix d&apos;achat HT</label><input value={p.dernierAchatCents != null ? `${eur(p.dernierAchatCents as number)} €` : "—"} disabled /></div>
                <div className="field"><label>Prix moyen pondéré (PMP)</label><input value={pmp != null ? `${eur(pmp)} €` : "—"} disabled /><small className="muted">Calculé à chaque réception</small></div>
              </div>
            </fieldset>
            <fieldset style={{ marginTop: "1rem" }}>
              <legend>Prix de revient</legend>
              <div className="cf-grid">
                <div className="field"><label htmlFor="a-rev">Prix de revient de base HT (€)</label><input id="a-rev" name="revient" inputMode="decimal" value={revient} onChange={(e) => setRevient(e.target.value)} placeholder="Achat + frais (transport…)" /></div>
                <div className="field"><label>Dernier prix de revient</label><input value={p.dernierAchatCents != null ? `${eur(p.dernierAchatCents as number)} €` : "—"} disabled /></div>
              </div>
            </fieldset>
            <fieldset style={{ marginTop: "1rem" }} className={sousMin ? "af-alert" : ""}>
              <legend>Contrôle de la marge</legend>
              <div className="cf-grid">
                <div className="field">
                  <label htmlFor="a-msur">Marge calculée sur</label>
                  <select id="a-msur" name="margeSur" value={margeSur} onChange={(e) => setMargeSur(e.target.value)}>
                    <option value="achat">Prix d&apos;achat par défaut</option>
                    <option value="pmp">Prix moyen pondéré</option>
                    <option value="revient">Prix de revient</option>
                  </select>
                </div>
                <div className="field"><label htmlFor="a-mmin">Marge minimale (taux de marque %)</label><input id="a-mmin" name="margeMin" inputMode="decimal" value={margeMin} onChange={(e) => setMargeMin(e.target.value)} /></div>
              </div>
              <div className="af-marge">
                <div><small>Marge HT</small><b>{m.marge == null ? "—" : `${eur(m.marge)} €`}</b></div>
                <div><small>Taux de marque</small><b>{pct(m.taux)}</b></div>
                <div><small>Coefficient</small><b>{m.coef == null ? "—" : m.coef.toFixed(2).replace(".", ",")}</b></div>
              </div>
              {sousMin && <p className="err-txt" role="alert">⚠ Marge inférieure au minimum fixé ({margeMin} %).</p>}
            </fieldset>
          </div>
        </div>
      </div>

      {/* ---------------- Caractéristiques ---------------- */}
      <div hidden={tab !== "carac"} data-tab="carac">
        <div className="cf-cols">
          <fieldset>
            <legend>Caractéristiques</legend>
            <div className="cf-grid">
              {tenuStock && stockModule && (
                <div className="field"><label htmlFor="a-stock">Stock actuel</label><input id="a-stock" name="stock" inputMode="decimal" defaultValue={a?.stock ?? 0} /><small className="muted">Une modification crée un mouvement « ajustement »</small></div>
              )}
              <T p={p} n="poids" l="Poids net (kg)" />
              <T p={p} n="contenance" l="Contenance / volume" ph="Ex. 75 cl" />
              <T p={p} n="conditionnement" l="Conditionnement (quantité par colis)" />
              <T p={p} n="origine" l="Pays d'origine" />
              {metier === "detail" && <T p={p} n="garantie" l="Garantie (mois)" />}
              <T p={p} n="refFournisseur" l="Référence chez le fournisseur" />
              <T p={p} n="seuilAlerte" l="Seuil d'alerte de stock propre à l'article" ph="Celui de la société si vide" />
            </div>
          </fieldset>
          <fieldset>
            <legend>Propre à ton métier</legend>
            <CustomFieldInputs fields={customFields} values={a?.attributes ?? {}} />
            {!customFields.length && <p className="muted">Aucun autre champ pour ton métier.</p>}
            <Soon>Photo de l&apos;article et description longue.</Soon>
          </fieldset>
        </div>
      </div>

      {/* ---------------- Informations ---------------- */}
      <div hidden={tab !== "infos"} data-tab="infos">
        {a ? (
          <>
            <div className="af-marge af-stats">
              <div><small>Quantité vendue (12 mois)</small><b>{stats ? String(stats.qty).replace(".", ",") : "0"}</b></div>
              <div><small>Chiffre d&apos;affaires TTC (12 mois)</small><b>{eur(stats?.totalCents ?? 0)} €</b></div>
              <div><small>Tickets</small><b>{stats?.tickets ?? 0}</b></div>
              <div><small>Dernière vente</small><b>{stats?.last || "—"}</b></div>
              <div><small>Stock</small><b>{a.stock ?? "non suivi"}</b></div>
            </div>
            <p className="audit">Créé le {a.createdAt}{a.createdBy ? ` par ${a.createdBy}` : ""}{a.updatedAt ? ` · Modifié le ${a.updatedAt}${a.updatedBy ? ` par ${a.updatedBy}` : ""}` : ""}</p>
          </>
        ) : (
          <p className="muted">Les informations apparaîtront après l&apos;enregistrement de l&apos;article.</p>
        )}
        <Soon>Historique des prix et des modifications.</Soon>
      </div>

      <div className="row" style={{ marginTop: "1rem" }}><button className="btn btn-primary">Enregistrer</button></div>
    </form>
  );
}
