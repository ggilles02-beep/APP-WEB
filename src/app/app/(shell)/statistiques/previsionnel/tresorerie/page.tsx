import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { PrevOnglets } from "@/components/PrevOnglets";
import { PrevFiltres } from "@/components/PrevFiltres";
import { MOIS, eur, somme, synthese, type Serie } from "@/lib/previsionnel";
import { filtresPrev, type SPPrev } from "../commun";

/** Plan de trésorerie mensuel : réel sur les mois écoulés, prévisionnel ensuite. */
export default async function TresoPrev({ searchParams }: { searchParams: Promise<SPPrev> }) {
  const { tenant } = await requireUser();
  const sp = await searchParams;
  const { scenarios, annee, scenario, etab, etabs, nomEtab, qs } = filtresPrev(sp, tenant.settings);
  const S = await synthese(tenant, annee, scenario, etab);
  const T = S.treso;
  const row = (label: string, s: Serie, fort = false, signe = 1) => (
    <tr style={fort ? { fontWeight: 700, background: "#f8fafc" } : undefined}>
      <td>{label}</td>{s.map((v, m) => <td key={m} className={`num${m >= S.ecoules ? " futur" : ""}`} style={v * signe < 0 ? { color: "#b91c1c" } : undefined}>{v ? eur(v) : "—"}</td>)}
      <td className="num">{label.startsWith("Trésorerie") ? "" : <b>{eur(somme(s))}</b>}</td>
    </tr>
  );
  const bas = Math.min(...T.fin);
  return (
    <>
      <h1>Trésorerie prévisionnelle {annee} · {nomEtab}</h1>
      <PrevOnglets zone="statistiques" actif="tresorerie" qs={qs} />
      <PrevFiltres scenarios={scenarios} annee={annee} scenario={scenario} etab={etab} etabs={etabs} />
      <div className="prev-kpis">
        <div className="prev-kpi"><small>Trésorerie au 1er janvier</small><div className="v">{eur(T.debut[0])}</div><small>{etab ? "par établissement : départ à 0" : "réglage du Prévisionnel"}</small></div>
        <div className="prev-kpi"><small>Trésorerie fin d&apos;année</small><div className={`v ${T.fin[11] >= 0 ? "prev-ok" : "prev-ko"}`}>{eur(T.fin[11])}</div><small>flux net {eur(somme(T.encaissements) - somme(T.decaissements))}</small></div>
        <div className="prev-kpi"><small>Point bas</small><div className={`v ${bas >= 0 ? "prev-ok" : "prev-ko"}`}>{eur(bas)}</div><small>en {MOIS[T.fin.indexOf(bas)].toLowerCase()}</small></div>
      </div>
      <div className="grille-scroll">
        <table className="list prev-table">
          <thead><tr><th>Plan de trésorerie (TTC)</th>{MOIS.map((m, i) => <th key={m} className="num">{m}{i < S.ecoules ? "" : " ·p"}</th>)}<th className="num">Total</th></tr></thead>
          <tbody>
            {row("Trésorerie début de mois", T.debut, true)}
            {row("+ Encaissements clients", T.encaissements)}
            {row("− Fournisseurs", T.achats)}
            {row("   dont pièces d'achat engagées", T.engages)}
            {row("− Charges", T.charges)}
            {row("− TVA à reverser", T.tva)}
            {row("Total décaissements", T.decaissements, true)}
            {row("Flux du mois", T.encaissements.map((x, m) => x - T.decaissements[m]), true)}
            {row("Trésorerie fin de mois", T.fin, true)}
          </tbody>
        </table>
      </div>
      <h2 id="pieces" style={{ marginTop: "1.2rem" }}>Pièces d&apos;achat engagées ({S.piecesAchat.pieces.length}) · {eur(S.piecesAchat.total)} TTC</h2>
      {S.piecesAchat.pieces.length ? (
        <table className="list">
          <thead><tr><th>Pièce</th><th>Fournisseur</th><th>Livraison prévue</th><th>Échéance de paiement</th><th className="num">HT</th><th className="num">TTC</th></tr></thead>
          <tbody>{S.piecesAchat.pieces.map((x) => (
            <tr key={x.ref}>
              <td><Link href={x.lien}>{x.ref}</Link> <span className="muted">{{ commande: "commande en cours", annonce: "annonce de livraison", reception: "réception non facturée", facture: "facture à payer" }[x.type]}</span></td>
              <td>{x.fournisseur}</td><td>{x.livraison ? x.livraison.split("-").reverse().join("/") : "—"}</td>
              <td className={x.enRetard ? "prev-ko" : undefined}>{x.echeance.split("-").reverse().join("/")}{x.enRetard ? " (dépassée)" : ""}</td>
              <td className="num">{eur(x.htCents)}</td><td className="num"><b>{eur(x.ttcCents)}</b></td>
            </tr>
          ))}</tbody>
        </table>
      ) : <p className="card muted">Aucune pièce d&apos;achat en attente de paiement.</p>}
      <p className="muted" style={{ fontSize: ".85rem", marginTop: ".6rem" }}>
        Pièces d&apos;achat : factures fournisseurs à payer (à leur échéance), réceptions non facturées, annonces et commandes en cours (livraison prévue + délai fournisseurs) ; une échéance dépassée tombe sur le mois en cours. Pour les mois à venir, la ligne Fournisseurs retient le plus fort entre ces pièces et les achats objectifs.
        Mois écoulés (en noir) : règlements de caisse et factures négoce réglées, factures fournisseurs payées et réceptions non facturées (délai {S.cfg.delaiFournisseurs} j), charges pointées. Mois à venir (·p, en gris) : CA objectif + TVA {S.cfg.tvaVentes / 100} %, achats objectifs + TVA {S.cfg.tvaAchats / 100} % décalés du délai fournisseurs, charges prévues TTC, TVA nette reversée le mois suivant.
      </p>
    </>
  );
}
