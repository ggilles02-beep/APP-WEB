// Contenu d'un ticket de caisse selon sa mise en page (Paramètres › Documents › Modèle de ticket).
// La mise en page « Classique » reproduit le ticket d'origine à l'identique.
import { Fragment, type ReactNode } from "react";
import { euros } from "@/lib/money";
import { blocVisible, LARGEUR_BARRES_MM, SUIT_OPTIONS, type BlocTicket, type MiseTicket, type TicketData } from "@/lib/tickets-modeles";
import { codeTicket, ean13Svg, ean13Valide } from "@/lib/barcode";

const GROUPE: Record<BlocTicket, string> = {
  logo: "tete", entete: "tete", coordonnees: "tete", titre: "tete",
  numero: "meta", date: "meta", vendeur: "meta", client: "meta", infos: "meta",
  lignes: "lignes", total: "tot", reglements: "tot", points: "points", tva: "tva", pied: "pied", empreinte: "empreinte",
};

const promoDe = (l: TicketData["lignes"][number]) => (l.promos ?? []).reduce((t, p) => t + p.cents, 0);

export function TicketRendu({ m, d }: { m: MiseTicket; d: TicketData }) {
  const vis = (k: BlocTicket) => {
    if (!blocVisible(m, k)) return false;
    const o = SUIT_OPTIONS[k];
    if (o && !d.options[o]) return false;
    if (m.sansPrix && (k === "total" || k === "reglements" || k === "tva" || k === "points")) return false;
    switch (k) {
      case "logo": return !!d.logoUrl;
      case "titre": return !!m.titre;
      case "vendeur": return !!d.vendeur;
      case "client": return !!d.client;
      case "infos": return d.infos.length > 0;
      case "points": return !!d.points;
      default: return true;
    }
  };
  // Blocs visibles, regroupés comme sur le ticket d'origine (en-tête, informations, articles, total…).
  const groupes: { g: string; blocs: BlocTicket[] }[] = [];
  for (const k of m.ordre) {
    if (!vis(k)) continue;
    const g = GROUPE[k];
    const der = groupes[groupes.length - 1];
    if (der && der.g === g) der.blocs.push(k); else groupes.push({ g, blocs: [k] });
  }
  const sep = (i: number) => {
    if (m.separateur === "aucun") return <div key={`s${i}`} style={{ height: 8 }} />;
    if (m.separateur === "etoiles") return <div key={`s${i}`} aria-hidden style={{ height: 12, margin: "3px 0", backgroundImage: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='14' height='12'><text x='7' y='11' font-size='12' font-family='monospace' text-anchor='middle'>*</text></svg>")`, backgroundRepeat: "repeat-x", backgroundPosition: "center" }} />;
    const st: React.CSSProperties | undefined = m.separateur === "plein" ? { borderTopStyle: "solid" } : m.separateur === "double" ? { borderTopStyle: "double", borderTopWidth: 4 } : m.separateur === "points" ? { borderTopStyle: "dotted", borderTopWidth: 2 } : undefined;
    return <hr key={`s${i}`} style={st} />;
  };
  const nom = (txt: string) => m.enteteStyle === "inverse"
    ? <div style={{ background: "#000", color: "#fff", fontWeight: 800, fontSize: 16, padding: "4px 6px", margin: "0 0 3px", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>{txt}</div>
    : <b style={{ fontSize: m.enteteStyle === "grand" ? 19 : 15, letterSpacing: m.enteteStyle === "grand" ? "0.04em" : undefined }}>{txt}</b>;
  const tete = (b: BlocTicket[]) => (
    <div className={m.alignEntete === "centre" ? "c" : undefined}>
      {b.map((k) => (
        <Fragment key={k}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {k === "logo" && <img src={d.logoUrl!} alt="" className="ticket-logo" />}
          {k === "entete" && nom(d.header)}
          {k === "coordonnees" && <div style={{ fontSize: 11 }}>{d.shopLines.map((l, i) => <div key={i}>{l}</div>)}</div>}
          {k === "titre" && <div style={{ fontWeight: 800, fontSize: 14, marginTop: 4 }}>{m.titre}</div>}
        </Fragment>
      ))}
    </div>
  );
  const meta = (b: BlocTicket[]) => {
    const parts: ReactNode[] = [];
    for (const k of b) {
      if (k === "numero") parts.push(<Fragment key={k}>Ticket N° {d.numero}</Fragment>);
      if (k === "date") parts.push(<Fragment key={k}>{d.date}</Fragment>);
      if (k === "vendeur") parts.push(<Fragment key={k}>Vendeur : {d.vendeur}</Fragment>);
      if (k === "client") parts.push(<Fragment key={k}>Client : {d.client}</Fragment>);
      if (k === "infos") d.infos.forEach((l) => parts.push(<span key={l}>{l}</span>));
    }
    return <div>{parts.map((p, i) => <Fragment key={i}>{i > 0 && <br />}{p}</Fragment>)}</div>;
  };
  const dessin = (l: { barres?: string }) => !!m.dessinBarres && !!l.barres && ean13Valide(l.barres);
  const lignes = (
    <table>
      <tbody>
        {d.lignes.map((l, i) => (
          <Fragment key={i}>
            <tr>
              <td>
                {(l.code || (l.barres && !dessin(l))) && <span>{[l.code, !dessin(l) && l.barres].filter(Boolean).join(" ")} </span>}{l.label}
                {m.detailLigne && !m.sansPrix && (
                  <>
                    <br />
                    <small>
                      {l.qte.toLocaleString("fr-FR")} × {euros(l.puCents)}
                      {!m.remisesEnAvant && l.remiseCents > 0 && ` (remise −${euros(l.remiseCents)})`}
                    </small>
                  </>
                )}
                {m.sansPrix && <><br /><small>Quantité : {l.qte.toLocaleString("fr-FR")}</small></>}
                {!m.sansPrix && !m.remisesEnAvant && d.promoDetail && l.promos?.map((p, j) => <Fragment key={j}><br /><small>Promo {p.nom} −{euros(p.cents)}</small></Fragment>)}
                {l.note && <><br /><small>  * {l.note}</small></>}
                {dessin(l) && <div className="ticket-codebarres-ligne c" style={{ width: `min(${LARGEUR_BARRES_MM[m.tailleBarres ?? "grand"]}mm, 100%)`, margin: "3px auto 2px" }} dangerouslySetInnerHTML={{ __html: ean13Svg(l.barres!, 26) }} />}
                {l.garantie && <><br /><small>{l.garantie}</small></>}
              </td>
              {!m.sansPrix && (
                <td style={{ textAlign: "right" }}>
                  {m.remisesEnAvant && l.remiseCents + promoDe(l) > 0 && <><s style={{ fontSize: "0.85em" }}>{euros(l.totalCents + l.remiseCents + promoDe(l))}</s><br /></>}
                  {euros(l.totalCents)}
                </td>
              )}
            </tr>
            {m.remisesEnAvant && !m.sansPrix && l.promos?.map((p, j) => <tr key={`p${j}`}><td style={{ paddingLeft: 8, fontWeight: 700 }}>{d.promoDetail ? `Promo ${p.nom}` : "Promotion"}</td><td style={{ textAlign: "right", fontWeight: 700 }}>−{euros(p.cents)}</td></tr>)}
            {m.remisesEnAvant && !m.sansPrix && l.remiseCents > 0 && <tr><td style={{ paddingLeft: 8, fontWeight: 700 }}>Remise</td><td style={{ textAlign: "right", fontWeight: 700 }}>−{euros(l.remiseCents)}</td></tr>}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
  const tot = (b: BlocTicket[]) => (
    <table>
      <tbody>
        {b.includes("total") && <tr style={{ ...(m.totalGrand ? { fontSize: "1.25em" } : {}), ...(m.totalCadre ? { outline: "2px solid currentColor", outlineOffset: -1 } : {}) }}><td style={m.totalCadre ? { padding: "4px 4px" } : undefined}><b>TOTAL TTC</b></td><td style={{ textAlign: "right", ...(m.totalCadre ? { padding: "4px 4px" } : {}) }}><b>{euros(d.totalCents)}</b></td></tr>}
        {b.includes("total") && !!d.arrondiCents && <tr><td>Arrondi espèces</td><td style={{ textAlign: "right" }}>{d.arrondiCents > 0 ? "+" : "−"}{euros(Math.abs(d.arrondiCents))}</td></tr>}
        {b.includes("reglements") && d.reglements.map((p, i) => <tr key={i}><td>{p.label}</td><td style={{ textAlign: "right" }}>{euros(p.montantCents)}</td></tr>)}
      </tbody>
    </table>
  );
  const promos = d.lignes.reduce((t, l) => t + promoDe(l), 0);
  const remises = d.lignes.reduce((t, l) => t + l.remiseCents, 0) + promos;
  // Économies : modèle « remises en avant », ou ticket avec promotion quand le réglage le demande.
  const economie = !m.sansPrix && remises > 0 && (m.remisesEnAvant || (!!d.promoEconomie && promos > 0));
  const tva = (
    <table>
      <tbody>
        <tr><td>TVA</td><td style={{ textAlign: "right" }}>HT</td><td style={{ textAlign: "right" }}>TVA</td></tr>
        {d.tva.map((v) => <tr key={v.taux}><td>{v.taux}</td><td style={{ textAlign: "right" }}>{euros(v.ht)}</td><td style={{ textAlign: "right" }}>{euros(v.tva)}</td></tr>)}
      </tbody>
    </table>
  );
  const out: ReactNode[] = [];
  if (d.duplicata) out.push(<div key="duplicata" className="c ticket-duplicata" style={{ fontWeight: 800, fontSize: 14, border: "2px solid currentColor", padding: "2px 4px", margin: "0 0 6px" }}>{d.duplicata}</div>);
  groupes.forEach(({ g, blocs }, i) => {
    if (i > 0 && g !== "points" && g !== "empreinte") out.push(sep(i));
    if (g === "tete") out.push(<Fragment key={g + i}>{tete(blocs)}</Fragment>);
    if (g === "meta") out.push(<Fragment key={g + i}>{meta(blocs)}</Fragment>);
    if (g === "lignes") out.push(<Fragment key={g + i}>{lignes}</Fragment>);
    if (g === "tot") out.push(<Fragment key={g + i}>{tot(blocs)}{economie && <div style={{ fontWeight: 700 }}>Vous avez économisé {euros(remises)}</div>}</Fragment>);
    if (g === "points") out.push(<div key={g + i}>Points fidélité gagnés : {d.points}</div>);
    if (g === "tva") out.push(<Fragment key={g + i}>{tva}</Fragment>);
    if (g === "pied") out.push(<div key={g + i}>{d.conditions?.length ? <div style={{ fontSize: "0.8em", lineHeight: 1.25, margin: "4px 0", overflowWrap: "normal", wordBreak: "normal" }}>{d.conditions.map((c, j) => <p key={j} style={{ margin: "2px 0" }}>{c}</p>)}</div> : null}<div className="c" style={{ whiteSpace: "pre-line" }}>{d.pied}</div></div>);
    if (g === "empreinte") out.push(<div key={g + i} className="c" style={{ fontSize: 9, marginTop: 6, wordBreak: "break-all" }}>Empreinte : {d.empreinte}</div>);
  });
  // Code-barres du n° de ticket (retour client avec contrôle), sur tous les modèles.
  if (d.numero && d.numeroCode != null) out.push(<div key="codebarres" className="c ticket-codebarres" style={{ width: 150, margin: "6px auto 0" }} dangerouslySetInnerHTML={{ __html: ean13Svg(codeTicket(d.numeroCode), 30) }} />);
  if (m.sansPrix) out.push(<div key="cadeau" className="c" style={{ fontSize: 10, marginTop: 6 }}>Ticket sans prix : ne vaut pas justificatif de paiement.</div>);
  return <>{out}</>;
}

/** Style du conteneur .ticket selon la mise en page (rien pour la police et la taille d'origine). */
export function styleTicket(m: MiseTicket): React.CSSProperties | undefined {
  const s: React.CSSProperties = {};
  if (m.police === "sans") s.fontFamily = "Arial, Helvetica, sans-serif";
  if (m.taille !== 12) s.fontSize = Math.round((m.taille * 9.4) / 12 * 10) / 10; // 12 = police normale d'une imprimante POS (48 colonnes sur 80 mm)
  return Object.keys(s).length ? s : undefined;
}
