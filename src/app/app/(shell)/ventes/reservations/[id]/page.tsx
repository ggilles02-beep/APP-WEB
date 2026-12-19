import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { dateFr } from "@/lib/dates";
import { libellePaiement } from "@/lib/modes-paiement";
import { caissesFor } from "@/lib/metiers";
import { refTicket } from "@/lib/numerotation-caisse";
import { expirerReservations } from "@/lib/reservations";
import { STATUTS_RESA, SORT_ARRHES, refResa } from "@/lib/reservations-vue";

/** Fiche d'une réservation faite en magasin : lecture seule (retrait, annulation et arrhes se gèrent à la caisse). */
export default async function ReservationFiche({ params }: { params: Promise<{ id: string }> }) {
  const { tenant, d } = await requireUser();
  if (!d.gerant && !d.action("reservationCaisse")) return <p className="error">Tu n&apos;as pas le droit de consulter les réservations.</p>;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await expirerReservations(tenant.id);
  const r = await db.query.reservationsClients.findFirst({ where: and(eq(schema.reservationsClients.id, id), eq(schema.reservationsClients.tenantId, tenant.id)) });
  if (!r) notFound();
  const vente = r.saleId ? await db.query.sales.findFirst({ where: eq(schema.sales.id, r.saleId) }) : null;
  const caisse = caissesFor(tenant.settings).find((c) => c.code === r.caisseCode);
  const st = STATUTS_RESA[r.status];
  return (
    <>
      <h1>RÉSERVATION {refResa(r.number)}</h1>
      <div className="card" style={{ marginBottom: ".5rem" }}>
        <div className="row" style={{ gap: "1.5rem", flexWrap: "wrap" }}>
          <span>Client : <b>{r.customerName}</b></span>
          <span>Caisse : <b>{caisse?.label ?? r.caisseCode ?? "—"}</b></span>
          <span>Vendeur : <b>{r.createdBy || "—"}</b></span>
          <span>Faite le : <b>{dateFr(r.createdAt.toLocaleDateString("sv-SE", { timeZone: FUSEAU }))}</b></span>
          <span>Retrait avant le : <b>{dateFr(r.retraitLe)}</b></span>
          <span>Statut : <b style={{ color: st?.ton }}>{st?.label ?? r.status}</b></span>
        </div>
        <div className="row" style={{ gap: "1.5rem", flexWrap: "wrap", marginTop: ".4rem" }}>
          <span>Total TTC : <b>{euros(r.totalCents)}</b></span>
          <span>Arrhes versées : <b>{euros(r.arrhesCents)}</b>{r.arrhesCents > 0 ? ` (${r.arrhesSort ? SORT_ARRHES[r.arrhesSort] ?? r.arrhesSort : "en attente"})` : ""}</span>
          {r.arrhesCents > 0 && r.arrhesReglement && <span>Règlement des arrhes : <b>{libellePaiement(tenant.settings, r.arrhesReglement)}</b></span>}
          {vente && <span>Retirée au ticket : <Link href={`/app/ventes/${vente.id}`}>{refTicket({ caisse: vente.caisse, caisseNumber: vente.caisseNumber, number: vente.number })}</Link></span>}
        </div>
        {r.note && <p className="muted" style={{ marginTop: ".4rem" }}>Note : {r.note}</p>}
      </div>
      <div className="table-wrap">
        <table className="list">
          <thead><tr><th>Article</th><th>Référence</th><th className="num">Qté</th><th className="num">Remise</th></tr></thead>
          <tbody>{r.lines.map((l, i) => <tr key={i}><td>{l.name}</td><td>{l.sku ?? ""}</td><td className="num">{l.quantity}</td><td className="num">{l.discountCents ? euros(l.discountCents) : ""}</td></tr>)}</tbody>
        </table>
      </div>
      <p style={{ marginTop: ".5rem" }}><Link className="btn" href="/app/ventes/reservations">Retour</Link></p>
    </>
  );
}
