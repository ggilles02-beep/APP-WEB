import { requireManager } from "@/lib/auth";
import { caissesFor } from "@/lib/metiers";
import { currentPoste } from "@/lib/poste";
import { declarePoste, removePoste, updatePoste } from "../actions";

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default async function Postes({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant } = await requireManager();
  const { ok } = await searchParams;
  const caisses = caissesFor(tenant.settings);
  const postes = tenant.settings.postes ?? [];
  const here = await currentPoste(tenant.settings);
  const label = (code: string) => caisses.find((c) => c.code === code)?.label ?? `Caisse ${code}`;

  return (
    <>
      <h1>Postes de travail</h1>
      <p className="muted" style={{ marginTop: "-.6rem", maxWidth: 760 }}>
        Un poste est un appareil (ordinateur, tablette, téléphone) qui encaisse. Le gérant y fixe la caisse utilisée : sur l&apos;écran de vente,
        un vendeur ne peut plus en changer. Seul un gérant peut modifier l&apos;affectation.
      </p>
      {ok && <p className="ok">✅ Enregistré</p>}

      <div className="card" style={{ marginBottom: "1.2rem" }}>
        <h2 style={{ marginTop: 0 }}>Cet appareil</h2>
        {here ? (
          <p style={{ margin: 0 }}>Cet appareil est déclaré comme <b>{here.name}</b>, avec la caisse <b>{label(here.caisseCode)}</b>.</p>
        ) : (
          <form action={declarePoste} className="row" style={{ alignItems: "flex-end" }}>
            <div className="field" style={{ flex: 1, minWidth: 200, margin: 0 }}>
              <label htmlFor="name">Nom du poste</label>
              <input id="name" name="name" placeholder="ex. Tablette du comptoir" required maxLength={40} />
            </div>
            <div className="field" style={{ minWidth: 200, margin: 0 }}>
              <label htmlFor="caisseCode">Caisse affectée</label>
              <select id="caisseCode" name="caisseCode">
                {caisses.filter((c) => !c.unavailable).map((c) => <option key={c.code} value={c.code}>{c.code} · {c.label}</option>)}
              </select>
            </div>
            <button className="btn btn-primary">Déclarer cet appareil</button>
          </form>
        )}
      </div>

      <h2>Postes déclarés</h2>
      {!postes.length ? (
        <p className="muted">Aucun poste déclaré. Ouvre cette page sur chaque appareil de caisse pour le déclarer.</p>
      ) : (
        <table className="list">
          <thead><tr><th>Poste</th><th>Caisse affectée</th><th>Dernière modification</th><th /></tr></thead>
          <tbody>
            {postes.map((p) => (
              <tr key={p.id}>
                <td colSpan={2}>
                  <form action={updatePoste} className="row" style={{ flexWrap: "nowrap" }}>
                    <input type="hidden" name="id" value={p.id} />
                    <input name="name" defaultValue={p.name} maxLength={40} style={{ minWidth: 160 }} aria-label="Nom du poste" />
                    <select name="caisseCode" defaultValue={p.caisseCode} aria-label="Caisse affectée" style={{ minWidth: 170 }}>
                      {caisses.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.label}{c.unavailable ? " (indisponible)" : ""}</option>)}
                    </select>
                    <button className="btn">Enregistrer</button>
                    {here?.id === p.id && <span className="badge">cet appareil</span>}
                  </form>
                </td>
                <td className="muted">{fmt(p.updatedAt)} par {p.updatedBy}</td>
                <td className="num">
                  <form action={removePoste}>
                    <input type="hidden" name="id" value={p.id} />
                    <button className="btn btn-danger">Retirer</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
