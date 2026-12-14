import { requireManager } from "@/lib/auth";
import { DEFAULT_TICKET_OPTIONS } from "@/lib/metiers";
import { saveTicket } from "../actions";
import { shopLines } from "@/lib/ticket";
import { lireMise, miseDefaut, type MiseTicket, type TicketData } from "@/lib/tickets-modeles";
import { TicketMises } from "./TicketMises";

export default async function ModeleTicket({ searchParams }: { searchParams: Promise<{ ok?: string; mise?: string }> }) {
  const { tenant } = await requireManager();
  const { ok, mise } = await searchParams;
  const s = tenant.settings;
  const o = { ...DEFAULT_TICKET_OPTIONS, ...s.ticketOptions };
  const shop = s.shop ?? {};
  const persos = (Array.isArray(s.company?.ticketMises) ? s.company!.ticketMises : []).map(lireMise).filter((m: MiseTicket | null): m is MiseTicket => !!m);
  // Ticket d'exemple pour les aperçus des mises en page.
  const exemple: TicketData = {
    header: s.ticketHeader || tenant.name, shopLines: shopLines(s), logoUrl: o.showLogo && s.posLogo ? `/app/fichier/logo?v=${s.posLogo.version}` : null,
    numero: 123, numeroCode: 123, date: "10/12/2026 19:30:00", vendeur: "Marie", client: "M. Dupont", infos: ["Table : 12", "Couverts : 2"],
    lignes: [
      { label: "Article exemple", qte: 1, puCents: 1200, remiseCents: 0, totalCents: 1200 },
      { label: "Article en promo", qte: 2, puCents: 1000, remiseCents: 400, totalCents: 1600 },
    ],
    totalCents: 2800, reglements: [{ label: "Carte bancaire", montantCents: 2800 }], points: "28",
    tva: [{ taux: "20 %", ht: 2333, tva: 467 }], pied: s.ticketFooter, empreinte: "79b9c3c704f890e1",
    options: { showVatDetail: o.showVatDetail, showSeller: o.showSeller, showHash: o.showHash, showCustomer: o.showCustomer, showLogo: !!o.showLogo },
  };
  return (
    <>
      <h1>Modèle de ticket</h1>
      {ok && <p className="ok">✅ Enregistré</p>}
      <div className="grid2" style={{ gap: "1.5rem", alignItems: "start" }}>
        <form action={saveTicket} className="card">
          <div className="field"><label>En-tête (nom affiché en haut)</label><input name="ticketHeader" defaultValue={s.ticketHeader} placeholder={tenant.name} /></div>
          <div className="field"><label>Message de bas de ticket</label><input name="ticketFooter" defaultValue={s.ticketFooter} /></div>
          <label className="row" style={{ fontWeight: 400 }}><input type="checkbox" name="showLogo" defaultChecked={o.showLogo} /> Logo de l&apos;entreprise en tête{!s.posLogo && <small className="muted"> (aucun logo : Paramètres &gt; Écran de vente)</small>}</label>
          <label className="row" style={{ fontWeight: 400 }}><input type="checkbox" name="showSeller" defaultChecked={o.showSeller} /> Afficher le vendeur</label>
          <label className="row" style={{ fontWeight: 400 }}><input type="checkbox" name="showCustomer" defaultChecked={o.showCustomer} /> Afficher le client</label>
          <label className="row" style={{ fontWeight: 400 }}><input type="checkbox" name="showVatDetail" defaultChecked={o.showVatDetail} /> Afficher le détail de TVA</label>
          <label className="row" style={{ fontWeight: 400 }}><input type="checkbox" name="showHash" defaultChecked={o.showHash} /> Afficher l&apos;empreinte de sécurité</label>
          <p className="muted">Les coordonnées (adresse, SIRET, TVA) se règlent dans « Établissement ». Chaque caisse peut avoir son propre modèle : Paramètres &gt; Caisses &gt; fiche de la caisse &gt; Préférences.</p>
          <button className="btn btn-primary">Enregistrer</button>
        </form>
        <div>
          <p className="muted">Aperçu :</p>
          <div className="ticket" style={{ margin: 0, boxShadow: "0 2px 10px rgba(0,0,0,.1)" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {o.showLogo && s.posLogo && <img src={`/app/fichier/logo?v=${s.posLogo.version}`} alt="" className="ticket-logo" />}
            <div className="c"><b style={{ fontSize: 15 }}>{s.ticketHeader || tenant.name}</b></div>
            <div className="c" style={{ fontSize: 11 }}>
              {shop.address && <>{shop.address}<br /></>}{[tenant.settings.company?.coordonnees?.address2, tenant.settings.company?.coordonnees?.address3].filter(Boolean).map((a: string) => <span key={a}>{a}<br /></span>)}
              {(shop.zip || shop.city) && <>{shop.zip} {shop.city}<br /></>}
              {shop.siret && <>SIRET {shop.siret}<br /></>}
            </div>
            <hr />
            Ticket N° 123<br />07/12/2026 19:30
            {o.showSeller && <><br />Vendeur : Marie</>}
            {o.showCustomer && <><br />Client : M. Dupont</>}
            <hr />
            <table><tbody><tr><td>Article exemple<br /><small>1 × 12,00 €</small></td><td style={{ textAlign: "right" }}>12,00 €</td></tr></tbody></table>
            <hr />
            <b>TOTAL TTC 12,00 €</b>
            {o.showVatDetail && <><hr />TVA 20 % : HT 10,00 € — TVA 2,00 €</>}
            <hr />
            <div className="c">{s.ticketFooter}</div>
            {o.showHash && <div className="c" style={{ fontSize: 9 }}>Empreinte : 79b9c3c704f890e1</div>}
          </div>
        </div>
      </div>
      <h2 id="mises">Mises en page</h2>
      <TicketMises persos={persos} defaut={miseDefaut(s.company)} data={exemple} ouvrir={mise} />
    </>
  );
}
