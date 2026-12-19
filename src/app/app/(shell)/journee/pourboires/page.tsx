import { FUSEAU } from "@/lib/fuseau";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { pourboiresPeriode } from "@/lib/pourboires";

const jour = () => new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU });

/** Pourboires par serveur et par mode : carte = à reverser au personnel, espèces = déjà dans le tiroir. Hors chiffre d'affaires. */
export default async function Pourboires({ searchParams }: { searchParams: Promise<{ du?: string; au?: string }> }) {
  const { tenant } = await requireUser();
  if (tenant.metier === "detail") redirect("/app");
  const sp = await searchParams;
  const auj = jour();
  const du = /^\d{4}-\d{2}-\d{2}$/.test(sp.du ?? "") ? sp.du! : auj;
  const au = /^\d{4}-\d{2}-\d{2}$/.test(sp.au ?? "") ? sp.au! : du > auj ? du : auj;
  const r = await pourboiresPeriode(tenant.id, du, au);
  return (
    <>
      <h1>Pourboires</h1>
      <form data-filtres key={`${du}|${au}`} className="card row ach-filtres filtres-1l" style={{ alignItems: "center", marginBottom: "1rem" }}>
        <div className="field"><label htmlFor="p-du">Du</label><input id="p-du" type="date" name="du" defaultValue={du} /></div>
        <div className="field"><label htmlFor="p-au">Au</label><input id="p-au" type="date" name="au" defaultValue={au} /></div>
      </form>
      <ZoneAjustee>
        <table className="list">
          <thead><tr><th>Serveur</th><th className="num">Nombre</th><th className="num">Carte (à reverser)</th><th className="num">Espèces</th><th className="num">Total</th></tr></thead>
          <tbody>
            {r.serveurs.map((s) => <tr key={s.nom}><td>{s.nom}</td><td className="num">{s.n}</td><td className="num">{euros(s.carte)}</td><td className="num">{euros(s.especes)}</td><td className="num"><b>{euros(s.carte + s.especes)}</b></td></tr>)}
            {!r.serveurs.length && <tr><td colSpan={5} className="muted">Aucun pourboire sur la période.</td></tr>}
          </tbody>
          {r.serveurs.length > 0 && <tfoot><tr><td><b>Total</b></td><td className="num">{r.rows.length}</td><td className="num"><b>{euros(r.carte)}</b></td><td className="num"><b>{euros(r.especes)}</b></td><td className="num"><b>{euros(r.total)}</b></td></tr></tfoot>}
        </table>
      </ZoneAjustee>
    </>
  );
}
