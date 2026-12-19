import { construireFec, fecReglages } from "@/lib/fec";
import { soc, SOCIETE_BASE } from "@/lib/societe";
import type { TenantSettings } from "@/lib/metiers";
import { saveFec } from "../actions";

const valide = (d: string | undefined) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : "");

/** Fichier des écritures comptables (FEC) : réglages, vérification avant export, téléchargement. Réservé au gérant (la page l'exige déjà). */
export async function FecPage({ s, tenantId, du, au }: { s: TenantSettings; tenantId: string; du?: string; au?: string }) {
  const R = fecReglages(s);
  const debut = valide(du) || String(soc(s, "dates", "exerciceDebut") ?? "") || `${new Date().getFullYear()}-01-01`;
  const fin = valide(au) || String(soc(s, "dates", "exerciceFin") ?? "") || `${new Date().getFullYear()}-12-31`;
  const verif = du && au ? await construireFec(tenantId, s, debut, fin < debut ? debut : fin) : null;
  const erreurs = verif?.controles.filter((c) => c.niveau === "erreur").length ?? 0;
  const F = ({ n, l, v, court }: { n: string; l: string; v: string; court?: boolean }) => (
    <div className="field" style={{ flex: "none" }}><label htmlFor={`fec-${n}`}>{l}</label><input id={`fec-${n}`} name={n} defaultValue={v} className={court ? "champ-court" : undefined} style={court ? { width: "6ch", flex: "none" } : { width: "11ch", flex: "none" }} /></div>
  );
  return (
    <>
      <div className="card soc-card">
        <h2>Exporter le FEC</h2>
        <form method="get" action={`${SOCIETE_BASE}/fec`} className="row filtres-1l" style={{ alignItems: "flex-end" }}>
          <div className="field"><label htmlFor="fec-du">Début de l&apos;exercice</label><input id="fec-du" type="date" name="du" defaultValue={debut} required /></div>
          <div className="field"><label htmlFor="fec-au">Fin de l&apos;exercice</label><input id="fec-au" type="date" name="au" defaultValue={fin} required /></div>
          <button className="btn btn-primary">Vérifier</button>
          {verif && <a className={`btn${erreurs ? " disabled" : ""}`} aria-disabled={erreurs ? true : undefined} href={erreurs ? undefined : `/app/fec?du=${debut}&au=${fin}`} style={erreurs ? { pointerEvents: "none", opacity: 0.5 } : undefined}>Télécharger le FEC{verif.definitif ? "" : " (provisoire)"}</a>}
        </form>
        {verif && (
          <>
            <p style={{ margin: ".6rem 0 .3rem" }}>
              <b>{verif.ecritures.length}</b> écriture(s) · tickets {verif.stats.tickets} · pièces de négoce {verif.stats.negoce} · achats {verif.stats.achats} · règlements {verif.stats.reglements} · opérations de caisse {verif.stats.operations}
            </p>
            <ul className="fec-controles">
              {verif.controles.map((c, i) => (
                <li key={i} className={`fec-${c.niveau}`}><b>{c.niveau === "ok" ? "OK" : c.niveau === "alerte" ? "À voir" : "Erreur"}</b> {c.texte}</li>
              ))}
            </ul>
          </>
        )}
      </div>
      <form action={saveFec} className="card soc-card">
        <h2>Journaux et comptes du FEC</h2>
        <div className="row filtres-1l" style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
          <F n="journalVE" l="Ventes caisse" v={R.journalVE} court /><F n="journalVN" l="Ventes négoce" v={R.journalVN} court /><F n="journalHA" l="Achats" v={R.journalHA} court /><F n="journalBQ" l="Règlements" v={R.journalBQ} court /><F n="journalOD" l="Opérations diverses" v={R.journalOD} court />
        </div>
        <div className="row filtres-1l" style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
          <F n="compteAchat" l="Achats (défaut)" v={R.compteAchat} /><F n="compteTvaAchat" l="TVA déductible" v={R.compteTvaAchat} /><F n="compteBanque" l="Banque" v={R.compteBanque} /><F n="compteAttente" l="Attente (opérations de caisse)" v={R.compteAttente} /><F n="compteAcompte" l="Acomptes et arrhes" v={R.compteAcompte} />
          <button className="btn btn-primary">Enregistrer</button>
        </div>
      </form>
    </>
  );
}
