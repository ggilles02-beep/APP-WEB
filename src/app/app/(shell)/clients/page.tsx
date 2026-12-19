import { FUSEAU } from "@/lib/fuseau";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq, ilike, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ q?: string; statut?: string; edit?: string }> }) {
  const { tenant } = await requireRight("clients");
  const { q = "", statut = "", edit } = await searchParams;
  if (edit === "new") redirect("/app/clients/fiche");
  const c = schema.customers;
  const conds = [eq(c.tenantId, tenant.id), eq(c.type, "client")];
  if (statut) conds.push(eq(c.status, statut));
  if (q) conds.push(or(ilike(c.name, `%${q}%`), ilike(c.phone, `%${q}%`), ilike(c.email, `%${q}%`), ilike(c.loyaltyCard, `%${q}%`), ilike(c.code, `%${q}%`), sql`${c.profile}->>'codeAux' ilike ${`%${q}%`}`)!);

  const list = await db
    .select({
      id: c.id, name: c.name, email: c.email, phone: c.phone, status: c.status, points: c.loyaltyPoints,
      consent: c.marketingConsent, anonymized: c.anonymizedAt, code: c.code, aux: sql<string>`coalesce(${c.profile}->>'codeAux','')`, kind: c.kind, closed: c.closed,
      visits: sql<number>`count(${schema.sales.id}) filter (where ${schema.sales.cancelsSaleId} is null)::int`,
      total: sql<number>`coalesce(sum(${schema.sales.totalCents}),0)::int`,
      last: sql<Date | null>`max(${schema.sales.createdAt})`,
    })
    .from(c)
    .leftJoin(schema.sales, eq(schema.sales.customerId, c.id))
    .where(and(...conds))
    .groupBy(c.id)
    .orderBy(asc(c.name));

  return (
    <>
      <div className="row">
        <h1>Fichier clients</h1>
        <span className="spacer" />
        <Link className="btn btn-primary" href="/app/clients/fiche">+ Nouveau client</Link>
      </div>
      <form data-filtres className="card row" style={{ marginBottom: "1rem", alignItems: "flex-end" }}>
        <div style={{ flex: 1 }}><label>Nom, téléphone, e-mail ou carte</label><input name="q" defaultValue={q} placeholder="Rechercher…" /></div>
        <div>
          <label>Type</label>
          <select name="statut" defaultValue={statut}>
            <option value="">Clients et prospects</option>
            <option value="client">Clients</option>
            <option value="prospect">Prospects</option>
          </select>
        </div>
      </form>
      <ZoneAjustee>
        <table className="list">
          <thead>
            <tr><th>Code</th><th>Aux.</th><th>Nom</th><th>Type</th><th>Téléphone</th><th>E-mail</th><th className="num">Visites</th><th className="num">CA total</th><th>Dernier achat</th>{tenant.settings.loyalty?.enabled && <th className="num">Points</th>}<th>Contact OK</th></tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id} style={r.anonymized ? { opacity: 0.5 } : undefined}>
                <td className="muted">{r.code}</td>
                <td className="muted">{r.aux}</td>
                <td><Link href={`/app/clients/fiche?id=${r.id}`}>{r.name}</Link>{r.kind === "entreprise" && <small className="muted"> · entreprise</small>}{r.closed && <small style={{ color: "#dc2626" }}> · fermé</small>}</td>
                <td>{r.status === "prospect" ? <span className="badge" style={{ background: "#fef3c7", color: "#92400e" }}>Prospect</span> : <span className="badge">Client</span>}</td>
                <td>{r.phone}</td>
                <td>{r.email}</td>
                <td className="num">{r.visits}</td>
                <td className="num">{euros(r.total)}</td>
                <td>{r.last ? new Date(r.last).toLocaleDateString("fr-FR", { timeZone: FUSEAU }) : "—"}</td>
                {tenant.settings.loyalty?.enabled && <td className="num">{r.points}</td>}
                <td>{r.consent ? "✅" : "—"}</td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={11} className="muted">Aucun client trouvé.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
