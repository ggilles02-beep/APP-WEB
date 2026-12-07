import { requireManager } from "@/lib/auth";
import Link from "next/link";
import { caissesFor, POS_BLOCKS, posLayoutFor, type PosBlockKey } from "@/lib/metiers";
import { resetEcranVente, saveEcranVente } from "../actions";

export default async function EcranVente({ searchParams }: { searchParams: Promise<{ ok?: string; caisse?: string }> }) {
  const { tenant } = await requireManager();
  const { ok, caisse: code } = await searchParams;
  const caisses = caissesFor(tenant.settings);
  const caisse = caisses.find((c) => c.code === code);
  const layout = posLayoutFor(tenant.metier, tenant.settings, caisse ? { ...caisse, prefs: { ...caisse.prefs, ownLayout: !!caisse.layout } } : undefined);

  return (
    <>
      <h1>Écran de vente</h1>
      <nav className="tabs" style={{ marginBottom: "1rem" }}>
        <Link href="/app/parametres/ecran-vente" className={`tab ${!caisse ? "on" : ""}`}>Disposition commune</Link>
        {caisses.map((c) => (
          <Link key={c.code} href={`/app/parametres/ecran-vente?caisse=${c.code}`} className={`tab ${caisse?.code === c.code ? "on" : ""}`}>
            {c.label}{c.prefs.ownLayout ? " ●" : ""}
          </Link>
        ))}
      </nav>
      <p className="muted">
        {caisse
          ? caisse.prefs.ownLayout
            ? `La caisse « ${caisse.label} » a sa propre disposition.`
            : `La caisse « ${caisse.label} » utilise la disposition commune. Enregistre ici pour lui donner sa propre disposition.`
          : "Disposition utilisée par toutes les caisses qui n'ont pas la leur (● dans les onglets)."}
      </p>
      {ok && <p className="ok">✅ Enregistré. Les caisses ouvertes prendront la nouvelle disposition au prochain chargement.</p>}
      <form action={saveEcranVente}>
        <input type="hidden" name="caisse" value={caisse?.code ?? ""} />
        <div className="card" style={{ marginBottom: "1rem" }}>
          <h2 style={{ marginTop: 0 }}>Boutons de fonction</h2>
          <p className="muted">Coche les boutons à afficher sous les articles. Change leur ordre (1 = en premier), leur libellé et leur couleur.</p>
          <table className="list">
            <thead><tr><th>Afficher</th><th>Ordre</th><th>Libellé</th><th>Couleur</th></tr></thead>
            <tbody>
              {layout.functions.map((fn, i) => (
                <tr key={fn.key}>
                  <td><input type="checkbox" name={`visible_${fn.key}`} defaultChecked={fn.visible} aria-label={`Afficher ${fn.label}`} /></td>
                  <td style={{ width: 90 }}><input type="number" name={`order_${fn.key}`} defaultValue={i + 1} min={1} max={20} /></td>
                  <td><input name={`label_${fn.key}`} defaultValue={fn.label} maxLength={30} /></td>
                  <td style={{ width: 90 }}><input type="color" name={`color_${fn.key}`} defaultValue={fn.color} style={{ padding: 2, height: 44 }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid2">
          <div className="card" style={{ marginBottom: "1rem" }}>
            <h2 style={{ marginTop: 0 }}>Grille d&apos;articles</h2>
            <div className="field">
              <label htmlFor="tileSize">Taille des tuiles</label>
              <select id="tileSize" name="tileSize" defaultValue={layout.tileSize}>
                <option value="s">Petites (plus d&apos;articles à l&apos;écran)</option>
                <option value="m">Moyennes</option>
                <option value="l">Grandes (écran tactile)</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="columns">Nombre de colonnes</label>
              <select id="columns" name="columns" defaultValue={String(layout.columns)}>
                <option value="0">Automatique (selon la taille de l&apos;écran)</option>
                {[3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} colonnes</option>)}
              </select>
            </div>
            <label className="row" style={{ fontWeight: 400 }}><input type="checkbox" name="showThumb" defaultChecked={layout.showThumb} /> Pastille de couleur avec l&apos;initiale de l&apos;article</label>
          </div>

          <div className="card" style={{ marginBottom: "1rem" }}>
            <h2 style={{ marginTop: 0 }}>Blocs affichés</h2>
            {(Object.keys(POS_BLOCKS) as PosBlockKey[]).map((k) => (
              <label key={k} className="row" style={{ fontWeight: 400, marginBottom: ".6rem" }}>
                <input type="checkbox" name={`block_${k}`} defaultChecked={layout.blocks[k]} /> {POS_BLOCKS[k]}
              </label>
            ))}
          </div>
        </div>

        <div className="row">
          <button className="btn btn-primary btn-lg">Enregistrer la disposition</button>
          <a className="btn" href="/app/caisse" target="_blank" rel="noreferrer">Voir l&apos;écran de vente</a>
        </div>
      </form>
      <form action={resetEcranVente} style={{ marginTop: "1rem" }}>
        <input type="hidden" name="caisse" value={caisse?.code ?? ""} />
        <button className="btn btn-danger">{caisse ? "Revenir à la disposition commune" : "Revenir à la disposition par défaut du métier"}</button>
      </form>
    </>
  );
}
