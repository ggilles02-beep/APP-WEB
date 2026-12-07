import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getSaleDetail } from "@/lib/sale-detail";
import { euros } from "@/lib/money";
import { PAYMENT_LABELS, formatVat } from "@/lib/metiers";
import PrintButton from "./PrintButton";

// Ticket au format 80 mm, compatible avec les imprimantes thermiques (impression via le navigateur).
export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requireUser();
  const { id } = await params;
  const d = await getSaleDetail(tenant.id, id);
  if (!d) notFound();
  const { sale } = d;

  return (
    <>
      <div className="no-print" style={{ textAlign: "center", marginTop: "1rem" }}>
        <PrintButton />
      </div>
      <div className="ticket">
        <div className="c">
          <b style={{ fontSize: 15 }}>{tenant.settings.ticketHeader || tenant.name}</b>
        </div>
        <hr />
        <div>
          Ticket N° {sale.number}
          <br />
          {sale.createdAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}
          <br />
          Vendeur : {d.user?.name}
          {d.customer && <><br />Client : {d.customer.name}</>}
          {Object.entries(sale.extra).map(([k, v]) => (
            <span key={k}><br />{k.charAt(0).toUpperCase() + k.slice(1)} : {v}</span>
          ))}
        </div>
        <hr />
        <table>
          <tbody>
            {d.lines.map((l) => (
              <tr key={l.id}>
                <td>
                  {l.label}
                  <br />
                  <small>
                    {l.quantity.toLocaleString("fr-FR")} × {euros(l.unitPriceCents)}
                    {l.discountCents > 0 && ` (remise −${euros(l.discountCents)})`}
                  </small>
                  {l.note && <><br /><small>  * {l.note}</small></>}
                </td>
                <td style={{ textAlign: "right" }}>{euros(l.totalCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <hr />
        <table>
          <tbody>
            <tr><td><b>TOTAL TTC</b></td><td style={{ textAlign: "right" }}><b>{euros(sale.totalCents)}</b></td></tr>
            {d.payments.map((p) => (
              <tr key={p.id}><td>{PAYMENT_LABELS[p.method] ?? p.method}</td><td style={{ textAlign: "right" }}>{euros(p.amountCents)}</td></tr>
            ))}
          </tbody>
        </table>
        <hr />
        <table>
          <tbody>
            <tr><td>TVA</td><td style={{ textAlign: "right" }}>HT</td><td style={{ textAlign: "right" }}>TVA</td></tr>
            {Object.entries(d.vat).map(([rate, v]) => (
              <tr key={rate}>
                <td>{formatVat(Number(rate))}</td>
                <td style={{ textAlign: "right" }}>{euros(v.ht)}</td>
                <td style={{ textAlign: "right" }}>{euros(v.tva)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <hr />
        <div className="c">{tenant.settings.ticketFooter}</div>
        <div className="c" style={{ fontSize: 9, marginTop: 6, wordBreak: "break-all" }}>Empreinte : {sale.hash.slice(0, 16)}</div>
      </div>
    </>
  );
}
