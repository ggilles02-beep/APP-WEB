import { revalidatePath } from "next/cache";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { openTotals } from "@/lib/sales";
import { DEFAULT_DENOMINATIONS, PAYMENT_LABELS, formatVat } from "@/lib/metiers";
import CashCount from "@/components/CashCount";
import { redirect } from "next/navigation";
import { aLeDroit } from "@/lib/societe";
import { logEvent } from "@/lib/events";

async function closeRegister(form: FormData) {
  "use server";
  const { user, tenant } = await requireUser();
  if (!aLeDroit(user.role, tenant.settings, "cloture")) redirect("/app");
  let closed = 0;
  await db.transaction(async (tx) => {
    // Verrouille le commerce pour éviter deux clôtures simultanées
    const [counter] = await tx
      .update(schema.tenants)
      .set({ lastClosureNumber: sql`${schema.tenants.lastClosureNumber} + 1` })
      .where(eq(schema.tenants.id, tenant.id))
      .returning({ number: schema.tenants.lastClosureNumber });
    const t = await openTotals(tenant.id);
    if (!t.salesCount) throw new Error("Aucune vente à clôturer");
    const [closure] = await tx
      .insert(schema.closures)
      .values({
        tenantId: tenant.id,
        number: counter.number,
        userId: user.id,
        salesCount: t.salesCount,
        totalCents: t.totalCents,
        totals: { byPayment: t.byPayment, byVat: t.byVat, counted: form.get("counted") ? Number(form.get("counted")) : null },
      })
      .returning();
    closed = counter.number;
    await tx
      .update(schema.sales)
      .set({ closureId: closure.id })
      .where(and(eq(schema.sales.tenantId, tenant.id), isNull(schema.sales.closureId), inArray(schema.sales.id, t.ids)));
  });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "cloture", message: `Clôture de caisse Z N° ${closed}` });
  revalidatePath("/app/cloture");
}

function Totals({ byPayment, byVat }: { byPayment: Record<string, number>; byVat: Record<string, { ht: number; tva: number; ttc: number }> }) {
  return (
    <div className="grid2" style={{ gap: "1rem" }}>
      <table className="list">
        <thead><tr><th>Moyen de paiement</th><th className="num">Montant</th></tr></thead>
        <tbody>
          {Object.entries(byPayment).map(([m, v]) => (
            <tr key={m}><td>{PAYMENT_LABELS[m] ?? m}</td><td className="num">{euros(v)}</td></tr>
          ))}
        </tbody>
      </table>
      <table className="list">
        <thead><tr><th>TVA</th><th className="num">HT</th><th className="num">TVA</th><th className="num">TTC</th></tr></thead>
        <tbody>
          {Object.entries(byVat).map(([r, v]) => (
            <tr key={r}><td>{formatVat(Number(r))}</td><td className="num">{euros(v.ht)}</td><td className="num">{euros(v.tva)}</td><td className="num">{euros(v.ttc)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function CloturePage() {
  const { user, tenant } = await requireUser();
  if (!aLeDroit(user.role, tenant.settings, "cloture")) redirect("/app");
  const current = await openTotals(tenant.id);
  const history = await db.query.closures.findMany({
    where: eq(schema.closures.tenantId, tenant.id),
    orderBy: desc(schema.closures.number),
    limit: 30,
  });

  return (
    <>
      <h1>Clôture de caisse</h1>
      <div className="card" style={{ marginBottom: "1.5rem" }}>
        <div className="row">
          <div>
            <div className="muted">Ventes en cours (non clôturées)</div>
            <div style={{ fontSize: "1.8rem", fontWeight: 700 }}>{euros(current.totalCents)}</div>
            <div className="muted">{current.salesCount} vente(s)</div>
          </div>
        </div>
        <form action={closeRegister}>
          {current.salesCount > 0 && (
            <CashCount denominations={tenant.settings.cashDenominations ?? DEFAULT_DENOMINATIONS} expected={current.byPayment.especes ?? 0} />
          )}
          <button className="btn btn-primary btn-lg" style={{ marginTop: "1rem" }} disabled={!current.salesCount}>🔒 Clôturer la caisse (Z)</button>
        </form>
        {current.salesCount > 0 && (
          <div style={{ marginTop: "1rem" }}>
            <Totals byPayment={current.byPayment} byVat={current.byVat} />
          </div>
        )}
      </div>

      <h2>Historique des clôtures</h2>
      {history.map((c) => (
        <details key={c.id} className="card" style={{ marginBottom: ".6rem" }}>
          <summary className="row" style={{ cursor: "pointer" }}>
            <b>Z N° {c.number}</b>
            <span className="muted">{c.createdAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}</span>
            <span className="spacer" />
            {c.salesCount} vente(s) — <b>{euros(c.totalCents)}</b>
          </summary>
          <div style={{ marginTop: "1rem" }}>
            {c.totals.counted != null && (
              <p>
                Espèces comptées : <b>{euros(c.totals.counted)}</b> — attendues {euros(c.totals.byPayment.especes ?? 0)} — écart{" "}
                <b style={{ color: c.totals.counted === (c.totals.byPayment.especes ?? 0) ? "#059669" : "#dc2626" }}>{euros(c.totals.counted - (c.totals.byPayment.especes ?? 0))}</b>
              </p>
            )}
            <Totals byPayment={c.totals.byPayment} byVat={c.totals.byVat} />
          </div>
        </details>
      ))}
      {!history.length && <p className="muted">Aucune clôture pour l&apos;instant.</p>}
    </>
  );
}
