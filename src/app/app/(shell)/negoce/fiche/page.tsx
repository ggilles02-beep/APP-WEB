import { FUSEAU } from "@/lib/fuseau";
import { dateFr } from "@/lib/dates";
import { dimOptions } from "@/lib/dimfiltre";
import { TiersPlus } from "@/components/TiersPlus";
import { taxesNature } from "@/lib/taxes-pieces";
import Link from "next/link";
import { conditionsSaisie } from "@/lib/conditions";
import { EnteteInfos } from "@/components/EnteteInfos";
import { CrumbExtra } from "@/components/CrumbExtra";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { MODES_REGLEMENT, STOCK, TYPES, estType, modifiable, naturesActives, refDoc, statut, type TypeDoc } from "@/lib/negoce";
import { aujourdhui, clientsNegoce, produitsNegoce, plusJours } from "@/lib/negoce-serveur";
import { NegoceLines } from "@/components/NegoceLines";
import { creerAcompte, enregistrerDoc, generer, nouvelleVersionDevis, traiter } from "../actions";
import { relancerFacture } from "../relances/actions";
import { LIBELLE_RELANCE } from "@/lib/abonnements";

type SP = { id?: string; type?: string; depuis?: string; client?: string; ok?: string; err?: string; lecture?: string; retour?: string };
const jj = (d?: string | null) => dateFr(d, "—");
const ECHEANCE: Partial<Record<TypeDoc, string>> = { devis: "Valable jusqu'au", proforma: "Valable jusqu'au", facture: "Échéance", acompte: "Échéance", commande: "Livraison souhaitée", preparation: "À préparer pour le", livraison: "Date de livraison" };
const BOUTON: Partial<Record<TypeDoc, string>> = { livraison: "Valider la livraison (sortie de stock)", facture: "Valider la facture", retour: "Valider le retour (entrée en stock)", avoir: "Valider l'avoir", preparation: "Créer le bon de préparation" };

/** Fiche d'une pièce de vente négoce : saisie, modification ou consultation, avec les suites possibles. */
export default async function FicheNegoce({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant, ecrire, user } = await requireRight("gestion");
  const sp = await searchParams;
  const actives = naturesActives(tenant.settings.company);
  const on = (t: TypeDoc) => actives.includes(t);
  const d = sp.id ? await db.query.salesDocs.findFirst({ where: and(eq(schema.salesDocs.id, sp.id), eq(schema.salesDocs.tenantId, tenant.id)) }) : undefined;
  const depuis = !d && sp.depuis ? await db.query.salesDocs.findFirst({ where: and(eq(schema.salesDocs.id, sp.depuis), eq(schema.salesDocs.tenantId, tenant.id)) }) : undefined;
  const type: TypeDoc = d && estType(d.type) ? d.type : estType(sp.type) ? sp.type : "devis";
  const [products, clients, lies] = await Promise.all([
    produitsNegoce(tenant.id),
    clientsNegoce(tenant.id),
    d ? db.query.salesDocs.findMany({ where: eq(schema.salesDocs.tenantId, tenant.id) }) : Promise.resolve([]),
  ]);
  const lecture = !!d && sp.lecture === "1";
  const relances = d?.type === "facture" ? await db.query.relancesFactures.findMany({ where: and(eq(schema.relancesFactures.tenantId, tenant.id), eq(schema.relancesFactures.docId, d.id)), orderBy: schema.relancesFactures.createdAt }) : [];
  const retourUrl = sp.retour && sp.retour.startsWith("/app/negoce/") ? sp.retour : "/app/negoce/consultation";
  const edit = !lecture && ecrire && (!d || modifiable(d));
  const st = d ? statut(d.type, d.status) : null;
  const origines = d ? lies.filter((x) => d.sourceIds.includes(x.id)) : [];
  const suites = d ? lies.filter((x) => x.sourceIds.includes(d.id)) : [];
  const reste = depuis?.type === "commande";
  const initial = d
    ? d.lines.map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, priceCents: l.priceCents, remisePct: l.remisePct, info: d.type === "commande" ? String(l.done ?? 0) : undefined }))
    : depuis
      ? depuis.lines.filter((l) => l.productId).map((l) => ({ productId: l.productId, name: l.name, qty: reste ? Math.round((l.qty - (l.done ?? 0)) * 1000) / 1000 : l.qty, priceCents: l.priceCents, remisePct: l.remisePct, info: String(l.qty) })).filter((l) => l.qty > 0)
      : [];
  const clientId = d?.customerId ?? depuis?.customerId ?? sp.client ?? "";
  const back = d ? `/app/negoce/fiche?id=${d.id}` : "";
  const lot = (action: string, label: string, cls = "btn", mode = false) => (
    <form action={traiter} className="row" style={{ gap: ".4rem" }}>
      <input type="hidden" name="id" value={d!.id} /><input type="hidden" name="action" value={action} /><input type="hidden" name="back" value={back} />
      {mode && <select name="mode" aria-label="Mode de règlement" defaultValue="virement">{Object.entries(MODES_REGLEMENT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
      <button className={cls}>{label}</button>
    </form>
  );
  const gen = (op: string, label: string, cls = "btn btn-primary") => (
    <form action={generer}><input type="hidden" name="id" value={d!.id} /><input type="hidden" name="op" value={op} /><input type="hidden" name="back" value={back} /><button className={cls}>{label}</button></form>
  );
  const aff = (op: string, label: string, cls = "btn btn-primary") => <Link className={cls} href={`/app/negoce/generation/piece?op=${op}&ids=${d!.id}`}>{label}</Link>;
  const vers = (t: TypeDoc, label: string, cls = "btn") => on(t) && <Link className={cls} href={`/app/negoce/fiche?type=${t}&depuis=${d!.id}`}>{label}</Link>;
  const titre = d ? `${TYPES[type].label} ${refDoc(type, d.number)}` : depuis ? `${TYPES[type].label} depuis ${TYPES[depuis.type as TypeDoc]?.court.toLowerCase()} ${refDoc(depuis.type, depuis.number)}` : `Nouveau : ${TYPES[type].label.toLowerCase()}`;
  return (
    <>
      <div className="row">
        <h1>{titre}</h1>
        {d && <CrumbExtra texte={titre} />}
        {st && <span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>}
        <span className="spacer" />
      </div>
      {sp.ok && <p className="ok">✅ Enregistré</p>}
      {sp.err === "client" && <p className="error">Choisis le client.</p>}
      {sp.err === "lignes" && <p className="error">Ajoute au moins un article avec une quantité.</p>}
      {sp.err === "statut" && <p className="error">Cette pièce ne peut plus être modifiée ni transformée ainsi.</p>}
      {sp.err === "encours" && <p className="error">Encours maximum du client dépassé : la facture n&apos;est pas enregistrée (conditions générales du client).</p>}
      {sp.err === "nature" && <p className="error">Cette nature de pièce n&apos;est pas activée (Vente négoce › Natures de pièces).</p>}
      {sp.err === "acompte" && <p className="error">Montant d&apos;acompte invalide (supérieur à zéro et au plus le total de la commande).</p>}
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
        <div className="entete">
          <div className="field">
            <label htmlFor="n-client">Client</label>
            <select id="n-client" name="customerId" defaultValue={clientId} required disabled={!edit || !!depuis}>
              <option value="">— Choisir —</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ""}{c.name}</option>)}
              {d && d.customerId && !clients.some((c) => c.id === d.customerId) && <option value={d.customerId}>{d.customerName}</option>}
            </select>
            {depuis && <input type="hidden" name="customerId" value={clientId} />}
            {edit && !depuis && <TiersPlus kind="client" cible="n-client" />}
          </div>
          <div className="field"><label htmlFor="n-date">Date</label><input id="n-date" type="date" name="date" defaultValue={d?.date ?? aujourdhui()} disabled={!edit} /></div>
          {ECHEANCE[type] && (
            <div className="field"><label htmlFor="n-ech">{ECHEANCE[type]}</label><input id="n-ech" type="date" name="dueDate" defaultValue={d ? d.dueDate ?? "" : ["devis", "proforma", "facture", "acompte"].includes(type) ? plusJours(aujourdhui(), 30) : ""} disabled={!edit} /></div>
          )}
          <div className="field"><label htmlFor="n-ref">Référence du client</label><input id="n-ref" name="customerRef" defaultValue={d?.customerRef ?? depuis?.customerRef ?? ""} disabled={!edit} /></div>
          <EnteteInfos tenant={tenant} numero={d ? refDoc(type, d.number) : null} infos={d?.infos ?? depuis?.infos} utilisateur={user.name} disabled={!edit} />
          <div className="field large"><label htmlFor="n-note">Remarque</label><input id="n-note" name="note" defaultValue={d?.note ?? (depuis && (type === "avoir" || type === "avoir_stock" || type === "retour") ? `Sur ${TYPES[depuis.type as TypeDoc]?.court.toLowerCase()} ${refDoc(depuis.type, depuis.number)}` : "")} disabled={!edit} /></div>
        </div>
        <NegoceLines dimOpts={dimOptions(tenant.settings, tenant.metier)} products={products} initial={initial} readOnly={!edit} conditions={edit ? conditionsSaisie(tenant.settings, "vente") : undefined} infoLabel={d?.type === "commande" ? "Livré" : reste ? "Commandé" : depuis ? "Sur la pièce" : undefined}
          pied={{ zones: taxesNature(tenant.settings.company, type), remise: true, port: true, acompte: true, tva: true, valider: true, initial: d?.pied, tauxTva: tenant.settings.vatRates, enregistrer: d ? "Enregistrer" : BOUTON[type] ?? "Enregistrer", imprimer: d ? `/app/negoce/imprimer?id=${d.id}` : undefined, fermer: lecture ? retourUrl : "/app/negoce/consultation" }} />
        {!d && (type === "facture" || type === "avoir" || type === "avoir_stock") && <p className="muted">Une fois validée, la pièce ne se modifie plus : on la corrige par un avoir.</p>}
      </form>
      {d && ecrire && !lecture && (
        <div className="soc-actions" style={{ marginTop: "1rem", flexWrap: "wrap" }}>
          {d.type === "devis" && ["brouillon", "envoye", "accepte"].includes(d.status) && <>{aff("devis_commande", "Transformer en commande…")}{gen("devis_commande", "Tout transformer", "btn")}</>}
          {d.type === "proforma" && ["brouillon", "envoye"].includes(d.status) && <>{aff("proforma_commande", "Transformer en commande…")}{aff("proforma_facture", "Transformer en facture…", "btn")}</>}
          {(d.type === "devis" || d.type === "proforma") && (d.status === "brouillon" || d.status === "a_renvoyer") && lot("envoyer", d.status === "a_renvoyer" ? "Marquer comme renvoyé" : "Marquer comme envoyé")}
          {d.type === "devis" && !d.infos?.remplacePar && d.status !== "remplace" && !modifiable(d) && d.status !== "refuse" && (<form action={nouvelleVersionDevis}><input type="hidden" name="id" value={d.id} /><button className="btn">Nouvelle version</button></form>)}
          {d.type === "devis" && ["brouillon", "envoye"].includes(d.status) && lot("accepter", "Accepté par le client")}
          {(d.type === "devis" || d.type === "proforma") && ["brouillon", "envoye", "accepte"].includes(d.status) && lot("refuser", "Refusé", "btn btn-danger")}
          {d.type === "commande" && ["en_cours", "partielle"].includes(d.status) && (
            <>
              {aff("commande_livraison", "Livrer…")}
              {gen("commande_livraison", "Livrer tout le reste", "btn")}
              {on("preparation") && aff("commande_preparation", "Préparer…", "btn")}
              {on("preparation") && gen("commande_preparation", "Préparer tout le reste", "btn")}
            </>
          )}
          {d.type === "commande" && ["en_cours", "partielle"].includes(d.status) && aff("commande_facture", "Facturer directement…", "btn")}
          {d.type === "commande" && d.status === "partielle" && lot("solder", "Solder (reliquat abandonné)")}
          {d.type === "commande" && d.status === "en_cours" && d.lines.every((l) => !l.done) && lot("annuler", "Annuler la commande", "btn btn-danger")}
          {d.type === "preparation" && d.status === "a_preparer" && lot("preparee", "Marquer préparé")}
          {d.type === "preparation" && d.status !== "livree" && <>{aff("preparations_livraison", "Livrer…")}{gen("preparations_livraison", "Livrer tel quel", "btn")}</>}
          {d.type === "livraison" && d.status === "livree" && <>{aff("livraisons_facture", "Facturer…")}{gen("livraisons_facture", "Facturer cette livraison", "btn")}</>}
          {(d.type === "livraison" || d.type === "facture") && vers("retour", "Retour de marchandise…")}
          {d.type === "facture" && vers("avoir_stock", "Avoir sur stock…")}
          {d.type === "facture" && vers("avoir", "Avoir financier…")}
          {d.type === "retour" && d.status === "recu" && <>{aff("retours_avoir", "Créer l'avoir…")}{gen("retours_avoir", "Tout créditer", "btn")}</>}
          {(d.type === "facture" || d.type === "acompte") && d.status === "a_regler" && lot("regler", "Marquer réglée", "btn btn-primary", true)}
          {(d.type === "avoir" || d.type === "avoir_stock") && d.status === "a_rembourser" && lot("rembourser", "Remboursé ou imputé", "btn btn-primary", true)}
          {d.type === "facture" && d.status === "a_regler" && (
            <form action={relancerFacture} className="row" style={{ gap: ".25rem", alignItems: "center" }}>
              <input type="hidden" name="id" value={d.id} /><input type="hidden" name="retour" value={back} />
              <span>Relancer :</span>
              {[1, 2, 3].map((n) => <button key={n} name="niveau" value={n} className="btn" title={LIBELLE_RELANCE[n]}>{n === 1 ? "1re" : `${n}e`} relance</button>)}
            </form>
          )}
          {d.paidAt && <span className="muted">Soldé le {d.paidAt.toLocaleDateString("fr-FR", { timeZone: FUSEAU })} ({MODES_REGLEMENT[d.paymentMethod ?? ""] ?? d.paymentMethod})</span>}
          <span className="muted" style={{ alignSelf: "center" }}>Créé(e) le {d.createdAt.toLocaleDateString("fr-FR", { timeZone: FUSEAU })} par {d.createdBy} · {euros(d.totalTtcCents)} TTC{d.dueDate ? ` · ${ECHEANCE[type]?.toLowerCase() ?? "échéance"} ${jj(d.dueDate)}` : ""}</span>
        </div>
      )}
      {relances.length > 0 && <p className="muted" style={{ marginTop: ".5rem" }}>Relances : {relances.map((r) => `${LIBELLE_RELANCE[r.niveau].split(" (")[0]} le ${r.date.split("-").reverse().join("/")} (${r.userName})`).join(" · ")}</p>}
      {d && ecrire && !lecture && d.type === "commande" && ["en_cours", "partielle"].includes(d.status) && on("acompte") && (
        <form action={creerAcompte} className="card row" style={{ marginTop: "1rem", alignItems: "flex-end" }}>
          <input type="hidden" name="id" value={d.id} />
          <b style={{ alignSelf: "center" }}>Facture d&apos;acompte</b>
          <div className="field" style={{ margin: 0 }}><label htmlFor="ac-pct">Pourcentage</label><input id="ac-pct" name="pct" inputMode="decimal" defaultValue="30" className="qty-in" /></div>
          <div className="field" style={{ margin: 0 }}><label htmlFor="ac-mt">ou montant TTC (€)</label><input id="ac-mt" name="montant" inputMode="decimal" className="qty-in" /></div>
          <button className="btn">Créer la facture d&apos;acompte</button>
          <span className="muted">Déduite automatiquement de la facture finale.</span>
        </form>
      )}
    </>
  );
}
