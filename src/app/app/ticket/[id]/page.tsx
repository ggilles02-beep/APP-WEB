import { FUSEAU } from "@/lib/fuseau";
import { libelleGarantie } from "@/lib/garanties";
import { libellePaiement } from "@/lib/modes-paiement";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { loadTicket, shopLines, extraLines, libelleLigne, clientLignes } from "@/lib/ticket";
import { PAYMENT_LABELS, formatVat } from "@/lib/metiers";
import PrintButton from "./PrintButton";
import Link from "next/link";
import { TicketRendu, styleTicket } from "@/components/TicketRendu";
import { miseChoisie, misesDe, type TicketData } from "@/lib/tickets-modeles";
import { reglagesPromo } from "@/lib/promotions";
import { reglage } from "@/lib/reglages-caisse";
import { refTicket } from "@/lib/numerotation-caisse";

// Ticket au format 80 mm (ou 58 mm), compatible avec les imprimantes thermiques (impression via le navigateur).
// ?apercu=1 : affiché dans la fenêtre d'aperçu (sans bouton) ; ?print=1 : impression lancée à l'ouverture.
export default async function TicketPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ apercu?: string; print?: string; mise?: string; rang?: string }> }) {
  const { tenant, d: droits } = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const t = await loadTicket(tenant, id, sp.rang ? Math.max(1, Number(sp.rang) || 1) : undefined);
  if (!t) notFound();
  const { sale, model, caisse } = t;
  const copies = Math.max(1, Math.min(5, caisse?.prefs.copies ?? 1));

  const mise = miseChoisie(tenant.settings.company, sp.mise ?? model.mise);
  const data: TicketData = {
    header: model.header || tenant.name, duplicata: t.duplicata || undefined, shopLines: shopLines(tenant.settings), logoUrl: t.logoUrl, numero: refTicket(sale), numeroCode: sale.number,
    date: t.aff.heure ? sale.createdAt.toLocaleString("fr-FR", { timeZone: FUSEAU }) : sale.createdAt.toLocaleDateString("fr-FR", { timeZone: FUSEAU }),
    vendeur: model.showSeller && t.user ? t.user.name : undefined, client: model.showCustomer && clientLignes(t) ? [clientLignes(t)!.nom, clientLignes(t)!.adresse].filter(Boolean).join(" · ") : undefined,
    infos: extraLines(sale.extra),
    lignes: t.lines.map((l) => {
      // Promotions comprises dans discountCents : la remise affichée est la part manuelle.
      const promos = (l.promos ?? []).map((p) => ({ nom: p.nom, cents: p.cents }));
      const promo = promos.reduce((a, p) => a + p.cents, 0);
      return { label: libelleLigne(t, l).label, code: libelleLigne(t, l).ref || undefined, barres: libelleLigne(t, l).barres || (mise.dessinBarres && l.productId ? t.refs.get(l.productId)?.barres : "") || undefined, qte: l.quantity, puCents: l.unitPriceCents, remiseCents: t.aff.remises ? l.discountCents - promo : 0, totalCents: l.totalCents, note: l.note, ...(t.garantieTicket && libelleGarantie(l) ? { garantie: libelleGarantie(l) } : {}), ...(promos.length ? { promos } : {}) };
    }),
    promoDetail: reglagesPromo(tenant.settings.company).ticketDetail, promoEconomie: reglagesPromo(tenant.settings.company).ticketEconomie,
    totalCents: sale.totalCents, arrondiCents: Number(sale.extra.arrondi) || undefined, reglements: t.payments.map((p) => ({ label: libellePaiement(tenant.settings, p.method), montantCents: p.amountCents })),
    points: sale.extra.points, tva: Object.entries(t.vat).map(([rate, v]) => ({ taux: formatVat(Number(rate)), ht: v.ht, tva: v.tva })),
    conditions: t.conditions, pied: [model.footer, ...["msgL1", "msgL2", "msgL3"].map((k) => String(reglage(t.caisse?.prefs, k) ?? "").trim())].filter(Boolean).join("\n"), empreinte: sale.hash.slice(0, 16),
    options: { showVatDetail: model.showVatDetail && t.aff.taxes, showSeller: model.showSeller, showHash: model.showHash, showCustomer: model.showCustomer, showLogo: !!t.logoUrl },
  };
  const largeur = mise.largeur || (caisse?.peripheriques?.imprimante?.largeur ?? 80);
  const narrow = largeur === 58;
  const body = <TicketRendu m={mise} d={data} />;
  const mises = misesDe(tenant.settings.company);

  return (
    <>
      <style>{`@page { size: ${narrow ? 58 : 80}mm auto; margin: 0; }`}</style>
      {!sp.apercu && (
        <div className="no-print" style={{ textAlign: "center", marginTop: "1rem" }}>
          {t.reimpression ? <PrintButton auto={sp.print === "1"} id={id} /> : <span className="muted">Réimpression réservée au dernier ticket</span>}
          {droits.action("factureTicket") && <Link className="btn" href={`/app/ticket/${id}/facture`} style={{ marginLeft: ".4rem" }}>Facture A4</Link>}
          {mises.length > 1 && (
            <span style={{ marginLeft: ".6rem" }}>
              {mises.filter((x) => x.id === mise.id || x.sansPrix).map((x) => x.id === mise.id ? null : <Link key={x.id} className="btn" href={`?mise=${x.id}`} style={{ marginLeft: ".3rem" }}>{x.nom}</Link>)}
              {sp.mise && <Link className="btn" href="?" style={{ marginLeft: ".3rem" }}>Ticket normal</Link>}
            </span>
          )}
        </div>
      )}
      {Array.from({ length: copies }, (_, i) => (
        <div key={i} className={`ticket${narrow ? " t58" : ""}${i > 0 ? " copie" : ""}${sp.apercu ? " apercu" : ""}`} style={styleTicket(mise)}>{body}</div>
      ))}
    </>
  );
}
