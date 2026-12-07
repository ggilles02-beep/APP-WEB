import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { readCustomFields } from "@/lib/custom-fields";
import { CustomFieldInputs } from "@/components/CustomFieldInputs";

async function saveCustomer(form: FormData) {
  "use server";
  const { tenant } = await requireUser();
  const id = String(form.get("id") ?? "");
  const values = {
    name: String(form.get("name") ?? "").trim() || "Client",
    email: String(form.get("email") ?? "").trim() || null,
    phone: String(form.get("phone") ?? "").trim() || null,
    notes: String(form.get("notes") ?? "").trim() || null,
    attributes: readCustomFields(tenant.settings.customerFields, form),
  };
  if (id) {
    await db
      .update(schema.customers)
      .set(values)
      .where(and(eq(schema.customers.id, id), eq(schema.customers.tenantId, tenant.id)));
  } else {
    await db.insert(schema.customers).values({ ...values, tenantId: tenant.id });
  }
  revalidatePath("/app/clients");
  redirect("/app/clients");
}

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { tenant } = await requireUser();
  const { edit } = await searchParams;

  const list = await db
    .select({
      id: schema.customers.id,
      name: schema.customers.name,
      email: schema.customers.email,
      phone: schema.customers.phone,
      visits: sql<number>`count(${schema.sales.id})::int`,
      total: sql<number>`coalesce(sum(${schema.sales.totalCents}),0)::int`,
    })
    .from(schema.customers)
    .leftJoin(schema.sales, eq(schema.sales.customerId, schema.customers.id))
    .where(eq(schema.customers.tenantId, tenant.id))
    .groupBy(schema.customers.id)
    .orderBy(asc(schema.customers.name));

  const editing =
    edit && edit !== "new"
      ? await db.query.customers.findFirst({
          where: and(eq(schema.customers.id, edit), eq(schema.customers.tenantId, tenant.id)),
        })
      : undefined;
  const history = editing
    ? await db.query.sales.findMany({
        where: and(eq(schema.sales.customerId, editing.id), eq(schema.sales.tenantId, tenant.id)),
        orderBy: desc(schema.sales.createdAt),
        limit: 20,
      })
    : [];

  return (
    <>
      <div className="row">
        <h1>Clients</h1>
        <span className="spacer" />
        <Link className="btn btn-primary" href="/app/clients?edit=new">+ Nouveau client</Link>
      </div>

      {edit && (
        <form action={saveCustomer} className="card" style={{ marginBottom: "1.5rem" }}>
          <h2 style={{ marginTop: 0 }}>{editing ? editing.name : "Nouveau client"}</h2>
          <input type="hidden" name="id" value={editing?.id ?? ""} />
          <div className="grid2">
            <div className="field"><label>Nom</label><input name="name" required defaultValue={editing?.name} /></div>
            <div className="field"><label>Téléphone</label><input name="phone" defaultValue={editing?.phone ?? ""} /></div>
            <div className="field"><label>E-mail</label><input name="email" type="email" defaultValue={editing?.email ?? ""} /></div>
            <div className="field"><label>Notes</label><input name="notes" defaultValue={editing?.notes ?? ""} /></div>
          </div>
          <CustomFieldInputs fields={tenant.settings.customerFields} values={editing?.attributes ?? {}} />
          <div className="row">
            <button className="btn btn-primary">Enregistrer</button>
            <Link className="btn" href="/app/clients">Annuler</Link>
          </div>
          {editing && (
            <>
              <h2>Historique d&apos;achats</h2>
              {history.length ? (
                <ul>
                  {history.map((h) => (
                    <li key={h.id}>
                      <Link href={`/app/ventes/${h.id}`}>Ticket N° {h.number}</Link> —{" "}
                      {h.createdAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })} — {euros(h.totalCents)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Aucun achat.</p>
              )}
            </>
          )}
        </form>
      )}

      <table className="list">
        <thead><tr><th>Nom</th><th>Téléphone</th><th>E-mail</th><th className="num">Achats</th><th className="num">Total dépensé</th></tr></thead>
        <tbody>
          {list.map((c) => (
            <tr key={c.id}>
              <td><Link href={`/app/clients?edit=${c.id}`}>{c.name}</Link></td>
              <td>{c.phone}</td>
              <td>{c.email}</td>
              <td className="num">{c.visits}</td>
              <td className="num">{euros(c.total)}</td>
            </tr>
          ))}
          {!list.length && <tr><td colSpan={5} className="muted">Aucun client pour l&apos;instant.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
