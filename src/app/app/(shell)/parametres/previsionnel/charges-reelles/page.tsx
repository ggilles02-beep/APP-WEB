import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { PrevOnglets } from "@/components/PrevOnglets";
import { MOIS, chargePrevue, eur, lireCharges, moisCle, moisEcoules, realise, serieReel } from "@/lib/previsionnel";
import { enregistrerChargesReelles } from "../actions";

/** Suivi du réel : montant constaté de chaque charge, mois par mois (le prévu est affiché en gris). */
export default async function ChargesReelles({ searchParams }: { searchParams: Promise<{ annee?: string; ok?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const annee = Number(sp.annee) || new Date().getFullYear();
  const [{ list, reel }, R] = await Promise.all([lireCharges(tenant.id, annee), realise(tenant, annee)]);
  const ca = serieReel(R, "ca_ht", "");
  const ecoules = moisEcoules(annee);
  const actives = list.filter((c) => c.actif);
  return (
    <>
      <h1>Prévisionnel : charges réelles {annee}</h1>
      <div className="onglets-bloc">
      <PrevOnglets zone="parametres" actif="reelles" />
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      <p className="muted">Saisis le montant HT réellement payé (en euros). En gris : le prévu (les charges variables sont calculées sur le CA réel). Un mois écoulé sans montant reprend le prévu dans les calculs, et une alerte le signale. Laisse vide pour « non pointé ».
        {" "}<Link href={`?annee=${annee - 1}`}>← {annee - 1}</Link> · <Link href={`?annee=${annee + 1}`}>{annee + 1} →</Link></p>
      {actives.length ? (
        <form action={enregistrerChargesReelles}>
          <input type="hidden" name="annee" value={annee} />
          <div className="grille-scroll">
            <table className="list grille-saisie prev-grille">
              <thead><tr><th>Charge</th>{MOIS.map((m, i) => <th key={m} className="num" style={i < ecoules ? undefined : { color: "#98a2b3" }}>{m}</th>)}</tr></thead>
              <tbody>
                {actives.map((c) => (
                  <tr key={c.id}>
                    <td><input type="hidden" name="charge" value={c.id} /><b>{c.libelle}</b><div className="muted" style={{ fontSize: ".75rem" }}>{c.categorie}</div></td>
                    {MOIS.map((m, i) => {
                      const r = reel.get(`${c.id}|${moisCle(annee, i)}`);
                      const p = chargePrevue(c, annee, i, ca[i]);
                      return <td key={m} className="num"><input name={`r_${c.id}_${i}`} defaultValue={r !== undefined ? String(r / 100).replace(".", ",") : ""} placeholder={p ? String(Math.round(p / 100)) : ""} inputMode="decimal" aria-label={`${c.libelle} ${m}`} style={{ width: 76, textAlign: "right" }} /></td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="soc-actions" style={{ marginTop: ".8rem" }}><button className="btn btn-primary">Enregistrer les charges réelles</button></div>
          <p className="muted" style={{ fontSize: ".85rem" }}>Total pointé sur l&apos;année : {eur([...reel.values()].reduce((a, b) => a + b, 0))} HT.</p>
        </form>
      ) : <p className="card muted">Crée d&apos;abord les charges dans l&apos;onglet <Link href="/app/parametres/previsionnel/charges">Charges prévues</Link>.</p>}
      </div>
    </>
  );
}
