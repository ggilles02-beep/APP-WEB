import { FUSEAU } from "@/lib/fuseau";
import { libellePaiement } from "@/lib/modes-paiement";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { reimpressionPermise } from "@/lib/ticket";
import { caissesFor } from "@/lib/metiers";
import { getSaleDetail } from "@/lib/sale-detail";
import { euros } from "@/lib/money";
import { PAYMENT_LABELS, formatVat } from "@/lib/metiers";
import { ApercuButton } from "@/components/ApercuButton";

export default async function VenteDetail({ params }: { params: Promise<{ id: string }> }) {
  const { tenant, d: droits } = await requireUser();
  const { id } = await params;
  const d = await getSaleDetail(tenant.id, id);
  if (!d) notFound();
  const { sale } = d;

  return (
    <>
      <div className="row">
        <h1>Ticket N° {sale.number}</h1>
        <span className="spacer" />
        <ApercuButton id={sale.id} number={sale.number} facture={droits.action("factureTicket")} />
        {await reimpressionPermise(tenant, caissesFor(tenant.settings).find((c) => c.label === sale.caisse || c.code === sale.caisse)?.prefs, sale) ? <a className="btn" href={`/app/ticket/${sale.id}?print=1`} target="_blank" rel="noreferrer">🖨 Imprimer</a> : <span className="muted">Réimpression réservée au dernier ticket</span>}
        {droits.action("factureTicket") && <a className="btn" href={`/app/ticket/${sale.id}/facture`} target="_blank" rel="noreferrer">Facture A4</a>}
        <Link className="btn" href="/app/ventes">← Toutes les ventes</Link>
      </div>
      <div className="card" style={{ marginBottom: "1rem" }}>
        <div className="grid2">
          <div><span className="muted">Date :</span> {sale.createdAt.toLocaleString("fr-FR", { timeZone: FUSEAU })}</div>
          <div><span className="muted">Vendeur :</span> {d.user?.name}</div>
          {d.customer && <div><span className="muted">Client :</span> {d.customer.name}</div>}
          {Object.entries(sale.extra).map(([k, v]) => <div key={k}><span className="muted">{k} :</span> {v}</div>)}
          <div><span className="muted">Paiement :</span> {d.payments.map((p) => `${libellePaiement(tenant.settings, p.method)} ${euros(p.amountCents)}`).join(" + ")}</div>
        </div>
      </div>
      <table className="list">
        <thead><tr><th className="num n-ligne">N°</th><th>Article</th><th className="num">Qté</th><th className="num">PU TTC</th><th className="num">TVA</th><th className="num">Remise</th><th className="num">Total</th></tr></thead>
        <tbody>
          {d.lines.map((l, i) => (
            <tr key={l.id}>
              <td className="num n-ligne">{i + 1}</td>
              <td>{l.label}{l.note && <div className="muted">📝 {l.note}</div>}</td>
              <td className="num">{l.quantity.toLocaleString("fr-FR")}</td>
              <td className="num">{euros(l.unitPriceCents)}</td>
              <td className="num">{formatVat(l.vatRate)}</td>
              <td className="num">{l.discountCents ? euros(l.discountCents) : ""}</td>
              <td className="num">{euros(l.totalCents)}</td>
            </tr>
          ))}
          <tr><td colSpan={5}><b>Total TTC</b> <span className="muted">(dont TVA {euros(sale.vatCents)})</span></td><td className="num"><b>{euros(sale.totalCents)}</b></td></tr>
        </tbody>
      </table>
    </>
  );
}
