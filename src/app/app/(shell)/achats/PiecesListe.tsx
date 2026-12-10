import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { ORDER_STATUS, knownSuppliers, piecesAchat } from "@/lib/achats";
import { dupliquerPiece } from "./actions";

type SP = { type?: string; fournisseur?: string; statut?: string; du?: string; au?: string; ok?: string };
const MODES = {
  consultation: { titre: "Consultation des achats", base: "/app/achats/consultation", aide: "Commandes, annonces et réceptions fournisseurs, toutes ensemble. Clique sur une pièce pour l'ouvrir." },
  modification: { titre: "Modification des achats", base: "/app/achats/modification", aide: "Seules les commandes en brouillon ou envoyées se modifient. Une réception enregistrée ne se modifie pas : passe un mouvement exceptionnel pour corriger le stock." },
  editions: { titre: "Éditions des pièces d'achat", base: "/app/achats/editions", aide: "" },
  duplication: { titre: "Duplication d'un achat", base: "/app/achats/duplication", aide: "Copie une commande ou une réception en nouvelle commande brouillon (mêmes articles, quantités et prix), pour renouveler un achat." },
};

const NATURES: Record<string, string> = { commande: "Commande", annonce: "Annonce", reception: "Réception", facture: "Facture", avoir_stock: "Avoir sur stock", avoir: "Avoir financier" };
const STATUTS: Record<string, string> = { annoncee: "Annoncée", partielle: "Reçue en partie", recue: "Reçue", annulee: "Annulée", a_payer: "À payer", payee: "Payée" };

/** Document imprimable d'une pièce d'achat (aperçu PDF). */
const docImpression = (t: string) => (t === "commande" || t === "reception" || t === "annonce" ? t : "facture");

export async function PiecesListe({ mode, searchParams, apres }: { mode: keyof typeof MODES; searchParams: Promise<SP>; apres?: React.ReactNode }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const M = MODES[mode];
  const [all, suppliers] = await Promise.all([piecesAchat(tenant.id), knownSuppliers(tenant.id)]);
  const jour = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  // GYL 10 déc. : par défaut, les dates du filtre sont celles du jour ; « Tout afficher » les vide.
  const auj = jour(new Date());
  const du = sp.du ?? auj, au = sp.au ?? auj;
  const rows = all.filter((p) =>
    (mode !== "modification" || (p.type === "commande" && (p.status === "brouillon" || p.status === "envoyee"))) &&
    (mode !== "duplication" || p.type === "commande" || p.type === "reception") &&
    (!sp.type || p.type === sp.type) && (!sp.fournisseur || p.supplier === sp.fournisseur) && (!sp.statut || p.status === sp.statut) &&
    (!du || jour(p.date) >= du) && (!au || jour(p.date) <= au));
  // Chaque pièce s'ouvre sur sa propre fiche (la réception : son bon, en lecture).
  const lien = (p: (typeof rows)[number]) =>
    p.type === "commande" ? `/app/stock/commandes/fiche?id=${p.id}`
    : p.type === "annonce" ? `/app/achats/annonces/fiche?id=${p.id}`
    : p.type === "reception" ? `/app/achats/imprimer?doc=reception&id=${p.id}`
    : `/app/achats/factures/fiche?id=${p.id}`;
  return (
    <>
      <h1>{M.titre}</h1>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      <form className="card row ach-filtres" style={{ alignItems: "flex-end", marginBottom: "1rem" }}>
        {mode !== "modification" && (
          <div className="field"><label htmlFor="f-type">Pièce</label>
            <select id="f-type" name="type" defaultValue={sp.type ?? ""}><option value="">Toutes</option>{Object.entries(NATURES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        )}
        <div className="field"><label htmlFor="f-four">Fournisseur</label>
          <select id="f-four" name="fournisseur" defaultValue={sp.fournisseur ?? ""}><option value="">Tous</option>{suppliers.map((s) => <option key={s}>{s}</option>)}</select></div>
        {mode === "consultation" && (
          <div className="field"><label htmlFor="f-statut">Statut</label>
            <select id="f-statut" name="statut" defaultValue={sp.statut ?? ""}><option value="">Tous</option>{Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
        )}
        <div className="field"><label htmlFor="f-du">Du</label><input id="f-du" type="date" name="du" defaultValue={du} /></div>
        <div className="field"><label htmlFor="f-au">Au</label><input id="f-au" type="date" name="au" defaultValue={au} /></div>
        <button className="btn">Filtrer</button>
        <Link className="btn" href={`${M.base}?du=&au=`}>Tout afficher</Link>
      </form>
      <ZoneAjustee>
      <table className="list an-liste">
        <thead><tr><th>Pièce</th><th>N°</th><th>Date</th><th>Fournisseur</th><th>Commande / BL</th><th className="num">Lignes</th><th className="num">Quantité</th><th className="num">Montant HT</th><th>Statut</th>{mode !== "consultation" && mode !== "editions" && <th />}</tr></thead>
        <tbody>
          {rows.map((p) => {
            const st = p.type === "commande" ? ORDER_STATUS[p.status] ?? ORDER_STATUS.recue : { label: STATUTS[p.status] ?? p.status, bg: "#eef2f6", color: "#344054" };
            return (
              <tr key={p.type + p.id}>
                <td>{NATURES[p.type]}</td>
                <td>{mode === "editions" ? <a href={`/app/achats/imprimer?doc=${docImpression(p.type)}&id=${p.id}`} target="_blank" rel="noreferrer" title="Aperçu à imprimer">{p.ref}</a> : p.type === "reception" ? <a href={lien(p)} target="_blank" rel="noreferrer">{p.ref}</a> : <Link href={lien(p)}>{p.ref}</Link>}</td>
                <td>{p.date.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</td>
                <td>{p.supplier}</td>
                <td>{p.type === "reception" ? [p.orderRef, p.note && `BL ${p.note}`].filter(Boolean).join(" · ") || "—" : p.type === "annonce" ? p.orderRef ?? "—" : p.note ?? ""}</td>
                <td className="num">{p.nb}</td>
                <td className="num">{p.qty.toLocaleString("fr-FR")}</td>
                <td className="num">{euros(p.montant)}</td>
                <td><span className="badge" style={{ background: st.bg, color: st.color }}>{p.type === "reception" ? "Entrée en stock" : st.label}</span></td>
                {mode === "modification" && <td className="num"><Link className="btn btn-sm" href={lien(p)}>Modifier</Link></td>}
                {mode === "duplication" && (
                  <td className="num">
                    {ecrire && (
                      <form action={dupliquerPiece}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="type" value={p.type} /><button className="btn btn-sm">Dupliquer</button></form>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
          {!rows.length && <tr><td colSpan={10} className="muted">Aucune pièce d&apos;achat.</td></tr>}
        </tbody>
        {rows.length > 1 && (
          <tfoot><tr><th colSpan={6}>{rows.length} pièces</th><th className="num">{rows.reduce((s, p) => s + p.qty, 0).toLocaleString("fr-FR")}</th><th className="num">{euros(rows.reduce((s, p) => s + p.montant, 0))}</th><th colSpan={2} /></tr></tfoot>
        )}
      </table>
      </ZoneAjustee>
      {apres}
    </>
  );
}
