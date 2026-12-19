import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { deviseTenue, devisesReglees, historiqueTaux, toutesDevises } from "@/lib/devises";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { enregistrerTaux } from "../actions";

const dt = (iso?: string) => (iso ? new Date(iso).toLocaleString("fr-FR", { timeZone: FUSEAU, dateStyle: "short", timeStyle: "short" }) : "");
const nb = (x: number, d = 6) => x.toLocaleString("fr-FR", { maximumFractionDigits: d });

/** Paramètres › Caisses › Taux de devises : 1 unité de la devise de tenue = taux × devise ; historique des changements. */
export default async function TauxDevises({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; code?: string }> }) {
  const { tenant, ecrire } = await requireManager();
  const sp = await searchParams;
  const r = devisesReglees(tenant.settings);
  const tenue = deviseTenue(tenant.settings);
  const infos = new Map(toutesDevises().map((d) => [d.code, d]));
  const actives = Object.entries(r).filter(([c, v]) => v.active && c !== tenue).sort(([a], [b]) => a.localeCompare(b));
  const histo = historiqueTaux(tenant.settings).filter((h) => !sp.code || h.code === sp.code).slice(0, 100);
  return (
    <>
      <div className="row">
        <h1>Taux de devises</h1>
        <span className="spacer" />
        <Link className="btn" href="/app/parametres/devises">Devises utilisées</Link>
      </div>
      {sp.ok !== undefined && <p className="ok">✅ {Number(sp.ok) > 0 ? `${sp.ok} taux mis à jour` : "Aucun taux modifié"}</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      <form action={enregistrerTaux}>
        <ZoneAjustee reserve={histo.length ? 220 : 40}>
          <table className="list">
            <thead><tr><th>Code</th><th>Devise</th><th className="num">1 {tenue} =</th><th className="num">1 devise = ({tenue})</th><th>Mis à jour le</th><th>Par</th><th /></tr></thead>
            <tbody>
              {actives.map(([c, v]) => (
                <tr key={c}>
                  <td><b>{c}</b></td>
                  <td>{infos.get(c)?.nom ?? c}</td>
                  <td className="num"><input name={`taux_${c}`} aria-label={`Taux ${c}`} inputMode="decimal" defaultValue={v.taux ? String(v.taux).replace(".", ",") : ""} disabled={!ecrire} style={{ width: "8rem", textAlign: "right" }} /> {infos.get(c)?.symbole ?? c}</td>
                  <td className="num">{v.taux ? nb(1 / v.taux) : ""}</td>
                  <td>{dt(v.majLe)}</td>
                  <td>{v.majPar ?? ""}</td>
                  <td><Link href={`?code=${c}`}>Historique</Link></td>
                </tr>
              ))}
              {!actives.length && <tr><td colSpan={7} className="muted">Aucune devise utilisée en plus de la devise de tenue.</td></tr>}
            </tbody>
          </table>
        </ZoneAjustee>
        {ecrire && actives.length > 0 && <div style={{ margin: ".5rem 0" }}><button className="btn btn-primary">Enregistrer les taux</button></div>}
      </form>
      {histo.length > 0 && (
        <>
          <h2 style={{ fontSize: ".95rem", margin: ".4rem 0" }}>Historique{sp.code ? ` · ${sp.code}` : ""}{sp.code && <Link href="?" style={{ marginLeft: ".5rem", fontWeight: 400 }}>Tout</Link>}</h2>
          <div className="grille-scroll" style={{ maxHeight: 180 }}>
            <table className="list">
              <thead><tr><th>Date</th><th>Code</th><th className="num">Taux</th><th>Par</th></tr></thead>
              <tbody>{histo.map((h, i) => <tr key={i}><td>{dt(h.le)}</td><td>{h.code}</td><td className="num">{nb(h.taux)}</td><td>{h.par}</td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
