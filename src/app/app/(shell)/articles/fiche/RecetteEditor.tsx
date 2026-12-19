"use client";
import { useMemo, useState } from "react";
import { ALLERGENES, UNITES_RECETTE, calculerCout, prixConseille } from "@/lib/recettes-calc";

export type IngredientOpt = { id: string; label: string; unite: string; coutCents: number; fabrique: boolean };
export type FicheInit = { rendement: number; uniteRendement: string; pertePct: number; minutes: number; tauxHoraireCents: number; fraisCents: number; margeCiblePct: number | null; lignes: { ingredientId: string; qte: number; unite: string }[] } | null;
type L = { id: string; qte: string; unite: string };

const num = (v: string) => { const n = Number(String(v).replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const eur = (c: number) => (c / 100).toFixed(2).replace(".", ",");

/** Onglet Recette de la fiche article (métiers de la bouche) : allergènes, ingrédients, coût de revient et prix conseillé. */
export function RecetteEditor({ ingredients, fiche, allergenesPropres, allergenesDerives, ecartPct, margeDefaut, vatRate, prixTtc, onPrix }: {
  ingredients: IngredientOpt[]; fiche: FicheInit; allergenesPropres: string[]; allergenesDerives: string[]; ecartPct: number | null; margeDefaut: number; vatRate: number; prixTtc: string; onPrix: (v: string) => void;
}) {
  const [lignes, setLignes] = useState<L[]>((fiche?.lignes ?? []).map((l) => ({ id: l.ingredientId, qte: String(l.qte).replace(".", ","), unite: l.unite })));
  const [rend, setRend] = useState(String(fiche?.rendement ?? 1).replace(".", ","));
  const [uRend, setURend] = useState(fiche?.uniteRendement ?? "portion");
  const [perte, setPerte] = useState(String(fiche?.pertePct ?? 0).replace(".", ","));
  const [minutes, setMinutes] = useState(String(fiche?.minutes ?? 0));
  const [taux, setTaux] = useState(eur(fiche?.tauxHoraireCents ?? 0));
  const [frais, setFrais] = useState(eur(fiche?.fraisCents ?? 0));
  const [marge, setMarge] = useState(String(fiche?.margeCiblePct ?? margeDefaut).replace(".", ","));
  const par = useMemo(() => new Map(ingredients.map((i) => [i.id, i])), [ingredients]);
  const calc = useMemo(() => calculerCout(
    { rendement: num(rend) || 1, pertePct: num(perte), minutes: num(minutes), tauxHoraireCents: Math.round(num(taux) * 100), fraisCents: Math.round(num(frais) * 100) },
    lignes.filter((l) => par.get(l.id)).map((l) => { const i = par.get(l.id)!; return { coutUnitaireCents: i.coutCents, uniteIngredient: i.unite, qte: num(l.qte), unite: l.unite || i.unite }; }),
  ), [lignes, rend, perte, minutes, taux, frais, par]);
  const conseille = prixConseille(calc.parUniteCents, num(marge), vatRate);
  const prixActuel = Math.round(num(prixTtc) * 100);
  const margeActuelle = prixActuel > 0 ? (1 - calc.parUniteCents / (prixActuel / (1 + vatRate / 10000))) * 100 : null;
  const json = JSON.stringify({
    rendement: num(rend) || 1, uniteRendement: uRend, pertePct: num(perte), minutes: num(minutes), tauxHoraireCents: Math.round(num(taux) * 100), fraisCents: Math.round(num(frais) * 100),
    margeCiblePct: num(marge) || null, lignes: lignes.filter((l) => l.id && num(l.qte) > 0).map((l) => ({ ingredientId: l.id, qte: num(l.qte), unite: l.unite || par.get(l.id)?.unite || "" })),
  });
  const maj = (i: number, p: Partial<L>) => setLignes((ls) => ls.map((l, k) => (k === i ? { ...l, ...p } : l)));
  const unitesProposees = (u: string) => Array.from(new Set([...(u && !UNITES_RECETTE.includes(u as never) ? [u] : []), ...UNITES_RECETTE]));
  return (
    <div className="rc-page">
      <input type="hidden" name="recetteJson" value={json} />
      <input type="hidden" name="allergenes_visible" value="1" />
      <fieldset className="rc-bloc">
        <legend>Allergènes de cet article</legend>
        <div className="rc-all">
          {ALLERGENES.map(([c, l]) => (
            <label key={c} className="chk"><input type="checkbox" name={`all_${c}`} defaultChecked={allergenesPropres.includes(c)} /><span>{l}</span></label>
          ))}
        </div>
        {allergenesDerives.length > 0 && <p className="rc-der">Avec la recette : {ALLERGENES.filter(([c]) => allergenesDerives.includes(c)).map(([, l]) => l).join(", ")}.</p>}
      </fieldset>
      <fieldset className="rc-bloc">
        <legend>Recette</legend>
        {ecartPct !== null && Math.abs(ecartPct) >= 1 && <p className="rc-alerte">Le coût de revient a changé de {ecartPct > 0 ? "+" : ""}{ecartPct.toFixed(1).replace(".", ",")} % depuis le dernier enregistrement (prix d&apos;achat des ingrédients).</p>}
        <table className="rc-table">
          <thead><tr><th>Ingrédient</th><th>Quantité</th><th>Unité</th><th>Coût</th><th></th></tr></thead>
          <tbody>
            {lignes.map((l, i) => {
              const ing = par.get(l.id);
              const cout = ing ? (num(l.qte) * 0 + calculerCout({ rendement: 1, pertePct: 0, minutes: 0, tauxHoraireCents: 0, fraisCents: 0 }, [{ coutUnitaireCents: ing.coutCents, uniteIngredient: ing.unite, qte: num(l.qte), unite: l.unite || ing.unite }]).totalCents) : 0;
              return (
                <tr key={i}>
                  <td><select value={l.id} onChange={(e) => maj(i, { id: e.target.value, unite: par.get(e.target.value)?.unite ?? "" })}><option value="">— Ingrédient —</option>{ingredients.map((x) => <option key={x.id} value={x.id}>{x.label}{x.fabrique ? " (sous-recette)" : ""}</option>)}</select></td>
                  <td><input className="rc-n" inputMode="decimal" value={l.qte} onChange={(e) => maj(i, { qte: e.target.value })} aria-label="Quantité" /></td>
                  <td><select value={l.unite || ing?.unite || ""} onChange={(e) => maj(i, { unite: e.target.value })}>{unitesProposees(ing?.unite ?? "").map((u) => <option key={u}>{u}</option>)}</select></td>
                  <td className="rc-c">{ing ? `${eur(cout)} €` : ""}</td>
                  <td><button type="button" className="btn btn-sm" onClick={() => setLignes((ls) => ls.filter((_, k) => k !== i))} aria-label="Retirer">×</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button type="button" className="btn btn-sm" onClick={() => setLignes((ls) => [...ls, { id: "", qte: "", unite: "" }])}>+ Ajouter un ingrédient</button>
        <div className="rc-params">
          <label>Rendement<input className="rc-n" inputMode="decimal" value={rend} onChange={(e) => setRend(e.target.value)} /></label>
          <label>Unité<input className="rc-u" value={uRend} onChange={(e) => setURend(e.target.value)} maxLength={20} /></label>
          <label>Perte (%)<input className="rc-n" inputMode="decimal" value={perte} onChange={(e) => setPerte(e.target.value)} /></label>
          <label>Temps (min)<input className="rc-n" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} /></label>
          <label>Taux horaire (€)<input className="rc-n" inputMode="decimal" value={taux} onChange={(e) => setTaux(e.target.value)} /></label>
          <label>Frais du lot (€)<input className="rc-n" inputMode="decimal" value={frais} onChange={(e) => setFrais(e.target.value)} /></label>
          <label>Marge visée (%)<input className="rc-n" inputMode="decimal" value={marge} onChange={(e) => setMarge(e.target.value)} /></label>
        </div>
      </fieldset>
      <fieldset className="rc-bloc">
        <legend>Coût et prix</legend>
        <div className="rc-res">
          <div><small>Matières</small><b>{eur(calc.matiereCents)} €</b></div>
          <div><small>Main-d&apos;œuvre</small><b>{eur(calc.moCents)} €</b></div>
          <div><small>Frais</small><b>{eur(calc.fraisCents)} €</b></div>
          <div><small>Lot</small><b>{eur(calc.totalCents)} €</b></div>
          <div className="rc-fort"><small>Coût par {uRend || "unité"}</small><b>{eur(calc.parUniteCents)} €</b></div>
          <div className="rc-fort"><small>Prix conseillé TTC</small><b>{eur(conseille)} €</b></div>
          <div><small>Prix actuel TTC</small><b>{prixActuel ? `${eur(prixActuel)} €` : "—"}</b></div>
          <div><small>Marge actuelle</small><b>{margeActuelle === null ? "—" : `${margeActuelle.toFixed(1).replace(".", ",")} %`}</b></div>
        </div>
        <button type="button" className="btn btn-sm" disabled={!calc.parUniteCents} onClick={() => onPrix(eur(conseille))}>Appliquer le prix conseillé</button>
      </fieldset>
    </div>
  );
}
