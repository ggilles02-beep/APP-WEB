import { FUSEAU } from "@/lib/fuseau";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { caissesFor, formatVat } from "@/lib/metiers";
import { reglage } from "@/lib/reglages-caisse";
import { libellePaiement } from "@/lib/modes-paiement";
import { openTotals } from "@/lib/sales";
import { operationsDuJour } from "@/lib/journees";
import { euros } from "@/lib/money";
import { dateFr } from "@/lib/dates";
import ImprimerJour from "./ImprimerJour";

// Ticket X (journée en cours : lecture, rien n'est clôturé) ou Z (journée fermée) au format 80 mm.
export default async function TicketJour({ params, searchParams }: { params: Promise<{ dayId: string }>; searchParams: Promise<{ print?: string }> }) {
  const { tenant } = await requireUser();
  const { dayId } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(dayId)) notFound();
  const day = await db.query.days.findFirst({ where: and(eq(schema.days.id, dayId), eq(schema.days.tenantId, tenant.id)) });
  if (!day) notFound();
  const caisse = caissesFor(tenant.settings).find((c) => c.code === day.caisseCode);
  const detailOps = reglage<boolean>(caisse?.prefs, "detailOps") !== false;
  const detailTaxes = reglage<boolean>(caisse?.prefs, "detailTaxes") === true;
  const t = await openTotals(tenant.id, day.id);
  const ops = await operationsDuJour(tenant.id, day.id);
  const zNum = day.closureId ? (await db.query.closures.findFirst({ where: eq(schema.closures.id, day.closureId) }))?.number : null;
  const ouverte = day.status === "open";
  const titre = ouverte ? "TICKET X" : "TICKET Z";
  const heure = (d: Date | null) => (d ? d.toLocaleString("fr-FR", { timeZone: FUSEAU, hour: "2-digit", minute: "2-digit" }) : "—");
  const ligne = (a: string, b: string) => <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}><span>{a}</span><span>{b}</span></div>;
  return (
    <>
      <style>{`@page { size: 80mm auto; margin: 0; }`}</style>
      <div className="no-print" style={{ textAlign: "center", marginTop: "1rem" }}><ImprimerJour auto={sp.print === "1"} /></div>
      <div className="ticket" style={{ fontFamily: '"Courier New", monospace' }}>
        <div style={{ textAlign: "center", fontWeight: 700 }}>{tenant.name}</div>
        <div style={{ textAlign: "center", fontWeight: 700, margin: ".3rem 0" }}>{titre}{zNum ? ` · Z N° ${zNum}` : ""}</div>
        {ouverte && <div style={{ textAlign: "center" }}>Journée en cours, rien n&apos;est clôturé</div>}
        <hr />
        {ligne("Caisse", day.caisseLabel)}
        {ligne("Journée", dateFr(day.workDate))}
        {ligne("Ouverture", heure(day.openedAt))}
        {!ouverte && ligne("Fermeture", heure(day.closedAt))}
        {ligne("Fonds de caisse", euros(day.openingFundCents))}
        <hr />
        {ligne("Tickets", String(t.salesCount))}
        {ligne("TOTAL", euros(t.totalCents))}
        <hr />
        <div style={{ fontWeight: 700 }}>Règlements</div>
        {Object.entries(t.byPayment).map(([m, c]) => <div key={m}>{ligne(libellePaiement(tenant.settings, m), euros(c))}</div>)}
        {detailTaxes && (
          <>
            <hr />
            <div style={{ fontWeight: 700 }}>Taxes</div>
            {Object.entries(t.byVat).map(([r, v]) => <div key={r}>{ligne(`TVA ${formatVat(Number(r))} (HT ${euros(v.ht)})`, euros(v.tva))}</div>)}
          </>
        )}
        {detailOps && ops.rows.length > 0 && (
          <>
            <hr />
            <div style={{ fontWeight: 700 }}>Opérations de caisse</div>
            {ops.rows.map((o) => <div key={o.id}>{ligne(`${o.label}${o.sens === "sortie" ? " (sortie)" : ""}`, euros(ops.signe(o)))}</div>)}
          </>
        )}
        {!ouverte && day.expectedCashCents !== null && (
          <>
            <hr />
            {ligne("Espèces attendues", euros(day.expectedCashCents))}
            {day.countedCashCents !== null && ligne("Espèces comptées", euros(day.countedCashCents))}
          </>
        )}
        <hr />
        <div style={{ textAlign: "center" }}>{new Date().toLocaleString("fr-FR", { timeZone: FUSEAU })}</div>
      </div>
    </>
  );
}
