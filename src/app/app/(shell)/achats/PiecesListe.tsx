import { FUSEAU } from "@/lib/fuseau";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { codesEtab } from "@/lib/stock-etab";
import { etablissementsFor } from "@/lib/societe";
import { RechercheAssistee } from "@/components/RechercheAssistee";
import { contient } from "@/lib/recherche-texte";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { ORDER_STATUS, knownSuppliers, piecesAchat } from "@/lib/achats";
import { dupliquerPiece } from "./actions";
import { apercuAchat } from "@/lib/apercu";
import { LigneClic } from "@/components/LigneClic";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { colonnesInitiales } from "@/lib/stock-colonnes";

const Row = ({ href, children }: { href?: string; children: React.ReactNode }) => (href ? <LigneClic href={href} double titre="Double-clic pour ouvrir la pièce en lecture">{children}</LigneClic> : <tr>{children}</tr>);

type SP = { q?: string; etab?: string; type?: string; fournisseur?: string; statut?: string; du?: string; au?: string; ok?: string };
const MODES = {
  consultation: { titre: "Consultation des achats", base: "/app/achats/consultation", aide: "Commandes, annonces et réceptions fournisseurs, toutes ensemble. Clique sur une pièce pour l'ouvrir." },
  modification: { titre: "Modification des achats", base: "/app/achats/modification", aide: "" },
  editions: { titre: "Éditions des pièces d'achat", base: "/app/achats/editions", aide: "" },
  duplication: { titre: "Duplication d'un achat", base: "/app/achats/duplication", aide: "" },
};

const NATURES: Record<string, string> = { commande: "Commande", annonce: "Annonce", reception: "Réception", facture: "Facture", retour: "Retour fournisseur", avoir_stock: "Avoir sur stock", avoir: "Avoir financier" };
const STATUTS: Record<string, string> = { annoncee: "Annoncée", partielle: "Reçue en partie", recue: "Reçue", annulee: "Annulée", a_payer: "À payer", payee: "Payée" };

/** Document imprimable d'une pièce d'achat (aperçu PDF). */
const docImpression = (t: string) => (t === "commande" || t === "reception" || t === "annonce" ? t : "facture");

export async function PiecesListe({ mode: modeT, searchParams, apres }: { mode: keyof typeof MODES; searchParams: Promise<SP>; apres?: React.ReactNode }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const mode: string = modeT;
  const M = MODES[modeT];
  const dup = modeT === "duplication" ? true : (false as boolean);
  const [all, suppliers] = await Promise.all([piecesAchat(tenant.id), knownSuppliers(tenant.id)]);
  const jour = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: FUSEAU });
  // GYL 10 déc. : par défaut, les dates du filtre sont celles du jour ; « Tout afficher » les vide.
  const auj = jour(new Date());
  const du = sp.du ?? auj, au = sp.au ?? auj;
  const etabs = etablissementsFor(tenant.settings).etablissements;
  const etab = codesEtab(sp.etab, tenant.settings);
  const qq = (sp.q ?? "").trim().toLowerCase();
  const rows = all.filter((p) =>
    (!sp.type || p.type === sp.type) && (!sp.fournisseur || contient(p.supplier, sp.fournisseur)) && (!sp.statut || p.status === sp.statut) && (!etab.length || etab.includes(p.etab)) &&
    (!du || jour(p.date) >= du) && (!au || jour(p.date) <= au) &&
    (!qq || [p.ref, p.orderRef, p.note, p.supplier].some((x) => (x ?? "").toLowerCase().includes(qq))));
  // Consultation (GYL 11 déc.) : toutes les pièces s'ouvrent de la même façon, en aperçu, et « Fermer » revient à cette liste.
  const ici = `${M.base}?${new URLSearchParams(Object.entries({ type: sp.type, etab: etab.join(",") || undefined, fournisseur: sp.fournisseur, statut: sp.statut, q: sp.q, du, au }).filter(([, v]) => v !== undefined) as [string, string][]).toString()}`;
  const apercu = (p: (typeof rows)[number]) => apercuAchat(docImpression(p.type) as "commande", p.id, ici);
  // Consultation : la pièce s'ouvre dans sa grille de saisie, en lecture seule (GYL 11 déc.).
  const lecture = (p: (typeof rows)[number]) => `/app/achats/consultation/piece?type=${p.type}&id=${p.id}&retour=${encodeURIComponent(ici)}`;
  // Modification : la fiche de la pièce, en saisie.
  const modif = (p: (typeof rows)[number]) =>
    p.type === "commande" ? `/app/stock/commandes/fiche?id=${p.id}`
    : p.type === "annonce" ? `/app/achats/annonces/fiche?id=${p.id}&modifier=1`
    : `/app/achats/factures/fiche?id=${p.id}&modifier=1`;
  // Fiche de la pièce (lecture) : statut, actions de suite.
  const lien = (p: (typeof rows)[number]) =>
    p.type === "commande" ? `/app/stock/commandes/fiche?id=${p.id}`
    : p.type === "annonce" ? `/app/achats/annonces/fiche?id=${p.id}`
    : p.type === "reception" ? `/app/achats/imprimer?doc=reception&id=${p.id}`
    : `/app/achats/factures/fiche?id=${p.id}`;
  const colonnes: ColDef[] = [
    { cle: "piece", label: "Pièce", groupe: "Pièce" }, { cle: "numero", label: "N°", groupe: "Pièce" }, { cle: "date", label: "Date", groupe: "Pièce" }, { cle: "fournisseur", label: "Fournisseur", groupe: "Pièce" },
    { cle: "bl", label: "Commande / BL", groupe: "Pièce" }, { cle: "etab", label: "Établissement", groupe: "Pièce" }, { cle: "lignes", label: "Lignes", groupe: "Montants", num: true },
    { cle: "qte", label: "Quantité", groupe: "Montants", num: true }, { cle: "ht", label: "Montant HT", groupe: "Montants", num: true, accent: true }, { cle: "statut", label: "Statut", groupe: "Pièce" },
    ...(mode === "modification" ? [{ cle: "actions", label: "Actions", groupe: "Pièce" }] : []),
  ];
  const initial = await colonnesInitiales(`tbl-achats-${mode}`, colonnes, ["piece", "numero", "date", "fournisseur", "bl", "lignes", "qte", "ht", "statut", ...(mode === "modification" ? ["actions"] : [])]);
  const lignes: LigneT[] = !dup ? rows.map((p) => {
    const st = p.type === "commande" ? ORDER_STATUS[p.status] ?? ORDER_STATUS.recue : { label: STATUTS[p.status] ?? p.status, color: "#344054" };
    const mod = mode === "modification" && p.modifiable && ecrire;
    return {
      id: p.type + p.id, href: mode === "consultation" ? lecture(p) : mode === "editions" ? `/app/achats/imprimer?doc=${docImpression(p.type)}&id=${p.id}` : apercu(p),
      cells: { piece: NATURES[p.type], numero: p.ref, date: p.date.toLocaleDateString("fr-FR", { timeZone: FUSEAU }), fournisseur: p.supplier, bl: p.type === "reception" ? [p.orderRef, p.note && `BL ${p.note}`].filter(Boolean).join(" · ") || "—" : p.type === "annonce" ? p.orderRef ?? "—" : p.note ?? "",
        etab: p.etab, lignes: String(p.nb), qte: p.qty.toLocaleString("fr-FR"), ht: euros(p.montant), statut: p.type === "reception" ? "Entrée en stock" : st.label, actions: mode === "modification" && !mod ? "Non modifiable" : "" },
      brut: { qte: p.qty, ht: p.montant / 100 }, tons: { statut: st.color },
      liens: mod ? { actions: { href: modif(p), label: "Modifier" } } : undefined,
    };
  }) : [];
  return (
    <>
      <h1>{M.titre}</h1>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      <form data-filtres key={`${sp.type}|${sp.etab}|${sp.fournisseur}|${sp.statut}|${sp.q}|${du}|${au}`} className="card row ach-filtres filtres-1l" style={{ alignItems: "center", marginBottom: ".5rem" }}>
        <div className="field"><label htmlFor="f-type">Pièce</label>
          <select id="f-type" name="type" defaultValue={sp.type ?? ""}><option value="">Toutes</option>{Object.entries(NATURES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field"><label htmlFor="f-four">Fournisseur</label>
          <RechercheAssistee type="fournisseur" id="f-four" name="fournisseur" defaultValue={sp.fournisseur ?? ""} placeholder="Tous" ariaLabel="Fournisseur" /></div>
        {etabs.length > 1 && <ChoixEtablissements options={etabs} value={etab} />}
        <div className="field"><label htmlFor="f-statut">Statut</label>
          <select id="f-statut" name="statut" defaultValue={sp.statut ?? ""}><option value="">Tous</option>{[...new Map([...Object.entries(ORDER_STATUS).map(([k, v]) => [k, v.label] as [string, string]), ...Object.entries(STATUTS)]).entries()].map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field"><label htmlFor="f-du">Du</label><input id="f-du" type="date" name="du" defaultValue={du} /></div>
        <div className="field"><label htmlFor="f-au">Au</label><input id="f-au" type="date" name="au" defaultValue={au} /></div>
        <div className="field"><label htmlFor="f-q">N° ou BL</label><input id="f-q" name="q" defaultValue={sp.q ?? ""} style={{ width: "8rem" }} /></div>
        <Link className="btn" href={`${M.base}?du=&au=`}>Tout afficher</Link>
      </form>
      {!dup ? <ZoneAjustee><TableauColonnes tableId={`tbl-achats-${mode}`} colonnes={colonnes} lignes={lignes} initial={initial} lienCle="numero"
        pied={{ numero: `${rows.length} pièce${rows.length > 1 ? "s" : ""}`, qte: rows.reduce((t, p) => t + p.qty, 0).toLocaleString("fr-FR"), ht: euros(rows.reduce((t, p) => t + p.montant, 0)) }} vide="Aucune pièce d'achat." /></ZoneAjustee> : (
      <ZoneAjustee>
      <table className={`list an-liste pieces-table${mode === "duplication" ? " dup-table" : ""}`}>
        <thead><tr><th>Pièce</th><th>N°</th><th>Date</th><th>Fournisseur</th><th>Commande / BL</th><th className="num">Lignes</th><th className="num">Quantité</th><th className="num">Montant HT</th><th>Statut</th>{mode !== "consultation" && mode !== "editions" && <th />}</tr></thead>
        <tbody>
          {rows.map((p) => {
            const st = p.type === "commande" ? ORDER_STATUS[p.status] ?? ORDER_STATUS.recue : { label: STATUTS[p.status] ?? p.status, bg: "#eef2f6", color: "#344054" };
            return (
              <Row key={p.type + p.id} href={mode === "consultation" ? lecture(p) : undefined}>
                <td>{NATURES[p.type]}</td>
                <td>{mode === "editions" ? <a href={`/app/achats/imprimer?doc=${docImpression(p.type)}&id=${p.id}`} target="_blank" rel="noreferrer" title="Aperçu à imprimer">{p.ref}</a> : mode === "consultation" ? p.ref : <a href={apercu(p)}>{p.ref}</a>}</td>
                <td>{p.date.toLocaleDateString("fr-FR", { timeZone: FUSEAU })}</td>
                <td>{p.supplier}</td>
                <td>{p.type === "reception" ? [p.orderRef, p.note && `BL ${p.note}`].filter(Boolean).join(" · ") || "—" : p.type === "annonce" ? p.orderRef ?? "—" : p.note ?? ""}</td>
                <td className="num">{p.nb}</td>
                <td className="num">{p.qty.toLocaleString("fr-FR")}</td>
                <td className="num">{euros(p.montant)}</td>
                <td><span className="badge" style={{ background: st.bg, color: st.color }}>{p.type === "reception" ? "Entrée en stock" : st.label}</span></td>
                {mode === "modification" && <td className="num">{p.modifiable && ecrire ? <Link className="btn btn-sm" href={modif(p)}>Modifier</Link> : <span className="muted" title={p.type === "reception" || p.type === "avoir_stock" ? "Stock déjà mouvementé : corriger par un mouvement exceptionnel ou un avoir" : "Pièce soldée, reçue ou annulée"}>Non modifiable</span>}</td>}
                {mode === "duplication" && (
                  <td className="num">
                    {ecrire && (
                      <form action={dupliquerPiece} className="dup-ligne"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="type" value={p.type} />
                        <select name="cible" defaultValue={p.type === "reception" ? "commande" : p.type} aria-label="Dupliquer en" title="Nature de la copie">{Object.entries(NATURES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                        <button className="btn btn-sm">Dupliquer</button></form>
                    )}
                  </td>
                )}
              </Row>
            );
          })}
          {!rows.length && <tr><td colSpan={10} className="muted">Aucune pièce d&apos;achat.</td></tr>}
        </tbody>
        {rows.length > 1 && (
          <tfoot><tr><th colSpan={6}>{rows.length} pièces</th><th className="num">{rows.reduce((s, p) => s + p.qty, 0).toLocaleString("fr-FR")}</th><th className="num">{euros(rows.reduce((s, p) => s + p.montant, 0))}</th><th colSpan={2} /></tr></tfoot>
        )}
      </table>
      </ZoneAjustee>)}
      {apres}
    </>
  );
}
