"use server";
import { FUSEAU } from "@/lib/fuseau";

import { FUSEAU } from "@/lib/fuseau";
import { apercuNegoce } from "@/lib/apercu";
import { lireInfos } from "@/lib/infos";

import { lirePied } from "@/lib/pied";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { parseEuros } from "@/lib/money";
import { lireGenerales } from "@/lib/conditions";
import { MODES_REGLEMENT, TYPES, estType, lettreRevision, ligneHt, modifiable, naturesActives, refDoc, totaux, type TypeDoc } from "@/lib/negoce";
import { creerDoc, lireLignes, type Doc } from "@/lib/negoce-serveur";
import type { NegoceLine } from "@/db/schema";
import { lireAffectation } from "@/lib/affectation";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const date = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
const arrondi = (x: number) => Math.round(x * 1000) / 1000;
const maintenant = () => ({ updatedAt: new Date() });

async function ecriture(back: string) {
  const ctx = await requireUser();
  if (!ctx.ecrire) redirect(`${back}${back.includes("?") ? "&" : "?"}lecture=1`);
  return ctx;
}
const journal = (tenantId: string, user: { id: string; name: string }, message: string) => logEvent({ tenantId, userId: user.id, userName: user.name, type: "parametres", message });
const fini = (to: string) => { revalidatePath("/app/negoce", "layout"); revalidatePath("/app/stock", "layout"); redirect(to); };
const maj = (id: string, set: Partial<typeof schema.salesDocs.$inferInsert>) => db.update(schema.salesDocs).set({ ...set, ...maintenant() }).where(eq(schema.salesDocs.id, id));

async function docs(tenantId: string, ids: string[]) {
  if (!ids.length) return [];
  return db.query.salesDocs.findMany({ where: and(eq(schema.salesDocs.tenantId, tenantId), inArray(schema.salesDocs.id, ids)) });
}

/** Avance une commande des quantités préparées ou livrées (livraison partielle possible). */
async function avancerCommande(cde: Doc, lines: NegoceLine[], preparation = false) {
  const reste = new Map<string, number>();
  for (const l of lines) reste.set(l.productId, (reste.get(l.productId) ?? 0) + l.qty);
  const nv = cde.lines.map((l) => {
    const q = Math.max(0, Math.min(l.qty - (l.done ?? 0), reste.get(l.productId) ?? 0));
    reste.set(l.productId, (reste.get(l.productId) ?? 0) - q);
    return { ...l, done: arrondi((l.done ?? 0) + q) };
  });
  const complet = nv.every((l) => (l.done ?? 0) >= l.qty);
  await maj(cde.id, { lines: nv, status: preparation ? (complet ? "en_preparation" : cde.status) : complet ? "livree" : "partielle" });
}

/** Une commande « En préparation » passe « Livrée » quand tous ses bons de préparation sont livrés (V2 de l'audit : un bon de préparation ne livre rien). */
async function livrerCommandesDePrep(tenantId: string, preps: Doc[]) {
  const ids = [...new Set(preps.flatMap((p) => p.sourceIds))];
  if (!ids.length) return;
  const tout = await db.query.salesDocs.findMany({ where: eq(schema.salesDocs.tenantId, tenantId) });
  for (const c of tout.filter((x) => ids.includes(x.id) && x.type === "commande" && x.status === "en_preparation")) {
    const siens = tout.filter((x) => x.type === "preparation" && x.sourceIds.includes(c.id));
    if (siens.every((x) => x.status === "livree" || preps.some((p) => p.id === x.id && p.status === "livree"))) await maj(c.id, { status: "livree" });
  }
}

/** Commandes d'origine de pièces (directement, ou via un bon de préparation). */
async function commandesDe(tenantId: string, pieces: Doc[]) {
  const src = await docs(tenantId, [...new Set(pieces.flatMap((p) => p.sourceIds))]);
  const preps = src.filter((x) => x.type === "preparation");
  const viaPrep = await docs(tenantId, [...new Set(preps.flatMap((p) => p.sourceIds))]);
  return [...src, ...viaPrep].filter((x) => x.type === "commande");
}

/** Lignes de déduction des acomptes versés sur ces commandes ; les acomptes passent « déduits ». */
async function deductionsAcomptes(tenantId: string, commandes: Doc[]) {
  if (!commandes.length) return [] as NegoceLine[];
  const ids = new Set(commandes.map((c) => c.id));
  const acs = (await db.query.salesDocs.findMany({ where: and(eq(schema.salesDocs.tenantId, tenantId), eq(schema.salesDocs.type, "acompte")) }))
    .filter((a) => a.status !== "deduit" && a.sourceIds.some((s) => ids.has(s)));
  const out: NegoceLine[] = [];
  for (const a of acs) {
    for (const l of a.lines) out.push({ ...l, productId: "", sku: null, name: `Déduction acompte ${refDoc("acompte", a.number)}`, qty: 1, priceCents: -Math.abs(Math.round(l.qty * l.priceCents)), remisePct: 0 });
    await maj(a.id, { status: "deduit" });
  }
  return out;
}

/** Saisie ou modification d'une pièce, éventuellement à partir d'une autre (« depuis »). */
export async function enregistrerDoc(f: FormData) {
  const id = str(f, "id");
  const type = str(f, "type");
  if (!estType(type)) redirect("/app/negoce/saisie");
  const depuisId = str(f, "depuis");
  const back = `/app/negoce/fiche?${id ? `id=${id}` : `type=${type}${depuisId ? `&depuis=${depuisId}` : ""}`}`;
  const { user, tenant } = await ecriture(back);
  if (!id && !naturesActives(tenant.settings.company).includes(type)) redirect("/app/negoce/saisie?err=nature");
  const customerId = str(f, "customerId");
  const client = customerId ? await db.query.customers.findFirst({ where: and(eq(schema.customers.id, customerId), eq(schema.customers.tenantId, tenant.id), eq(schema.customers.type, "client")) }) : undefined;
  if (!client) redirect(`${back}&err=client`);
  const lines = await lireLignes(f, tenant.id);
  if (!lines.length) redirect(`${back}&err=lignes`);
  const pied = lirePied(f);
  const fermer = str(f, "apres") === "fermer";
  const champs = { customerId: client.id, customerName: client.name, customerRef: str(f, "customerRef").slice(0, 60) || null, date: date(str(f, "date")), dueDate: date(str(f, "dueDate")) || null, note: str(f, "note").slice(0, 1000) || null, infos: lireInfos(f) };
  if (id) {
    const [d] = await docs(tenant.id, [id]);
    if (!d) redirect("/app/negoce/consultation");
    if (!modifiable(d)) redirect(`/app/negoce/fiche?id=${id}&err=statut`);
    const t = totaux(lines, pied);
    // Infos de la pièce conservées (origine, caisse, révision…) : le formulaire ne les porte pas.
    let infos = { ...d.infos, ...champs.infos };
    let statut = d.status;
    if (d.type === "devis") {
      // Révisions (GYL 16 déc.) : un devis déjà envoyé au client change de révision (A, B…) et repasse « à renvoyer » ; la modification est journalisée avant/après.
      const rev = d.infos?.revision ?? 0;
      const communique = d.status === "envoye" || d.status === "a_renvoyer";
      if (communique) { infos = { ...infos, revision: rev + 1 }; statut = "a_renvoyer"; }
      const eur = (c: number) => `${(c / 100).toFixed(2).replace(".", ",")} €`;
      const avant = new Map(d.lines.map((l) => [l.productId, l])), apres = new Map(lines.map((l) => [l.productId, l]));
      const diff: string[] = [];
      for (const [pid, n] of apres) { const a = avant.get(pid); if (!a) diff.push(`+ ${n.name} ×${n.qty}`); else if (a.qty !== n.qty || a.priceCents !== n.priceCents || (a.remisePct || 0) !== (n.remisePct || 0)) diff.push(`${n.name} : ${a.qty}×${eur(a.priceCents)}${a.remisePct ? ` -${a.remisePct}%` : ""} → ${n.qty}×${eur(n.priceCents)}${n.remisePct ? ` -${n.remisePct}%` : ""} HT`); }
      for (const [pid, a] of avant) if (!apres.has(pid)) diff.push(`− ${a.name}`);
      const echeance = (champs.dueDate ?? "") !== (d.dueDate ?? "") ? ` ; validité ${d.dueDate ?? "—"} → ${champs.dueDate ?? "—"}${d.dueDate && d.dueDate < new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU }) ? " (devis expiré réactivé)" : ""}` : "";
      await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "devis", message: `Devis ${refDoc("devis", d.number)} modifié par ${user.name}${communique ? ` (révision ${lettreRevision(rev + 1)}, à renvoyer au client)` : ""} : total ${eur(d.totalTtcCents)} → ${eur(t.ttc)} TTC${diff.length ? ` ; ${diff.join(" ; ")}` : ""}${echeance}` });
    }
    await maj(id, { ...champs, infos, status: statut, date: champs.date || d.date, lines: lines.map((l) => ({ ...l, done: 0 })), pied, totalHtCents: t.ht, totalTvaCents: t.tva, totalTtcCents: t.ttc });
    fini(fermer ? "/app/negoce/consultation" : `/app/negoce/fiche?id=${id}&ok=1`);
  }
  const [src] = depuisId ? await docs(tenant.id, [depuisId]) : [];
  const permis: Record<string, string[]> = { livraison: ["commande", "preparation"], preparation: ["commande"], retour: ["livraison", "facture"], avoir: ["facture", "retour"], avoir_stock: ["facture"] };
  if (src && !(permis[type] ?? []).includes(src.type)) redirect(`/app/negoce/fiche?id=${src.id}&err=statut`);
  if (src?.type === "commande" && !["en_cours", "partielle"].includes(src.status)) redirect(`/app/negoce/fiche?id=${src.id}&err=statut`);
  if (src?.type === "preparation" && src.status === "livree") redirect(`/app/negoce/fiche?id=${src.id}&err=statut`);
  // V5 de l'audit : l'encours maximum du client est contrôlé à l'enregistrement d'une facture (le navigateur ne fait que l'afficher).
  if (type === "facture") {
    const max = lireGenerales(tenant.settings)[client.id]?.encoursCents ?? 0;
    if (max > 0) {
      const dus = await db.select({ t: sql<number>`coalesce(sum(${schema.salesDocs.totalTtcCents}), 0)::int` }).from(schema.salesDocs).where(and(eq(schema.salesDocs.tenantId, tenant.id), eq(schema.salesDocs.customerId, client.id), eq(schema.salesDocs.type, "facture"), eq(schema.salesDocs.status, "a_regler")));
      const nouveau = totaux(lines, pied).ttc;
      if ((dus[0]?.t ?? 0) + nouveau > max) redirect(`${back}&err=encours`);
    }
  }
  // Livraison, facture directe : sortie de stock ; retour : entrée en stock.
  const d = await creerDoc({ tenantId: tenant.id, user, type, ...champs, date: champs.date || undefined, lines, sourceIds: src ? [src.id] : [], stock: true, pied });
  if (src?.type === "commande") await avancerCommande(src, lines, type === "preparation");
  if (src?.type === "preparation") { await maj(src.id, { status: "livree" }); await livrerCommandesDePrep(tenant.id, [{ ...src, status: "livree" }]); }
  if (src?.type === "retour" && type === "avoir") await maj(src.id, { status: "credite" });
  await journal(tenant.id, user, `${TYPES[type].label} ${refDoc(type, d.number)} créé(e) pour ${client.name}${src ? ` depuis ${refDoc(src.type, src.number)}` : ""}`);
  fini(apercuNegoce(d.id, fermer ? "/app/negoce/consultation" : `/app/negoce/fiche?id=${d.id}&ok=1`));
}

/** Facture d'acompte sur une commande : pourcentage ou montant TTC. */
export async function creerAcompte(f: FormData) {
  const id = str(f, "id");
  const back = `/app/negoce/fiche?id=${id}`;
  const { user, tenant } = await ecriture(back);
  if (!naturesActives(tenant.settings.company).includes("acompte")) redirect(`${back}&err=nature`);
  const [c] = await docs(tenant.id, [id]);
  if (!c || c.type !== "commande" || !["en_cours", "partielle"].includes(c.status)) redirect(`${back}&err=statut`);
  const pct = Number(str(f, "pct").replace(",", ".")) || 0;
  const ttc = str(f, "montant") ? parseEuros(str(f, "montant")) : Math.round((c.totalTtcCents * pct) / 100);
  if (ttc <= 0 || ttc > c.totalTtcCents) redirect(`${back}&err=acompte`);
  // V3 de l'audit : l'acompte est réparti au prorata des taux de TVA de la commande (et non au taux de la première ligne).
  const ttcParTaux = new Map<number, number>();
  for (const l of c.lines) ttcParTaux.set(l.vatRate, (ttcParTaux.get(l.vatRate) ?? 0) + Math.round(ligneHt(l) * (1 + l.vatRate / 10000)));
  const totalTtcLignes = [...ttcParTaux.values()].reduce((x, y) => x + y, 0) || 1;
  const taux = [...ttcParTaux.keys()].length ? [...ttcParTaux.keys()] : [2000];
  let reste = ttc;
  const lines: NegoceLine[] = taux.map((rate, i) => {
    const part = i === taux.length - 1 ? reste : Math.round((ttc * (ttcParTaux.get(rate) ?? 0)) / totalTtcLignes);
    reste -= part;
    return { productId: "", name: `Acompte sur commande ${refDoc("commande", c.number)}${taux.length > 1 ? ` (TVA ${(rate / 100).toLocaleString("fr-FR")} %)` : ""}`, sku: null, qty: 1, priceCents: Math.round(part / (1 + rate / 10000)), vatRate: rate, remisePct: 0 };
  }).filter((l) => l.priceCents !== 0);
  const d = await creerDoc({ tenantId: tenant.id, user, type: "acompte", customerId: c.customerId, customerName: c.customerName, customerRef: c.customerRef, lines, sourceIds: [c.id], stock: false });
  await journal(tenant.id, user, `Facture d'acompte ${refDoc("acompte", d.number)} sur ${refDoc("commande", c.number)}`);
  fini(`/app/negoce/fiche?id=${d.id}&ok=1`);
}

/** Quantités prises sur une pièce d'origine : tout le reste (aff = null) ou les quantités affectées par ligne (clé « id:rang »). */
type Affect = Map<string, { qte: number }> | null;
function prises(d: Doc, aff: Affect) {
  const lines: NegoceLine[] = [];
  const nv = d.lines.map((l, i) => {
    const reste = arrondi(l.qty - (l.done ?? 0));
    const q = arrondi(Math.max(0, Math.min(reste, aff ? aff.get(`${d.id}:${i}`)?.qte ?? 0 : reste)));
    if (q > 0) lines.push({ ...l, qty: q });
    return { ...l, done: arrondi((l.done ?? 0) + q) };
  });
  return { lines, nv, complet: nv.every((l) => (l.done ?? 0) >= l.qty) };
}

const CIBLE: Record<string, TypeDoc> = { devis_commande: "commande", devis_facture: "facture", proforma_commande: "commande", proforma_facture: "facture", commande_preparation: "preparation", preparations_livraison: "livraison", commande_livraison: "livraison", livraisons_facture: "facture", commande_facture: "facture", retours_avoir: "avoir" };

/** Pièces d'origine acceptées par chaque génération. */
const sourcesOk = async (op: string, d: { type: string; status: string }) =>
  (((op === "devis_commande" || op === "devis_facture") && d.type === "devis") || ((op === "proforma_commande" || op === "proforma_facture") && d.type === "proforma")) ? ["brouillon", "envoye", "accepte"].includes(d.status)
  : op === "commande_preparation" || op === "commande_livraison" || op === "commande_facture" ? d.type === "commande" && ["en_cours", "partielle"].includes(d.status)
  : op === "preparations_livraison" ? d.type === "preparation" && d.status !== "livree"
  : op === "livraisons_facture" ? d.type === "livraison" && d.status === "livree"
  : op === "retours_avoir" ? d.type === "retour" && d.status === "recu" : false;

/** Cœur de la génération : sur un lot (tout le reste) ou sur des quantités affectées. */
async function genererPieces(tenant: { id: string }, user: { id: string; name: string }, op: string, liste: Doc[], aff: Affect) {
  const crees: Doc[] = [];
  const base = (d: Doc) => ({ tenantId: tenant.id, user, customerId: d.customerId, customerName: d.customerName, customerRef: d.customerRef, infos: d.infos, pied: d.pied.remisePct ? { remisePct: d.pied.remisePct } : undefined });
  const ok: Doc[] = [];
  for (const d of liste) if (await sourcesOk(op, d)) ok.push(d);
  if (op === "devis_commande" || op === "devis_facture" || op === "proforma_commande" || op === "proforma_facture") {
    for (const d of ok) {
      const p = prises(d, aff);
      if (!p.lines.length) continue;
      crees.push(await creerDoc({ ...base(d), type: CIBLE[op], lines: p.lines, sourceIds: [d.id], note: d.note, stock: op === "proforma_facture" || op === "devis_facture" }));
      await maj(d.id, { lines: p.nv, status: p.complet ? (op === "devis_facture" ? "facture" : "transforme") : d.status });
    }
  } else if (op === "commande_preparation" || op === "commande_livraison") {
    for (const d of ok) {
      const p = prises(d, aff);
      if (!p.lines.length) continue;
      crees.push(await creerDoc({ ...base(d), type: CIBLE[op], lines: p.lines, sourceIds: [d.id], stock: true }));
      // Un bon de préparation ne livre rien : la commande reste à livrer (ou « En préparation » une fois tout préparé).
      const statut = op === "commande_preparation" ? (p.complet ? "en_preparation" : d.status) : p.complet ? "livree" : "partielle";
      await maj(d.id, { lines: p.nv, status: statut });
    }
  } else if (op === "preparations_livraison") {
    for (const d of ok) {
      const p = prises(d, aff);
      if (!p.lines.length) continue;
      crees.push(await creerDoc({ ...base(d), type: "livraison", lines: p.lines, sourceIds: [d.id], stock: true }));
      await maj(d.id, { lines: p.nv, status: p.complet ? "livree" : d.status });
      if (p.complet) await livrerCommandesDePrep(tenant.id, [{ ...d, status: "livree" }]);
    }
  } else if (op === "livraisons_facture" || op === "retours_avoir") {
    // Une pièce par client, regroupant ses pièces d'origine ; acomptes déduits sur la facture.
    const parClient = new Map<string, Doc[]>();
    for (const d of ok) { const k = d.customerId ?? d.customerName; parClient.set(k, [...(parClient.get(k) ?? []), d]); }
    const facture = op === "livraisons_facture";
    for (const groupe of parClient.values()) {
      const ps = groupe.map((d) => ({ d, p: prises(d, aff) })).filter((x) => x.p.lines.length);
      if (!ps.length) continue;
      const cdes = facture ? await commandesDe(tenant.id, ps.map((x) => x.d)) : [];
      const lines = [...ps.flatMap((x) => x.p.lines), ...(facture ? await deductionsAcomptes(tenant.id, cdes) : [])];
      const t: TypeDoc = facture ? "facture" : "avoir";
      const src: TypeDoc = facture ? "livraison" : "retour";
      crees.push(await creerDoc({ ...base(ps[0].d), type: t, lines, sourceIds: ps.map((x) => x.d.id), note: `${facture ? "Livraisons" : "Retours"} ${ps.map((x) => refDoc(src, x.d.number)).join(", ")}`, stock: false }));
      for (const { d, p } of ps) await maj(d.id, { lines: p.nv, status: p.complet ? (facture ? "facturee" : "credite") : d.status });
      if (facture) {
        const tout = await db.query.salesDocs.findMany({ where: eq(schema.salesDocs.tenantId, tenant.id) });
        for (const c of cdes) {
          const frais = tout.find((x) => x.id === c.id);
          if (frais?.status !== "livree") continue;
          const preps = tout.filter((p) => p.type === "preparation" && p.sourceIds.includes(c.id)).map((p) => p.id);
          const lies = tout.filter((b) => b.type === "livraison" && (b.sourceIds.includes(c.id) || b.sourceIds.some((s) => preps.includes(s))));
          if (lies.every((b) => b.status === "facturee")) await maj(c.id, { status: "facturee" });
        }
      }
    }
  } else if (op === "commande_facture") {
    // Facture directe d'une commande (sans bon de livraison) : le stock sort à la facturation.
    for (const d of ok) {
      const p = prises(d, aff);
      if (!p.lines.length) continue;
      const lines = [...p.lines, ...(await deductionsAcomptes(tenant.id, [d]))];
      crees.push(await creerDoc({ ...base(d), type: "facture", lines, sourceIds: [d.id], note: `Commande ${refDoc("commande", d.number)}`, stock: true }));
      const dejaLivree = d.lines.some((l) => l.done);
      await maj(d.id, { lines: p.nv, status: p.complet ? (dejaLivree ? "livree" : "facturee") : "partielle" });
    }
  }
  if (crees.length) await journal(tenant.id, user, `Génération (${op}) : ${crees.map((d) => refDoc(d.type, d.number)).join(", ")}`);
  return crees;
}

function finGeneration(crees: Doc[]) {
  const refs = crees.map((d) => refDoc(d.type, d.number)).join(", ");
  if (crees.length === 1) fini(`/app/negoce/fiche?id=${crees[0].id}&ok=1`);
  fini(`/app/negoce/consultation?ok=${encodeURIComponent(crees.length ? `${crees.length} pièce(s) créée(s) : ${refs}` : "Aucune pièce à générer")}`);
}

/** Génération en lot : chaque pièce cochée passe à l'étape suivante pour tout son reste. */
export async function generer(f: FormData) {
  const op = str(f, "op");
  const back = str(f, "back") || "/app/negoce/generation";
  const { user, tenant } = await ecriture(back);
  const liste = await docs(tenant.id, f.getAll("id").map(String).filter(Boolean));
  if (!liste.length) redirect(`${back}${back.includes("?") ? "&" : "?"}err=vide`);
  if (!CIBLE[op] || !naturesActives(tenant.settings.company).includes(CIBLE[op])) redirect(`${back}${back.includes("?") ? "&" : "?"}err=nature`);
  finGeneration(await genererPieces(tenant, user, op, liste, null));
}

/** Génération pièce par pièce : seules les quantités affectées (toutes ou ligne par ligne) passent dans la nouvelle pièce, à la validation. */
export async function genererPiece(f: FormData) {
  const op = str(f, "op");
  const ids = str(f, "ids").split(",").filter(Boolean);
  const back = `/app/negoce/generation/piece?op=${op}&ids=${ids.join(",")}`;
  const { user, tenant } = await ecriture(back);
  if (!CIBLE[op] || !naturesActives(tenant.settings.company).includes(CIBLE[op])) redirect(`${back}&err=nature`);
  const aff = lireAffectation(f, "aff");
  if (!aff.size) redirect(`${back}&err=vide`);
  const liste = await docs(tenant.id, ids);
  finGeneration(await genererPieces(tenant, user, op, liste, aff));
}

/** Changements de statut, sur une pièce ou un lot. */
export async function traiter(f: FormData) {
  const action = str(f, "action");
  const back = str(f, "back") || "/app/negoce/traitements";
  const { user, tenant } = await ecriture(back);
  const ids = f.getAll("id").map(String).filter(Boolean);
  const liste = await docs(tenant.id, ids);
  if (!liste.length) redirect(`${back}${back.includes("?") ? "&" : "?"}err=vide`);
  const regles: Record<string, { types: TypeDoc[]; de: string[]; vers: string }> = {
    envoyer: { types: ["devis", "proforma"], de: ["brouillon", "a_renvoyer"], vers: "envoye" },
    accepter: { types: ["devis"], de: ["brouillon", "envoye"], vers: "accepte" },
    refuser: { types: ["devis", "proforma"], de: ["brouillon", "envoye", "a_renvoyer", "accepte"], vers: "refuse" },
    annuler: { types: ["commande"], de: ["en_cours"], vers: "annulee" },
    solder: { types: ["commande"], de: ["partielle"], vers: "soldee" },
    preparee: { types: ["preparation"], de: ["a_preparer"], vers: "preparee" },
    regler: { types: ["facture", "acompte"], de: ["a_regler"], vers: "reglee" },
    rembourser: { types: ["avoir", "avoir_stock"], de: ["a_rembourser"], vers: "rembourse" },
  };
  const r = regles[action];
  let n = 0;
  if (r) {
    const mode = str(f, "mode");
    for (const d of liste) {
      if (!(r.types as string[]).includes(d.type) || !r.de.includes(d.status)) continue;
      if (action === "annuler" && d.lines.some((l) => l.done)) continue;
      await maj(d.id, { status: r.vers, ...(action === "regler" || action === "rembourser" ? { paidAt: new Date(), paymentMethod: MODES_REGLEMENT[mode] ? mode : "virement" } : {}) });
      n++;
    }
  }
  if (n) await journal(tenant.id, user, `Vente négoce : ${n} pièce(s) — ${action}`);
  fini(`${back}${back.includes("?") ? "&" : "?"}ok=${encodeURIComponent(`${n} pièce(s) traitée(s)`)}`);
}

/** Natures de pièces utilisées par l'entreprise (réservé au gérant). */
export async function enregistrerNatures(f: FormData) {
  const { user, tenant, d } = await requireUser();
  if (!d.gerant) redirect("/app/parametres/natures?refus=1");
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  const choix = (Object.keys(TYPES) as TypeDoc[]).filter((t) => TYPES[t].obligatoire || f.get(`n_${t}`) === "on");
  s.company.negoceNatures = choix;
  s.company.negoceNaturesAvs = true; // la liste tient compte de l'avoir sur stock (ajouté le 9 déc.)
  s.company.annoncesLivraison = f.get("n_annonce") === "on";
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await journal(tenant.id, user, `Natures de pièces négoce : ${choix.map((t) => TYPES[t].court).join(", ")}`);
  revalidatePath("/app", "layout");
  redirect("/app/parametres/natures?ok=1");
}

/** Génère la facture d'un devis (depuis la liste des devis, au poste de caisse comme au back office) : même génération que le négoce (facture liée au devis, numérotation des factures, sortie de stock à la facture). Le devis passe à « Facturé » : il ne peut plus être transformé en ticket. */
export async function facturerDevis(f: FormData) {
  const { user, tenant, d } = await requireUser();
  const id = str(f, "id");
  const retour = "/app/ventes/devis";
  if (!d.gerant && !d.action("devisFacturer")) redirect(`${retour}?err=droit`);
  if (!naturesActives(tenant.settings.company).includes("facture")) redirect(`${retour}?err=nature`);
  const liste = await docs(tenant.id, [id]);
  if (!liste.length || liste[0].type !== "devis" || !(await sourcesOk("devis_facture", liste[0]))) redirect(`${retour}?err=etat`);
  const crees = await genererPieces(tenant, user, "devis_facture", liste, null);
  if (!crees.length) redirect(`${retour}?err=vide`);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "devis", message: `Facture ${refDoc("facture", crees[0].number)} générée depuis le devis ${refDoc("devis", liste[0].number)}` });
  revalidatePath("/app/ventes", "layout");
  fini(`/app/caisse/devis/${crees[0].id}?retour=liste`);
}

/** Nouvelle version d'un devis accepté, facturé, vendu ou envoyé (GYL 16 déc.) : copie à la révision suivante, avec son propre numéro ; l'ancien devis est « Remplacé » (sauf s'il est déjà vendu, facturé ou transformé : son statut est conservé). */
export async function nouvelleVersionDevis(f: FormData) {
  const { user, tenant, d } = await requireUser();
  const retour = "/app/ventes/devis";
  const id = str(f, "id");
  if (!d.gerant && !d.action("devisConsulter")) redirect(`${retour}?err=droit`);
  const [src] = await docs(tenant.id, [id]);
  if (!src || src.type !== "devis" || src.infos?.remplacePar || src.status === "remplace") redirect(`${retour}?err=etat`);
  const rev = (src.infos?.revision ?? 0) + 1;
  const nv = await creerDoc({ tenantId: tenant.id, user, type: "devis", customerId: src.customerId, customerName: src.customerName, customerRef: src.customerRef, date: undefined, dueDate: src.dueDate && src.dueDate >= new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU }) ? src.dueDate : undefined,
    lines: src.lines.map((l) => ({ ...l, done: 0 })), sourceIds: [src.id], note: src.note, stock: false, pied: src.pied, infos: { ...src.infos, revision: rev, versionDe: refDoc("devis", src.number), remplacePar: undefined } });
  const garde = ["vendu", "facture", "transforme", "refuse"].includes(src.status);
  await maj(src.id, { status: garde ? src.status : "remplace", infos: { ...src.infos, remplacePar: refDoc("devis", nv.number) } });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "devis", message: `Devis ${refDoc("devis", src.number)} remplacé par ${refDoc("devis", nv.number)} (révision ${lettreRevision(rev)}) — nouvelle version créée par ${user.name}` });
  revalidatePath("/app/ventes", "layout");
  fini(`/app/ventes/devis?ok=${encodeURIComponent(`Nouvelle version ${refDoc("devis", nv.number)} (révision ${lettreRevision(rev)}) créée`)}`);
}
