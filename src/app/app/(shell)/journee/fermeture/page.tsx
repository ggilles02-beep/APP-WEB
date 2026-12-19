import { FUSEAU } from "@/lib/fuseau";
import { pourboiresDeJournee } from "@/lib/pourboires";
import Link from "next/link";
import { libellesPaiement } from "@/lib/modes-paiement";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { DEFAULT_DENOMINATIONS, caissesFor, optionsCaisse } from "@/lib/metiers";
import { euros } from "@/lib/money";
import { openTotals } from "@/lib/sales";
import { openDays, operationsDuJour } from "@/lib/journees";
import { libellePaiement } from "@/lib/modes-paiement";
import CashCount from "@/components/CashCount";
import { Totals } from "@/components/Totals";
import { reglage } from "@/lib/reglages-caisse";
import { fermerJournee, abandonnerAttente } from "../actions";
import { attenteDeCaisse, totalAttente } from "@/lib/attente";
import { BoutonConfirme } from "@/components/BoutonConfirme";

const fmt = (d: Date) => d.toLocaleString("fr-FR", { timeZone: FUSEAU, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default async function Fermeture({ searchParams }: { searchParams: Promise<{ id?: string; err?: string }> }) {
  const { user, tenant, d } = await requireUser();
  if (!d.action("cloture")) redirect("/app");
  const { id, err } = await searchParams;
  const open = await openDays(tenant.id);
  if (!open.length)
    return (
      <>
        <h1>Fermeture de journée</h1>
        <p className="muted">Aucune journée ouverte. <Link href="/app/journee/ouverture">Ouvrir une journée</Link> · <Link href="/app/journee/historique">Historique</Link></p>
      </>
    );
  const day = open.find((d) => d.id === id) ?? open[0];
  const t = await openTotals(tenant.id, day.id);
  const cash = t.byPayment.especes ?? 0;
  const ops = await operationsDuJour(tenant.id, day.id);
  const pb = await pourboiresDeJournee(tenant.id, day.id);
  // Les pourboires en espèces sont dans le tiroir : ils comptent pour le rapprochement, mais ne sont pas du chiffre d'affaires.
  const expected = day.openingFundCents + cash + ops.especes + pb.especes;
  const last = open.length === 1;
  const attente = await attenteDeCaisse(tenant.id, day.caisseCode);
  const caisseJour = caissesFor(tenant.settings).find((c) => c.code === day.caisseCode);
  const OF = optionsCaisse(caisseJour).fin;
  // Fiche caisse > Journée > Contrôle caisse : comptage, saisie en aveugle, n° d'enveloppe, écarts motivés.
  const controle = reglage<boolean>(caisseJour?.prefs, "controleCaisse") !== false;
  const aveugle = controle && reglage<boolean>(caisseJour?.prefs, "aveugle") === true;
  const enveloppe = controle && reglage<boolean>(caisseJour?.prefs, "enveloppe") === true;
  const motiver = controle && reglage<boolean>(caisseJour?.prefs, "motiverEcarts") === true;

  return (
    <>
      <h1>Fermeture de journée</h1>
      {open.length > 1 && (
        <div className="tabs">
          {open.map((d) => (
            <Link key={d.id} href={`/app/journee/fermeture?id=${d.id}`} className={`tab ${d.id === day.id ? "on" : ""}`}>{d.caisseLabel}</Link>
          ))}
        </div>
      )}
        {attente.length > 0 && (
          <div className="card" style={{ marginBottom: ".6rem", borderColor: "#f59e0b" }}>
            <p className={err === "attente" ? "error" : undefined} style={{ margin: "0 0 .4rem" }}><b>{attente.length} ticket(s) en attente : la fermeture est refusée tant qu&apos;il en reste.</b> Reprends-les en caisse ou abandonne-les.</p>
            <table className="list">
              <thead><tr><th>Heure</th><th>Jour</th><th>Table / client</th><th className="num">Lignes</th><th className="num">Montant</th><th></th></tr></thead>
              <tbody>{attente.map((t) => (
                <tr key={t.id}>
                  <td>{t.at}</td><td>{t.jour ? t.jour.split("-").reverse().join("/") : ""}</td>
                  <td>{[t.extra?.table ? `Table ${t.extra.table}` : "", t.customerId ? "client" : ""].filter(Boolean).join(" · ")}</td>
                  <td className="num">{t.lines.length}</td><td className="num">{euros(totalAttente(t))}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <Link className="btn" href="/app/caisse?attente=1">Reprendre</Link>{" "}
                    <form action={abandonnerAttente} style={{ display: "inline" }}><input type="hidden" name="ticket" value={t.id} /><input type="hidden" name="id" value={day.id} /><BoutonConfirme className="btn" message="Abandonner ce ticket en attente ? Il sera supprimé (action journalisée).">Abandonner</BoutonConfirme></form>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      <div className="card soc-card">
        <div className="day-head">
          <div><small className="muted">Caisse</small><b>{day.caisseLabel}</b></div>
          <div><small className="muted">Journée du</small><b>{day.workDate.split("-").reverse().join("/")}</b></div>
          <div><small className="muted">Ouverte</small><b>{fmt(day.openedAt)}</b><small className="muted">par {day.openedBy} · vendeur {day.sellerName}</small></div>
          <div><small className="muted">Ventes</small><b>{euros(t.totalCents)}</b><small className="muted">{t.salesCount} ticket(s)</small></div>
        </div>
        <table className="list" style={{ marginTop: "1rem" }}>
          <tbody>
            <tr><td>Fonds de caisse de départ</td><td className="num">{euros(day.openingFundCents)}</td></tr>
            <tr><td>Encaissements en espèces</td><td className="num">{euros(cash)}</td></tr>
            {ops.rows.length > 0 && <tr><td>Opérations de caisse en espèces</td><td className="num">{euros(ops.especes)}</td></tr>}
            {pb.especes > 0 && <tr><td>Pourboires en espèces (hors ventes, à remettre au personnel)</td><td className="num">{euros(pb.especes)}</td></tr>}
            {!aveugle && <tr><td><b>Espèces attendues dans le tiroir</b></td><td className="num"><b>{euros(expected)}</b></td></tr>}
          </tbody>
        </table>
        {pb.carte > 0 && <p className="muted" style={{ marginTop: ".6rem" }}>Pourboires réglés par carte : {euros(pb.carte)} à reverser au personnel (le terminal de paiement a encaissé ce montant en plus des ventes).</p>}
        {ops.rows.length > 0 && (
          <table className="list ops-jour" style={{ marginTop: "1rem" }}>
            <thead><tr><th>Opération de caisse</th><th>Heure</th><th>Règlement</th><th>Commentaire</th><th>Par</th><th className="num">Montant</th></tr></thead>
            <tbody>{ops.rows.map((o) => (
              <tr key={o.id}><td>{o.label}</td><td>{o.createdAt.toLocaleTimeString("fr-FR", { timeZone: FUSEAU, hour: "2-digit", minute: "2-digit" })}</td><td>{libellePaiement(tenant.settings, o.reglement)}</td><td>{o.commentaire ?? ""}</td><td>{o.userName ?? ""}</td><td className="num">{euros(ops.signe(o))}</td></tr>
            ))}</tbody>
          </table>
        )}
        {t.salesCount > 0 && <div style={{ marginTop: "1rem" }}><Totals byPayment={t.byPayment} byVat={t.byVat} labels={libellesPaiement(tenant.settings)} /></div>}

        {err === "comptage" && <p className="error">Comptage du tiroir obligatoire sur cette caisse.</p>}
        {err === "motif" && <p className="error">Écart de caisse : une remarque est obligatoire sur cette caisse.</p>}
        {err === "enveloppe" && <p className="error">Numéro d'enveloppe obligatoire.</p>}
        {err === "ecart" && <p className="error">Écart supérieur à {euros(OF.ecartTolereCents)} : remarque obligatoire.</p>}
        <form action={fermerJournee}>
          <input type="hidden" name="id" value={day.id} />
          {controle && <CashCount aveugle={aveugle} direct={reglage<boolean>(caisseJour?.prefs, "piecesBillets") === false}
            denominations={tenant.settings.cashDenominations ?? DEFAULT_DENOMINATIONS}
            expected={expected}
            title="Comptage du tiroir"
            hint="Compte tout le tiroir, fonds de caisse compris. L'écart est calculé avec les espèces attendues."
          />}
          {enveloppe && <div className="field" style={{ marginTop: "1rem" }}><label htmlFor="fe-env">N° d'enveloppe</label><input id="fe-env" name="enveloppe" maxLength={30} required /></div>}
          <div className="field" style={{ marginTop: "1rem" }}><label>Remarque{OF.ecartTolereCents > 0 || motiver ? "" : " (facultatif)"}</label><input name="note" maxLength={500} placeholder="Ex. billet abîmé, erreur de rendu…" /></div>
          <label className="chk">
            <input type="checkbox" name="z" defaultChecked={last && OF.zAuto} disabled={!last} />
            <span>
              Faire aussi la clôture Z
              <small>{last ? "C'est la dernière journée ouverte : le Z regroupe toutes les ventes non clôturées." : `Possible quand toutes les journées sont fermées (encore ouvertes : ${open.filter((d) => d.id !== day.id).map((d) => d.caisseLabel).join(", ")}).`}</small>
            </span>
          </label>
          <button className="btn btn-primary btn-lg" style={{ marginTop: ".6rem" }} disabled={attente.length > 0}>🔒 Fermer la journée</button>
        </form>
      </div>
    </>
  );
}
