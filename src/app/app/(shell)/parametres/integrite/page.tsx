import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { controlerChaines, controlerJournal } from "@/lib/integrite";
import { logEvent } from "@/lib/events";

/** Contrôle d'intégrité de la chaîne des tickets (NF525, étape 1) : lecture seule, gérant. */
export default async function Integrite() {
  const { user, tenant } = await requireUser();
  if (user.role !== "gerant") redirect("/app?refus=1");
  const r = await controlerChaines(tenant.id);
  const j = await controlerJournal(tenant.id);
  const total = r.caisses.reduce((s, c) => s + c.tickets, 0);
  const ruptures = r.caisses.reduce((s, c) => s + c.ruptures.length, 0) + j.ruptures.length;
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "controle", message: `Contrôle d'intégrité de la chaîne des tickets : ${total} ticket(s), ${ruptures} rupture(s)` });
  return (
    <>
      <h1>Contrôle d&apos;intégrité</h1>
      <p className={ruptures ? "error" : "ok"} role="status">{ruptures ? `${ruptures} anomalie(s) dans la chaîne des tickets.` : `Chaîne intacte : ${total} ticket(s) contrôlés sur ${r.caisses.length} caisse(s).`}</p>
      <div className="grille-scroll">
        <table className="list">
          <thead><tr><th>Caisse</th><th className="r">Tickets</th><th className="r">Premier</th><th className="r">Dernier</th><th>Résultat</th></tr></thead>
          <tbody>
            {r.caisses.map((c) => (
              <tr key={c.caisse}>
                <td>{c.caisse || "—"}</td><td className="r">{c.tickets}</td><td className="r">{c.premier}</td><td className="r">{c.dernier}</td>
                <td>{c.ok ? <span className="badge" style={{ background: "#dcfce7", color: "#166534" }}>Intacte</span> : <span className="badge" style={{ background: "#fef2f2", color: "#dc2626" }}>{c.ruptures.length} anomalie(s)</span>}</td>
              </tr>
            ))}
            {!r.caisses.length && <tr><td colSpan={5} className="muted">Aucun ticket.</td></tr>}
          </tbody>
        </table>
      </div>
      <h2 className="sv-titre">Journal des évènements</h2>
      <p className={j.ruptures.length ? "error" : "ok"} role="status">{j.ruptures.length ? `${j.ruptures.length} anomalie(s) dans le journal.` : `Journal intact : ${j.chaines} évènement(s) chaînés.`}{j.anciens > 0 ? ` ${j.anciens} évènement(s) d'avant la chaîne ne sont pas contrôlés.` : ""}{j.nonChaines > 0 ? ` ${j.nonChaines} évènement(s) récents sans empreinte.` : ""}</p>
      {ruptures > 0 && (
        <>
          <h2 className="sv-titre">Anomalies</h2>
          <div className="grille-scroll">
            <table className="list">
              <thead><tr><th>Ticket</th><th>Anomalie</th></tr></thead>
              <tbody>{[...r.caisses.flatMap((c) => c.ruptures), ...j.ruptures].slice(0, 100).map((x, i) => <tr key={i}><td>{x.ticket}</td><td className="rt-msg">{x.motif}</td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}
      {r.ancienne > 0 && <p className="muted">{r.ancienne} ticket(s) de l&apos;ancienne série unique ne sont pas contrôlés ici.</p>}
    </>
  );
}
