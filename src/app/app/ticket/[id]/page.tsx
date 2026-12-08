import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { loadTicket, shopLines, extraLines } from "@/lib/ticket";
import { euros } from "@/lib/money";
import { PAYMENT_LABELS, formatVat } from "@/lib/metiers";
import PrintButton from "./PrintButton";

// Ticket au format 80 mm (ou 58 mm), compatible avec les imprimantes thermiques (impression via le navigateur).
// ?apercu=1 : affiché dans la fenêtre d'aperçu (sans bouton) ; ?print=1 : impression lancée à l'ouverture.
export default async function TicketPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ apercu?: string; print?: string }> }) {
  const { tenant } = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const t = await loadTicket(tenant, id);
  if (!t) notFound();
  const { sale, model, caisse } = t;
  const copies = Math.max(1, Math.min(5, caisse?.prefs.copies ?? 1));
  const narrow = (caisse?.peripheriques?.imprimante?.largeur ?? 80) === 58;

  const body = (
    <>
      <div className="c">
        {t.logoUrl && <img src={t.logoUrl} alt="" className="ticket-logo" />}
        <b style={{ fontSize: 15 }}>{model.header || tenant.name}</b>
        <div style={{ fontSize: 11 }}>{shopLines(tenant.settings).map((l, i) => <div key={i}>{l}</div>)}</div>
      </div>
      <hr />
      <div>
        Ticket N° {sale.number}
        <br />
        {sale.createdAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}
        {model.showSeller && t.user && <><br />Vendeur : {t.user.name}</>}
        {model.showCustomer && t.customer && <><br />Client : {t.customer.name}</>}
        {extraLines(sale.extra).map((l) => <span key={l}><br />{l}</span>)}
      </div>
      <hr />
      <table>
        <tbody>
          {t.lines.map((l) => (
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
          {t.payments.map((p) => (
            <tr key={p.id}><td>{PAYMENT_LABELS[p.method] ?? p.method}</td><td style={{ textAlign: "right" }}>{euros(p.amountCents)}</td></tr>
          ))}
        </tbody>
      </table>
      {sale.extra.points && <div>Points fidélité gagnés : {sale.extra.points}</div>}
      {model.showVatDetail && (<>
        <hr />
        <table>
          <tbody>
            <tr><td>TVA</td><td style={{ textAlign: "right" }}>HT</td><td style={{ textAlign: "right" }}>TVA</td></tr>
            {Object.entries(t.vat).map(([rate, v]) => (
              <tr key={rate}>
                <td>{formatVat(Number(rate))}</td>
                <td style={{ textAlign: "right" }}>{euros(v.ht)}</td>
                <td style={{ textAlign: "right" }}>{euros(v.tva)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </>)}
      <hr />
      <div className="c" style={{ whiteSpace: "pre-line" }}>{model.footer}</div>
      {model.showHash && <div className="c" style={{ fontSize: 9, marginTop: 6, wordBreak: "break-all" }}>Empreinte : {sale.hash.slice(0, 16)}</div>}
    </>
  );

  return (
    <>
      {!sp.apercu && (
        <div className="no-print" style={{ textAlign: "center", marginTop: "1rem" }}>
          <PrintButton auto={sp.print === "1"} />
        </div>
      )}
      {Array.from({ length: copies }, (_, i) => (
        <div key={i} className={`ticket${narrow ? " t58" : ""}${i > 0 ? " copie" : ""}${sp.apercu ? " apercu" : ""}`}>{body}</div>
      ))}
    </>
  );
}
