import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { deviseTenue, devisesReglees, toutesDevises } from "@/lib/devises";
import { enregistrerDevises } from "./actions";
import { DevisesListe } from "./DevisesListe";

/** Paramètres › Caisses › Devises : toutes les devises (ISO 4217), celles utilisées par le commerce et acceptées en caisse. */
export default async function Devises({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant, ecrire } = await requireManager();
  const { ok } = await searchParams;
  const r = devisesReglees(tenant.settings);
  const tenue = deviseTenue(tenant.settings);
  const lignes = toutesDevises()
    .map((d) => ({ ...d, active: !!r[d.code]?.active || d.code === tenue, caisse: !!r[d.code]?.caisse, taux: r[d.code]?.taux, tenue: d.code === tenue }))
    // Devise de tenue, puis devises utilisées, puis les autres, par code.
    .sort((a, b) => Number(b.tenue) - Number(a.tenue) || Number(b.active) - Number(a.active) || a.code.localeCompare(b.code));
  return (
    <>
      <div className="row">
        <h1>Devises</h1>
        <span className="spacer" />
        <Link className="btn" href="/app/parametres/devises/taux">Taux de devises</Link>
      </div>
      {ok && <p className="ok">✅ Enregistré</p>}
      <form action={enregistrerDevises}>
        <DevisesListe lignes={lignes} ecrire={ecrire} />
      </form>
    </>
  );
}
