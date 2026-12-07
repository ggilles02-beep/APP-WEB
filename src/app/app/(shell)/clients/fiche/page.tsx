import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { DEFAULT_LOYALTY } from "@/lib/metiers";
import { CustomFieldInputs } from "@/components/CustomFieldInputs";
import { anonymizeCustomer, saveCustomer, utiliserRecompense } from "../actions";

// Vue 360 d'un client : identité, consentements, fidélité, statistiques, historique et articles achetés.
export default async function FicheClient({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { user, tenant } = await requireRight("clients");
  const sp = await searchParams;
  const id = sp.id && /^[0-9a-f-]{36}$/i.test(sp.id) ? sp.id : undefined;
  const c = id
    ? await db.query.customers.findFirst({ where: and(eq(schema.customers.id, id), eq(schema.customers.tenantId, tenant.id)) })
    : undefined;
  if (id && !c) notFound();
  const loyalty = { ...DEFAULT_LOYALTY, ...tenant.settings.loyalty };

  const sales = c
    ? await db.query.sales.findMany({
        where: and(eq(schema.sales.customerId, c.id), eq(schema.sales.tenantId, tenant.id)),
        orderBy: desc(schema.sales.createdAt),
        limit: 50,
      })
    : [];
  const bought = c
    ? await db
        .select({
          label: schema.saleLines.label,
          qty: sql<number>`sum(${schema.saleLines.quantity})::float`,
          total: sql<number>`sum(${schema.saleLines.totalCents})::int`,
          last: sql<Date>`max(${schema.sales.createdAt})`,
        })
        .from(schema.saleLines)
        .innerJoin(schema.sales, eq(schema.sales.id, schema.saleLines.saleId))
        .where(and(eq(schema.sales.customerId, c.id), eq(schema.sales.tenantId, tenant.id)))
        .groupBy(schema.saleLines.label)
        .having(sql`sum(${schema.saleLines.quantity}) > 0`)
        .orderBy(desc(sql`sum(${schema.saleLines.totalCents})`))
    : [];
  const real = sales.filter((s) => !s.cancelsSaleId);
  const total = sales.reduce((a, s) => a + s.totalCents, 0);
  const visits = real.length;

  return (
    <>
      <div className="row">
        <h1>{c ? c.name : "Nouveau client"}</h1>
        {c?.status === "prospect" && <span className="badge" style={{ background: "#fef3c7", color: "#92400e" }}>Prospect</span>}
        <span className="spacer" />
        {c && <a className="btn" href={`/app/clients/export?id=${c.id}`}>⬇ Exporter ses données (RGPD)</a>}
        <Link className="btn" href="/app/clients">← Fichier clients</Link>
      </div>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      {c?.anonymizedAt && <p className="error">Client anonymisé le {c.anonymizedAt.toLocaleDateString("fr-FR")} : ses données personnelles ont été effacées.</p>}

      {c && (
        <div className="stats">
          <div className="card stat"><div className="muted">Chiffre d&apos;affaires</div><div className="value">{euros(total)}</div></div>
          <div className="card stat"><div className="muted">Visites</div><div className="value">{visits}</div></div>
          <div className="card stat"><div className="muted">Panier moyen</div><div className="value">{euros(visits ? Math.round(total / visits) : 0)}</div></div>
          <div className="card stat"><div className="muted">Dernière visite</div><div className="value" style={{ fontSize: "1.2rem" }}>{real[0] ? real[0].createdAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" }) : "—"}</div></div>
          {loyalty.enabled && (
            <div className="card stat">
              <div className="muted">Points fidélité</div>
              <div className="value">{c.loyaltyPoints}</div>
              <div className="muted">Récompense à {loyalty.threshold} pts</div>
              {c.loyaltyPoints >= loyalty.threshold && (
                <form action={utiliserRecompense}><input type="hidden" name="id" value={c.id} /><button className="btn" style={{ marginTop: ".4rem" }}>🎁 Utiliser {euros(loyalty.rewardCents)}</button></form>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid2" style={{ gap: "1.5rem", alignItems: "start" }}>
        <form action={saveCustomer} className="card">
          <h2 style={{ marginTop: 0 }}>Identité</h2>
          <input type="hidden" name="id" value={c?.id ?? ""} />
          <div className="grid2">
            <div className="field"><label>Nom</label><input name="name" required defaultValue={c?.name} /></div>
            <div className="field">
              <label>Type</label>
              <select name="status" defaultValue={c?.status ?? "client"}><option value="client">Client</option><option value="prospect">Prospect</option></select>
            </div>
            <div className="field"><label>Téléphone</label><input name="phone" defaultValue={c?.phone ?? ""} /></div>
            <div className="field"><label>E-mail</label><input name="email" type="email" defaultValue={c?.email ?? ""} /></div>
            <div className="field"><label>N° carte fidélité</label><input name="loyaltyCard" defaultValue={c?.loyaltyCard ?? ""} /></div>
            <div className="field"><label>Notes</label><input name="notes" defaultValue={c?.notes ?? ""} /></div>
          </div>
          <CustomFieldInputs fields={tenant.settings.customerFields.filter((f) => f.key !== "carte_fidelite")} values={c?.attributes ?? {}} />
          <label className="row" style={{ fontWeight: 400, alignItems: "flex-start", flexWrap: "nowrap" }}>
            <input type="checkbox" name="marketingConsent" defaultChecked={c?.marketingConsent} style={{ marginTop: 4 }} />
            <span>
              Le client accepte de recevoir des offres commerciales (e-mail, SMS).
              {c?.marketingConsentAt && <span className="muted"> Consentement donné le {c.marketingConsentAt.toLocaleDateString("fr-FR")}.</span>}
            </span>
          </label>
          <div className="row" style={{ marginTop: "1rem" }}><button className="btn btn-primary">Enregistrer</button></div>
        </form>

        {c && (
          <div>
            <h2 style={{ marginTop: 0 }}>Historique des achats</h2>
            <table className="list">
              <thead><tr><th>Ticket</th><th>Date</th><th className="num">Montant</th></tr></thead>
              <tbody>
                {sales.map((s) => (
                  <tr key={s.id} style={s.cancelsSaleId ? { color: "#dc2626" } : undefined}>
                    <td><Link href={`/app/ventes/${s.id}`}>N° {s.number}</Link>{s.cancelsSaleId && " (annulation)"}</td>
                    <td>{s.createdAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</td>
                    <td className="num">{euros(s.totalCents)}</td>
                  </tr>
                ))}
                {!sales.length && <tr><td colSpan={3} className="muted">Aucun achat.</td></tr>}
              </tbody>
            </table>
            <h2>Articles achetés</h2>
            <table className="list">
              <thead><tr><th>Article</th><th className="num">Qté</th><th className="num">Total</th><th>Dernier achat</th></tr></thead>
              <tbody>
                {bought.map((b) => (
                  <tr key={b.label}>
                    <td>{b.label}</td>
                    <td className="num">{b.qty.toLocaleString("fr-FR")}</td>
                    <td className="num">{euros(b.total)}</td>
                    <td>{new Date(b.last).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</td>
                  </tr>
                ))}
                {!bought.length && <tr><td colSpan={4} className="muted">Aucun article.</td></tr>}
              </tbody>
            </table>
            {user.role === "gerant" && !c.anonymizedAt && (
              <form action={anonymizeCustomer} className="card" style={{ marginTop: "1.5rem", borderColor: "#fecaca" }}>
                <input type="hidden" name="id" value={c.id} />
                <b>Droit à l&apos;effacement (RGPD)</b>
                <p className="muted">Efface définitivement le nom, les coordonnées et les notes. Les tickets restent conservés de façon anonyme (obligation comptable).</p>
                <button className="btn btn-danger">Anonymiser ce client</button>
              </form>
            )}
          </div>
        )}
      </div>
    </>
  );
}
