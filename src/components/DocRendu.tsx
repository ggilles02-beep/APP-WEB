// Mise en page d'une pièce selon un modèle de document. Sans état : sert à l'impression et à l'aperçu de l'éditeur.
import { infoVisible, largeurPage, lib, montant, ORDRE_DEFAUT, remplir, type BlocDoc, type DocConfig, type DocData } from "@/lib/documents";
import type { ReactNode } from "react";

const pct = (r: number, l: string) => `${(r / 100).toLocaleString(l === "en" ? "en-GB" : l === "es" ? "es-ES" : "fr-FR")} %`;

export function DocRendu({ c, d, logoUrl, apercu = false }: { c: DocConfig; d: DocData; logoUrl?: string | null; apercu?: boolean }) {
  const L = c.langue;
  const t = (s: string) => remplir(s, d, L);
  const nb = (n: number) => n.toLocaleString(L === "en" ? "en-GB" : L === "es" ? "es-ES" : "fr-FR");
  const cols = c.colonnes.filter((k) => k.visible);
  const num = new Set(["qte", "pu", "remise", "tva", "ht", "ttc"]);
  const cell = (k: string, l: DocData["lignes"][number]) => {
    switch (k) {
      case "code": return l.code ?? "";
      case "ref": return l.ref ?? "";
      case "designation": return l.designation;
      case "qte": return nb(l.qte);
      case "pu": return l.puCents != null ? montant(l.puCents, L) : "";
      case "remise": return l.remisePct ? pct(l.remisePct * 100, L) : "";
      case "tva": return l.tvaRate != null ? pct(l.tvaRate, L) : "";
      case "ht": return l.htCents != null ? montant(l.htCents, L) : "";
      case "ttc": return l.ttcCents != null ? montant(l.ttcCents, L) : "";
      default: return "";
    }
  };
  const moderne = c.style === "moderne";
  const encadre = c.style === "encadre";
  const tot = d.totaux;
  const showTot = tot && (c.totaux.ht || c.totaux.tva || c.totaux.ttc);
  const logo = c.logo.afficher && logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logoUrl} alt="" style={{ height: c.logo.hauteur, maxWidth: "45%", objectFit: "contain" }} />
  ) : null;
  const emetteur = c.emetteur.afficher ? (
    <div className="dr-emetteur">
      <b>{d.emetteur.nom}</b>
      {c.emetteur.adresse && d.emetteur.adresse.map((x, i) => <div key={i}>{x}</div>)}
      {c.emetteur.telephone && d.emetteur.telephone && <div>Tél. {d.emetteur.telephone}</div>}
      {c.emetteur.siret && d.emetteur.siret && <div>SIRET {d.emetteur.siret}</div>}
      {c.emetteur.tva && d.emetteur.tva && <div>TVA {d.emetteur.tva}</div>}
      {c.emetteur.texte && <div style={{ whiteSpace: "pre-line" }}>{t(c.emetteur.texte)}</div>}
    </div>
  ) : null;
  const dest = (
    <div className="dr-dest" style={{ borderColor: encadre ? c.couleur : undefined }}>
      {d.destinataire.titre && infoVisible(c, "titreDest") && <small>{d.destinataire.titre}</small>}
      <b>{d.destinataire.nom}</b>
      {d.destinataire.code && infoVisible(c, "codeClient") && <div>{lib("codeClient", L)} {d.destinataire.code}</div>}
      {infoVisible(c, "adresseDest") && d.destinataire.adresse.map((x, i) => <div key={i}>{x}</div>)}
    </div>
  );
  const infos = (
    <div className="dr-infos">
      {infoVisible(c, "titre") && <h1 style={{ color: moderne ? "#fff" : c.couleur, background: moderne ? c.couleur : undefined }}>{t(c.titre)}</h1>}
      {infoVisible(c, "date") && <div>{lib("date", L)} : {d.date}</div>}
      {d.echeance && infoVisible(c, "echeance") && <div>{lib("echeance", L)} : {d.echeance}</div>}
      {d.reference && infoVisible(c, "reference") && <div>{lib("reference", L)} : {d.reference}</div>}
    </div>
  );
  const libre = !!c.entete?.libre;
  const garBloc = !!c.garantieBloc && !!d.mentions?.length;
  const blocs: Record<BlocDoc, ReactNode> = {
    intro: c.intro ? <p className="dr-texte">{t(c.intro)}</p> : null,
    lignes: (
      <table className="dr-table">
        <thead><tr>{cols.map((k) => <th key={k.key} className={num.has(k.key) ? "num" : ""} style={moderne ? { background: c.couleur, color: "#fff" } : { borderColor: c.couleur }}>{k.label}</th>)}</tr></thead>
        <tbody>{d.lignes.map((l, i) => <tr key={i}>{cols.map((k) => <td key={k.key} className={num.has(k.key) ? "num" : ""}>{cell(k.key, l)}</td>)}</tr>)}</tbody>
      </table>
    ),
    totaux: showTot ? (
      <div className="dr-totaux">
        {c.totaux.detailTva && tot.parTaux.length > 0 ? (
          <table className="dr-table dr-tva">
            <thead><tr><th>{lib("taux", L)}</th><th className="num">{lib("base", L)}</th><th className="num">{lib("totalTva", L)}</th></tr></thead>
            <tbody>{tot.parTaux.map((x) => <tr key={x.taux}><td>{pct(x.taux, L)}</td><td className="num">{montant(x.baseCents, L)}</td><td className="num">{montant(x.tvaCents, L)}</td></tr>)}</tbody>
          </table>
        ) : <span />}
        <table className="dr-table dr-somme">
          <tbody>
            {c.totaux.ht && <tr><td>{lib("totalHt", L)}</td><td className="num">{montant(tot.htCents, L)}</td></tr>}
            {c.totaux.tva && <tr><td>{lib("totalTva", L)}</td><td className="num">{montant(tot.tvaCents, L)}</td></tr>}
            {c.totaux.ttc && <tr className="dr-ttc" style={moderne ? { background: c.couleur, color: "#fff" } : { borderColor: c.couleur }}><th>{lib("totalTtc", L)}</th><th className="num">{montant(tot.ttcCents, L)}</th></tr>}
          </tbody>
        </table>
      </div>
    ) : null,
    notes: infoVisible(c, "notes") ? d.notes.map((n, i) => <p key={i} className="dr-texte">{n}</p>) : null,
    conditions: (
      <>
        {garBloc ? <div className="dr-garantie" style={{ borderColor: c.couleur }}><b style={{ color: c.couleur }}>{{ fr: "Conditions de garantie", en: "Warranty terms", es: "Condiciones de garantía", ar: "شروط الضمان" }[L] ?? "Conditions de garantie"}</b>{d.mentions!.map((m, i) => <p key={i}>{m}</p>)}</div> : null}
        {c.conditions ? <p className="dr-texte"><b>{t(c.conditions)}</b></p> : null}
      </>
    ),
    signature: c.signature ? <div className="dr-signature">{lib("signature", L)} :</div> : null,
    mentions: c.mentions ? <p className="dr-mentions">{t(c.mentions)}</p> : null,
  };
  return (
    <div
      className={`dr-page dr-${c.style}${apercu ? " dr-apercu" : ""}`}
      style={{
        fontFamily: `"${c.police}", Arial, sans-serif`, fontSize: c.taille, color: c.couleurTexte,
        padding: `${c.marges}mm`, width: apercu ? `${largeurPage(c)}mm` : undefined, ["--dr-c" as string]: c.couleur,
      }}
    >
      {libre ? (
        <div className="dr-entete-libre" style={{ height: `${c.entete!.hauteur}mm` }}>
          {([["logo", logo], ["emetteur", emetteur], ["infos", infos], ["dest", dest]] as const).map(([k, el]) => {
            const q = c.entete!.pos[k];
            return el && q ? <div key={k} className={`dr-libre dr-libre-${k}`} data-bloc={k} style={{ left: `${q.x}mm`, top: `${q.y}mm`, width: `${q.w}mm` }}>{el}</div> : null;
          })}
        </div>
      ) : (<>
      <header className="dr-head" style={{ flexDirection: c.logo.position === "droite" ? "row-reverse" : "row", justifyContent: c.logo.position === "centre" ? "center" : "space-between" }}>
        {c.logo.position === "centre" ? (
          <div style={{ textAlign: "center" }}>{logo}{emetteur}</div>
        ) : (<>{logo ?? <span />}{emetteur}</>)}
      </header>
      <div className="dr-bloc" style={{ flexDirection: c.destinataire === "gauche" ? "row-reverse" : "row" }}>
        {infos}
        {dest}
      </div>
      </>)}
      {(c.ordre ?? ORDRE_DEFAUT).map((k) => <div key={k} className={`dr-b dr-b-${k}`} data-bloc-corps={k}>{blocs[k]}</div>)}
      {(c.pied || c.numeroPage || (!garBloc && d.mentions?.length)) && (
        <footer className="dr-pied" style={{ borderColor: c.couleur }}>
          {!garBloc && d.mentions?.length ? <div className="dr-mentions">{d.mentions.map((m, i) => <p key={i}>{m}</p>)}</div> : null}
          <span>{t(c.pied)}</span>
          {c.numeroPage && <span className="dr-numpage">{lib("page", L)} 1</span>}
        </footer>
      )}
    </div>
  );
}
