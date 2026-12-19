import { FUSEAU } from "@/lib/fuseau";
import { revalidatePath } from "next/cache";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { openTotals } from "@/lib/sales";
import { DEFAULT_DENOMINATIONS } from "@/lib/metiers";
import { Totals } from "@/components/Totals";
import CashCount from "@/components/CashCount";
import { redirect } from "next/navigation";
import Link from "next/link";
import { libellesPaiement } from "@/lib/modes-paiement";
import { countedSinceLastZ, makeZ, openDays } from "@/lib/journees";

async function closeRegister(form: FormData) {
  "use server";
  const { user, tenant, d } = await requireUser();
  if (!d.action("cloture")) redirect("/app");
  if ((await openDays(tenant.id)).length) redirect("/app/cloture");
  const counted = form.get("counted") ? Number(form.get("counted")) : await countedSinceLastZ(tenant.id);
  await makeZ(tenant.id, user, counted);
  revalidatePath("/app/cloture");
}

export default async function CloturePage() {
  const { user, tenant, d } = await requireUser();
  if (!d.action("cloture")) redirect("/app");
  const current = await openTotals(tenant.id);
  const days = await openDays(tenant.id);
  const history = await db.query.closures.findMany({
    where: eq(schema.closures.tenantId, tenant.id),
    orderBy: desc(schema.closures.number),
    limit: 30,
  });

  return (
    <>
      <h1>Clôtures Z</h1>
      {days.length > 0 && (
        <p className="error">
          Journée encore ouverte sur : {days.map((d) => d.caisseLabel).join(", ")}. Ferme-la dans{" "}
          <Link href="/app/journee/fermeture">Fermeture de journée</Link> (le Z peut s&apos;y faire en même temps).
        </p>
      )}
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
          <button className="btn btn-primary btn-lg" style={{ marginTop: "1rem" }} disabled={!current.salesCount || days.length > 0}>🔒 Clôturer la caisse (Z)</button>
        </form>
        {current.salesCount > 0 && (
          <div style={{ marginTop: "1rem" }}>
            <Totals byPayment={current.byPayment} byVat={current.byVat} labels={libellesPaiement(tenant.settings)} />
          </div>
        )}
      </div>

      <h2>Historique des clôtures</h2>
      {history.map((c) => (
        <details key={c.id} className="card" style={{ marginBottom: ".6rem" }}>
          <summary className="row" style={{ cursor: "pointer" }}>
            <b>Z N° {c.number}</b>
            <span className="muted">{c.createdAt.toLocaleString("fr-FR", { timeZone: FUSEAU })}</span>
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
            <Totals byPayment={c.totals.byPayment} byVat={c.totals.byVat} labels={libellesPaiement(tenant.settings)} />
          </div>
        </details>
      ))}
      {!history.length && <p className="muted">Aucune clôture pour l&apos;instant.</p>}
    </>
  );
}
