import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { MODES_REGLEMENT, TYPES, estType, modifiable, refDoc, statut, type TypeDoc } from "@/lib/negoce";
import { aujourdhui, clientsNegoce, produitsNegoce, plusJours } from "@/lib/negoce-serveur";
import { NegoceLines } from "@/components/NegoceLines";
import { enregistrerDoc, generer, traiter } from "../actions";

type SP = { id?: string; type?: string; depuis?: string; client?: string; ok?: string; err?: string; lecture?: string };
const jj = (d?: string | null) => (d ? d.split("-").reverse().join("/") : "—");

/** Fiche d'une pièce de vente négoce : saisie, modification ou consultation, avec les suites possibles. */
export default async function FicheNegoce({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const d = sp.id ? await db.query.salesDocs.findFirst({ where: and(eq(schema.salesDocs.id, sp.id), eq(schema.salesDocs.tenantId, tenant.id)) }) : undefined;
  const depuis = !d && sp.depuis ? await db.query.salesDocs.findFirst({ where: and(eq(schema.salesDocs.id, sp.depuis), eq(schema.salesDocs.tenantId, tenant.id)) }) : undefined;
  const type: TypeDoc = d && estType(d.type) ? d.type : estType(sp.type) ? sp.type : "devis";
  const [products, clients, lies] = await Promise.all([
    produitsNegoce(tenant.id),
    clientsNegoce(tenant.id),
    d ? db.query.salesDocs.findMany({ where: eq(schema.salesDocs.tenantId, tenant.id) }) : Promise.resolve([]),
  ]);
  const edit = ecrire && (!d || modifiable(d));
  const st = d ? statut(d.type, d.status) : null;
  const origines = d ? lies.filter((x) => d.sourceIds.includes(x.id)) : [];
  const suites = d ? lies.filter((x) => x.sourceIds.includes(d.id)) : [];
  const initial = d
    ? d.lines.map((l) => ({ productId: l.productId, qty: l.qty, priceCents: l.priceCents, remisePct: l.remisePct, info: d.type === "commande" ? String(l.done ?? 0) : undefined }))
    : depuis
      ? depuis.lines.map((l) => ({ productId: l.productId, qty: Math.round((l.qty - (l.done ?? 0)) * 1000) / 1000, priceCents: l.priceCents, remisePct: l.remisePct, info: String(l.qty) })).filter((l) => l.qty > 0)
      : [];
  const clientId = d?.customerId ?? depuis?.customerId ?? sp.client ?? "";
  const lot = (action: string, label: string, cls = "btn") => (
    <form action={traiter}><input type="hidden" name="id" value={d!.id} /><input type="hidden" name="action" value={action} /><input type="hidden" name="back" value={`/app/negoce/fiche?id=${d!.id}`} /><button className={cls}>{label}</button></form>
  );
  const gen = (op: string, label: string, cls = "btn btn-primary") => (
    <form action={generer}><input type="hidden" name="id" value={d!.id} /><input type="hidden" name="op" value={op} /><input type="hidden" name="back" value={`/app/negoce/fiche?id=${d!.id}`} /><button className={cls}>{label}</button></form>
  );
  return (
    <>
      <div className="row">
        <h1>{d ? `${TYPES[type].label} ${refDoc(type, d.number)}` : depuis ? `Livraison de la commande ${refDoc("commande", depuis.number)}` : `Nouveau : ${TYPES[type].label.toLowerCase()}`}</h1>
        {st && <span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>}
        <span className="spacer" />
        {d && <a className="btn" href={`/app/negoce/imprimer?id=${d.id}`} target="_blank" rel="noreferrer">Imprimer</a>}
      </div>
      {sp.ok && <p className="ok">✅ Enregistré</p>}
      {sp.err === "client" && <p className="error">Choisis le client.</p>}
      {sp.err === "lignes" && <p className="error">Ajoute au moins un article avec une quantité.</p>}
      {sp.err === "statut" && <p className="error">Cette pièce ne peut plus être modifiée : elle a déjà une suite (livraison, facture…).</p>}
      {(origines.length > 0 || suites.length > 0) && (
        <p className="muted">
          {origines.length > 0 && <>Vient de : {origines.map((o) => <Link key={o.id} href={`/app/negoce/fiche?id=${o.id}`} style={{ marginRight: ".5rem" }}>{TYPES[o.type as TypeDoc]?.court} {refDoc(o.type, o.number)}</Link>)} </>}
          {suites.length > 0 && <>Suite : {suites.map((o) => <Link key={o.id} href={`/app/negoce/fiche?id=${o.id}`} style={{ marginRight: ".5rem" }}>{TYPES[o.type as TypeDoc]?.court} {refDoc(o.type, o.number)}</Link>)}</>}
        </p>
      )}
      <form action={enregistrerDoc} className="card">
        <input type="hidden" name="id" value={d?.id ?? ""} />
        <input type="hidden" name="type" value={type} />
        <input type="hidden" name="depuis" value={depuis?.id ?? ""} />
        <div className="form-grid">
          <div className="field">
            <label htmlFor="n-client">Client</label>
            <select id="n-client" name="customerId" defaultValue={clientId} required disabled={!edit || !!depuis}>
              <option value="">— Choisir —</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ""}{c.name}</option>)}
              {d && d.customerId && !clients.some((c) => c.id === d.customerId) && <option value={d.customerId}>{d.customerName}</option>}
            </select>
            {depuis && <input type="hidden" name="customerId" value={clientId} />}
          </div>
          <div className="field"><label htmlFor="n-date">Date</label><input id="n-date" type="date" name="date" defaultValue={d?.date ?? aujourdhui()} disabled={!edit} /></div>
          {type === "facture" ? (
            <div className="field"><label htmlFor="n-ech">Échéance</label><input id="n-ech" type="date" name="dueDate" defaultValue={d?.dueDate ?? plusJours(aujourdhui(), 30)} disabled={!edit} /></div>
          ) : type === "devis" ? (
            <div className="field"><label htmlFor="n-val">Valable jusqu&apos;au</label><input id="n-val" type="date" name="dueDate" defaultValue={d?.dueDate ?? plusJours(aujourdhui(), 30)} disabled={!edit} /></div>
          ) : (
            <div className="field"><label htmlFor="n-liv">{type === "commande" ? "Livraison souhaitée" : "Date de livraison"}</label><input id="n-liv" type="date" name="dueDate" defaultValue={d?.dueDate ?? ""} disabled={!edit} /></div>
          )}
          <div className="field"><label htmlFor="n-ref">Référence du client</label><input id="n-ref" name="customerRef" defaultValue={d?.customerRef ?? depuis?.customerRef ?? ""} disabled={!edit} /></div>
          <div className="field span2"><label htmlFor="n-note">Remarque</label><input id="n-note" name="note" defaultValue={d?.note ?? ""} disabled={!edit} /></div>
        </div>
        <NegoceLines products={products} initial={initial} readOnly={!edit} infoLabel={d?.type === "commande" ? "Livré" : depuis ? "Commandé" : undefined} />
        {edit && <div className="soc-actions" style={{ marginTop: "1rem" }}><button className="btn btn-primary">{d ? "Enregistrer" : type === "livraison" ? "Valider la livraison (sortie de stock)" : type === "facture" ? "Valider la facture" : "Enregistrer"}</button></div>}
        {!d && (type === "livraison" || type === "facture") && <p className="muted">À la validation, les quantités sortent du stock. Une facture validée ne se modifie plus (un avoir la corrigera, à venir).</p>}
      </form>
      {d && ecrire && (
        <div className="soc-actions" style={{ marginTop: "1rem", flexWrap: "wrap" }}>
          {d.type === "devis" && ["brouillon", "envoye", "accepte"].includes(d.status) && gen("devis_commande", "Transformer en commande")}
          {d.type === "devis" && d.status === "brouillon" && lot("envoyer", "Marquer comme envoyé")}
          {d.type === "devis" && ["brouillon", "envoye"].includes(d.status) && lot("accepter", "Accepté par le client")}
          {d.type === "devis" && ["brouillon", "envoye", "accepte"].includes(d.status) && lot("refuser", "Refusé", "btn btn-danger")}
          {d.type === "commande" && ["en_cours", "partielle"].includes(d.status) && <Link className="btn btn-primary" href={`/app/negoce/fiche?type=livraison&depuis=${d.id}`}>Livrer…</Link>}
          {d.type === "commande" && ["en_cours", "partielle"].includes(d.status) && gen("commande_livraison", "Livrer tout le reste", "btn")}
          {d.type === "commande" && d.status === "en_cours" && d.lines.every((l) => !l.done) && gen("commande_facture", "Facturer directement", "btn")}
          {d.type === "commande" && d.status === "partielle" && lot("solder", "Solder (reliquat abandonné)")}
          {d.type === "commande" && d.status === "en_cours" && d.lines.every((l) => !l.done) && lot("annuler", "Annuler la commande", "btn btn-danger")}
          {d.type === "livraison" && d.status === "livree" && gen("livraisons_facture", "Facturer cette livraison")}
          {d.type === "facture" && d.status === "a_regler" && (
            <form action={traiter} className="row" style={{ gap: ".5rem" }}>
              <input type="hidden" name="id" value={d.id} /><input type="hidden" name="action" value="regler" /><input type="hidden" name="back" value={`/app/negoce/fiche?id=${d.id}`} />
              <select name="mode" aria-label="Mode de règlement" defaultValue="virement">{Object.entries(MODES_REGLEMENT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              <button className="btn btn-primary">Marquer réglée</button>
            </form>
          )}
          {d.type === "facture" && d.paidAt && <span className="muted">Réglée le {d.paidAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })} ({MODES_REGLEMENT[d.paymentMethod ?? ""] ?? d.paymentMethod})</span>}
          <span className="muted" style={{ alignSelf: "center" }}>Créé(e) le {d.createdAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })} par {d.createdBy} · {euros(d.totalTtcCents)} TTC · échéance {jj(d.dueDate)}</span>
        </div>
      )}
    </>
  );
}
