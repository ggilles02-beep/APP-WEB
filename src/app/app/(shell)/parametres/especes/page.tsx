import { requireManager } from "@/lib/auth";
import { DEFAULT_DENOMINATIONS } from "@/lib/metiers";
import { euros } from "@/lib/money";
import { saveEspeces } from "../actions";

export default async function Especes({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant } = await requireManager();
  const { ok } = await searchParams;
  const active = tenant.settings.cashDenominations ?? DEFAULT_DENOMINATIONS;
  return (
    <>
      <h1>Pièces et billets</h1>
      {ok && <p className="ok">✅ Enregistré</p>}
      <form action={saveEspeces} className="card" style={{ maxWidth: 560 }}>
        <p className="muted">Pièces et billets proposés pour le comptage du fond de caisse lors de la clôture.</p>
        <div className="grid2">
          {DEFAULT_DENOMINATIONS.map((d) => (
            <label key={d} className="row" style={{ fontWeight: 400 }}>
              <input type="checkbox" name={`d_${d}`} defaultChecked={active.includes(d)} /> {d >= 500 ? "Billet" : "Pièce"} de {euros(d)}
            </label>
          ))}
        </div>
        <div style={{ marginTop: "1rem" }}><button className="btn btn-primary">Enregistrer</button></div>
      </form>
    </>
  );
}
