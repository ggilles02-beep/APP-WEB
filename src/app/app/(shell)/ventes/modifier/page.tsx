import { libellePaiement } from "@/lib/modes-paiement";
import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { PAYMENT_LABELS } from "@/lib/metiers";
import { freeFields, freeFieldsLabel } from "@/lib/navigation";
import { getSaleDetail } from "@/lib/sale-detail";
import { annulerTicket, changerVendeur, modifierLibres, modifierReglement, rattacherClient } from "./actions";

const TITLES: Record<string, string> = {
  annulation: "Annulation d'un ticket",
  client: "Rattachement à un client",
  vendeur: "Modification du vendeur",
  reglement: "Modification des règlements",
};

export default async function ModifierPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { user, tenant, d: droits } = await requireUser();
  const sp = await searchParams;
  const action = sp.action && (TITLES[sp.action] || sp.action === "libres") ? sp.action : "annulation";
  const title = action === "libres" ? freeFieldsLabel(tenant.metier) : TITLES[action];
  const isManager = action === "annulation" ? droits.action("annulation") : droits.action("corrections");
  const needsManager = ["annulation", "vendeur", "reglement"].includes(action);

  const num = Number(sp.ticket);
  const sale = Number.isInteger(num) && num > 0
    ? await db.query.sales.findFirst({ where: and(eq(schema.sales.tenantId, tenant.id), eq(schema.sales.number, num)) })
    : undefined;
  const d = sale ? await getSaleDetail(tenant.id, sale.id) : null;
  const cancelledBy = sale
    ? await db.query.sales.findFirst({ where: and(eq(schema.sales.tenantId, tenant.id), eq(schema.sales.cancelsSaleId, sale.id)) })
    : undefined;

  return (
    <>
      <h1>{title}</h1>
      <form className="card row" style={{ marginBottom: "1rem", alignItems: "flex-end" }}>
        <input type="hidden" name="action" value={action} />
        <div>
          <label>N° de ticket</label>
          <input name="ticket" type="number" min={1} defaultValue={sp.ticket} autoFocus style={{ width: 160 }} />
        </div>
        <button className="btn btn-primary">Rechercher</button>
        <Link className="btn" href={`/app/ventes`}>Voir la liste des tickets</Link>
      </form>

      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      {sp.ticket && !sale && <p className="error">Aucun ticket N° {sp.ticket}.</p>}
      {needsManager && !isManager && <p className="error">Ton profil ne permet pas cette opération (Paramètres &gt; Administration &gt; Droits et autorisations).</p>}

      {sale && d && (
        <div className="grid2" style={{ gap: "1.5rem", alignItems: "start" }}>
          <div className="card">
            <div className="row">
              <h2 style={{ margin: 0 }}>Ticket N° {sale.number}</h2>
              <span className="spacer" />
              <Link href={`/app/ventes/${sale.id}`}>Détail</Link>
            </div>
            <p className="muted">
              {sale.createdAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })} — {d.user?.name}
              {d.customer && <> — {d.customer.name}</>}
            </p>
            {sale.cancelsSaleId && <p className="badge" style={{ background: "#fef2f2", color: "#dc2626" }}>Ticket d&apos;annulation ({sale.extra.annulation})</p>}
            {cancelledBy && <p className="badge" style={{ background: "#fef2f2", color: "#dc2626" }}>Annulé par le ticket N° {cancelledBy.number}</p>}
            <table className="list">
              <tbody>
                {d.lines.map((l) => (
                  <tr key={l.id}><td>{l.quantity.toLocaleString("fr-FR")} × {l.label}</td><td className="num">{euros(l.totalCents)}</td></tr>
                ))}
                <tr><td><b>Total</b></td><td className="num"><b>{euros(sale.totalCents)}</b></td></tr>
              </tbody>
            </table>
          </div>

          <div className="card">
            {action === "annulation" && (
              sale.cancelsSaleId || cancelledBy ? (
                <p className="muted">Ce ticket ne peut pas être annulé.</p>
              ) : (
                <form action={annulerTicket}>
                  <input type="hidden" name="saleId" value={sale.id} />
                  <p>
                    Un <b>ticket d&apos;annulation</b> de <b>{euros(-sale.totalCents)}</b> va être créé. Le ticket d&apos;origine reste
                    conservé (obligation légale), et les articles sont remis en stock.
                  </p>
                  <div className="field"><label>Motif</label><input name="motif" placeholder="Ex. : erreur de saisie, retour client…" /></div>
                  <button className="btn btn-primary" disabled={!isManager} style={{ background: "#dc2626", borderColor: "#dc2626" }}>Annuler le ticket</button>
                </form>
              )
            )}

            {action === "client" && <ClientForm saleId={sale.id} current={sale.customerId} tenantId={tenant.id} />}

            {action === "vendeur" && <VendeurForm saleId={sale.id} current={sale.userId} tenantId={tenant.id} disabled={!isManager} />}

            {action === "libres" && (
              <form action={modifierLibres}>
                <input type="hidden" name="saleId" value={sale.id} />
                {freeFields(tenant.metier, tenant.settings).map((f) => (
                  <div className="field" key={f.key}>
                    <label>{f.label}</label>
                    {f.options ? (
                      <select name={`f_${f.key}`} defaultValue={sale.extra[f.key] ?? ""}>
                        <option value="">—</option>
                        {f.options.map((o) => <option key={o}>{o}</option>)}
                      </select>
                    ) : (
                      <input name={`f_${f.key}`} defaultValue={sale.extra[f.key] ?? ""} />
                    )}
                  </div>
                ))}
                <button className="btn btn-primary">Enregistrer</button>
              </form>
            )}

            {action === "reglement" && (
              sale.closureId ? (
                <p className="muted">La journée de ce ticket est clôturée : ses règlements ne sont plus modifiables.</p>
              ) : (
                <>
                  <p className="muted">Corrige le moyen de paiement en cas d&apos;erreur de saisie (le montant ne change pas).</p>
                  {d.payments.map((p) => (
                    <form key={p.id} action={modifierReglement} className="row" style={{ marginBottom: ".5rem" }}>
                      <input type="hidden" name="saleId" value={sale.id} />
                      <input type="hidden" name="paymentId" value={p.id} />
                      <b style={{ minWidth: 90 }}>{euros(p.amountCents)}</b>
                      <select name="method" defaultValue={p.method} style={{ flex: 1 }}>
                        {tenant.settings.paymentMethods.map((m) => <option key={m} value={m}>{libellePaiement(tenant.settings, m)}</option>)}
                      </select>
                      <button className="btn btn-primary" disabled={!isManager}>Modifier</button>
                    </form>
                  ))}
                </>
              )
            )}
          </div>
        </div>
      )}
    </>
  );
}

async function ClientForm({ saleId, current, tenantId }: { saleId: string; current: string | null; tenantId: string }) {
  const customers = await db.query.customers.findMany({ where: and(eq(schema.customers.tenantId, tenantId), eq(schema.customers.type, "client")), orderBy: asc(schema.customers.name) });
  return (
    <form action={rattacherClient}>
      <input type="hidden" name="saleId" value={saleId} />
      <div className="field">
        <label>Client</label>
        <select name="customerId" defaultValue={current ?? ""}>
          <option value="">— Aucun —</option>
          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` (${c.phone})` : ""}</option>)}
        </select>
      </div>
      <div className="row">
        <button className="btn btn-primary">Rattacher</button>
        <Link href="/app/clients?edit=new">+ Créer un client</Link>
      </div>
    </form>
  );
}

async function VendeurForm({ saleId, current, tenantId, disabled }: { saleId: string; current: string | null; tenantId: string; disabled: boolean }) {
  const users = await db.query.users.findMany({ where: eq(schema.users.tenantId, tenantId), orderBy: asc(schema.users.name) });
  return (
    <form action={changerVendeur}>
      <input type="hidden" name="saleId" value={saleId} />
      <div className="field">
        <label>Vendeur</label>
        <select name="userId" defaultValue={current ?? ""}>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </div>
      <button className="btn btn-primary" disabled={disabled}>Changer le vendeur</button>
    </form>
  );
}
