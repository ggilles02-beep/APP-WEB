import { FUSEAU } from "@/lib/fuseau";
import { libellePaiement } from "@/lib/modes-paiement";
import { ChoixCaisse } from "@/components/ChoixCaisse";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { perimetreVentes, ticketsDuPerimetre } from "@/lib/ventes-perimetre";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { PAYMENT_LABELS } from "@/lib/metiers";
import { listEncaissements, readFilters, todayParis } from "@/lib/encaissements";

const ICONS: Record<string, string> = { especes: "💶", cb: "💳", cheque: "🧾", ticket_resto: "🍽️", avoir: "🎟️" };

export default async function EncaissementsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { tenant, d } = await requireUser();
  const sp = await searchParams;
  const f = readFilters(sp);
  // Établissements choisis (GYL 10 déc. : un, plusieurs ou tous).
  const per = await perimetreVentes(tenant.settings, d, typeof sp.etab === "string" ? sp.etab : undefined, typeof sp.caisse === "string" ? sp.caisse : undefined);
  const ids = await ticketsDuPerimetre(tenant.id, tenant.settings, per, f.from, f.to);
  const garde = ids ? new Set(ids) : null;
  const rows = (await listEncaissements(tenant.id, f)).filter((r) => !garde || garde.has(r.saleId));

  const byMethod: Record<string, { total: number; count: number }> = {};
  for (const m of tenant.settings.paymentMethods) byMethod[m] = { total: 0, count: 0 };
  for (const r of rows) {
    byMethod[r.method] ??= { total: 0, count: 0 };
    byMethod[r.method].total += r.amount;
    byMethod[r.method].count += 1;
  }
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const tickets = new Set(rows.map((r) => r.saleId)).size;
  const qs = new URLSearchParams({ du: f.from, au: f.to, ...(f.method ? { moyen: f.method } : {}), ...(per.param ? { etab: per.param } : {}), ...(per.caisse ? { caisse: per.caisse } : {}) });
  const fmtDate = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("fr-FR");

  return (
    <>
      <div className="row">
        <h1>Encaissements</h1>
        <span className="muted" style={{ fontSize: ".85rem" }}>
          {f.from === f.to
            ? f.from === todayParis() ? "Aujourd'hui" : `Le ${fmtDate(f.from)}`
            : `Du ${fmtDate(f.from)} au ${fmtDate(f.to)}`}
          {" "}— {tickets} ticket(s)
        </span>
        <span className="spacer" />
        <a className="btn" href={`/app/encaissements-export?${qs}`}>⬇ Exporter (Excel)</a>
      </div>

      <form data-filtres className="card row filtres filtres-1l" style={{ marginBottom: ".5rem" }}>
        <div>
          <label>Du</label>
          <input type="date" name="du" defaultValue={f.from} />
        </div>
        <div>
          <label>Au</label>
          <input type="date" name="au" defaultValue={f.to} />
        </div>
        <div>
          <label>Moyen de paiement</label>
          <select name="moyen" defaultValue={f.method}>
            <option value="">Tous</option>
            {Object.keys(byMethod).map((m) => (
              <option key={m} value={m}>{libellePaiement(tenant.settings, m)}</option>
            ))}
          </select>
        </div>
        {per.autres && <ChoixEtablissements options={per.visibles} value={per.choix} />}
        <ChoixCaisse caisses={per.caisses} value={per.caisse} />
        <Link className="btn" href="/app/encaissements">Aujourd&apos;hui</Link>
      </form>

      <div className="stats">
        <div className="card stat" style={{ borderColor: "#0e3a5f" }}>
          <div className="muted">Total encaissé</div>
          <div className="value">{euros(total)}</div>
        </div>
        {Object.entries(byMethod)
          .filter(([m]) => !f.method || m === f.method)
          .map(([m, v]) => (
            <div key={m} className="card stat">
              <div className="muted">{ICONS[m] ?? "•"} {libellePaiement(tenant.settings, m)}</div>
              <div className="value">{euros(v.total)}</div>
              <div className="muted">{v.count} paiement(s)</div>
            </div>
          ))}
      </div>

      <ZoneAjustee>
        <table className="list">
          <thead>
            <tr>
              <th>Heure</th>
              <th>Ticket</th>
              <th>Moyen</th>
              <th>Vendeur</th>
              {per.caisses.length > 1 && <th>Caisse</th>}
              {tenant.settings.modules.clients && <th>Client</th>}
              {tenant.settings.modules.tables && <th>Table</th>}
              <th>Statut</th>
              <th className="num">Montant</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  {r.createdAt.toLocaleString("fr-FR", {
                    timeZone: FUSEAU,
                    ...(f.from === f.to ? { timeStyle: "short" } : { dateStyle: "short", timeStyle: "short" }),
                  })}
                </td>
                <td><Link href={`/app/ventes/${r.saleId}`}>N° {r.number}</Link></td>
                <td>{ICONS[r.method] ?? ""} {libellePaiement(tenant.settings, r.method)}</td>
                <td>{r.seller}</td>
                {per.caisses.length > 1 && <td>{r.caisse ?? ""}</td>}
                {tenant.settings.modules.clients && <td>{r.customer ?? "—"}</td>}
                {tenant.settings.modules.tables && <td>{r.extra.table ?? "—"}</td>}
                <td>
                  {r.closed ? (
                    <span className="badge">Clôturé</span>
                  ) : (
                    <span className="badge" style={{ background: "#ecfdf5", color: "#059669" }}>En caisse</span>
                  )}
                </td>
                <td className="num"><b>{euros(r.amount)}</b></td>
                <td className="num">
                  <a href={`/app/ticket/${r.saleId}`} target="_blank" rel="noreferrer" title="Réimprimer le ticket">🖨</a>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={10} className="muted">Aucun encaissement sur cette période.</td></tr>
            )}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
