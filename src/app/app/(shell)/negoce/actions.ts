"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { parseEuros } from "@/lib/money";
import { MODES_REGLEMENT, TYPES, estType, modifiable, naturesActives, refDoc, totaux, type TypeDoc } from "@/lib/negoce";
import { creerDoc, lireLignes, type Doc } from "@/lib/negoce-serveur";
import type { NegoceLine } from "@/db/schema";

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
async function avancerCommande(cde: Doc, lines: NegoceLine[]) {
  const reste = new Map<string, number>();
  for (const l of lines) reste.set(l.productId, (reste.get(l.productId) ?? 0) + l.qty);
  const nv = cde.lines.map((l) => {
    const q = Math.max(0, Math.min(l.qty - (l.done ?? 0), reste.get(l.productId) ?? 0));
    reste.set(l.productId, (reste.get(l.productId) ?? 0) - q);
    return { ...l, done: arrondi((l.done ?? 0) + q) };
  });
  await maj(cde.id, { lines: nv, status: nv.every((l) => (l.done ?? 0) >= l.qty) ? "livree" : "partielle" });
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
  const client = customerId ? await db.query.customers.findFirst({ where: and(eq(schema.customers.id, customerId), eq(schema.customers.tenantId, tenant.id)) }) : undefined;
  if (!client) redirect(`${back}&err=client`);
  const lines = await lireLignes(f, tenant.id);
  if (!lines.length) redirect(`${back}&err=lignes`);
  const champs = { customerId: client.id, customerName: client.name, customerRef: str(f, "customerRef").slice(0, 60) || null, date: date(str(f, "date")), dueDate: date(str(f, "dueDate")) || null, note: str(f, "note").slice(0, 1000) || null };
  if (id) {
    const [d] = await docs(tenant.id, [id]);
    if (!d) redirect("/app/negoce/consultation");
    if (!modifiable(d)) redirect(`/app/negoce/fiche?id=${id}&err=statut`);
    const t = totaux(lines);
    await maj(id, { ...champs, date: champs.date || d.date, lines: lines.map((l) => ({ ...l, done: 0 })), totalHtCents: t.ht, totalTvaCents: t.tva, totalTtcCents: t.ttc });
    fini(`/app/negoce/fiche?id=${id}&ok=1`);
  }
  const [src] = depuisId ? await docs(tenant.id, [depuisId]) : [];
  const permis: Record<string, string[]> = { livraison: ["commande", "preparation"], preparation: ["commande"], retour: ["livraison", "facture"], avoir: ["facture", "retour"] };
  if (src && !(permis[type] ?? []).includes(src.type)) redirect(`/app/negoce/fiche?id=${src.id}&err=statut`);
  if (src?.type === "commande" && !["en_cours", "partielle"].includes(src.status)) redirect(`/app/negoce/fiche?id=${src.id}&err=statut`);
  if (src?.type === "preparation" && src.status === "livree") redirect(`/app/negoce/fiche?id=${src.id}&err=statut`);
  // Livraison, facture directe : sortie de stock ; retour : entrée en stock.
  const d = await creerDoc({ tenantId: tenant.id, user, type, ...champs, date: champs.date || undefined, lines, sourceIds: src ? [src.id] : [], stock: true });
  if (src?.type === "commande") await avancerCommande(src, lines);
  if (src?.type === "preparation") await maj(src.id, { status: "livree" });
  if (src?.type === "retour" && type === "avoir") await maj(src.id, { status: "credite" });
  await journal(tenant.id, user, `${TYPES[type].label} ${refDoc(type, d.number)} créé(e) pour ${client.name}${src ? ` depuis ${refDoc(src.type, src.number)}` : ""}`);
  fini(`/app/negoce/fiche?id=${d.id}&ok=1`);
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
  const rate = c.lines[0]?.vatRate ?? 2000;
  const ht = Math.round(ttc / (1 + rate / 10000));
  const lines: NegoceLine[] = [{ productId: "", name: `Acompte sur commande ${refDoc("commande", c.number)}`, sku: null, qty: 1, priceCents: ht, vatRate: rate, remisePct: 0 }];
  const d = await creerDoc({ tenantId: tenant.id, user, type: "acompte", customerId: c.customerId, customerName: c.customerName, customerRef: c.customerRef, lines, sourceIds: [c.id], stock: false });
  await journal(tenant.id, user, `Facture d'acompte ${refDoc("acompte", d.number)} sur ${refDoc("commande", c.number)}`);
  fini(`/app/negoce/fiche?id=${d.id}&ok=1`);
}

/** Génération : transforme des pièces en pièces suivantes. */
export async function generer(f: FormData) {
  const op = str(f, "op");
  const back = str(f, "back") || "/app/negoce/generation";
  const { user, tenant } = await ecriture(back);
  const ids = f.getAll("id").map(String).filter(Boolean);
  const liste = await docs(tenant.id, ids);
  if (!liste.length) redirect(`${back}${back.includes("?") ? "&" : "?"}err=vide`);
  const actives = naturesActives(tenant.settings.company);
  const crees: Doc[] = [];
  const base = (d: Doc) => ({ tenantId: tenant.id, user, customerId: d.customerId, customerName: d.customerName, customerRef: d.customerRef });
  const cible: Record<string, TypeDoc> = { devis_commande: "commande", proforma_commande: "commande", proforma_facture: "facture", commande_preparation: "preparation", preparations_livraison: "livraison", commande_livraison: "livraison", livraisons_facture: "facture", commande_facture: "facture", retours_avoir: "avoir" };
  if (!cible[op] || !actives.includes(cible[op])) redirect(`${back}${back.includes("?") ? "&" : "?"}err=nature`);

  if (op === "devis_commande" || op === "proforma_commande" || op === "proforma_facture") {
    const t = op === "devis_commande" ? "devis" : "proforma";
    for (const d of liste.filter((x) => x.type === t && ["brouillon", "envoye", "accepte"].includes(x.status))) {
      crees.push(await creerDoc({ ...base(d), type: cible[op], lines: d.lines, sourceIds: [d.id], note: d.note, stock: op === "proforma_facture" }));
      await maj(d.id, { status: "transforme" });
    }
  } else if (op === "commande_preparation" || op === "commande_livraison") {
    for (const d of liste.filter((x) => x.type === "commande" && (x.status === "en_cours" || x.status === "partielle"))) {
      const reste: NegoceLine[] = d.lines.map((l) => ({ ...l, qty: arrondi(l.qty - (l.done ?? 0)) })).filter((l) => l.qty > 0);
      if (!reste.length) continue;
      crees.push(await creerDoc({ ...base(d), type: cible[op], lines: reste, sourceIds: [d.id], stock: true }));
      await avancerCommande(d, reste);
    }
  } else if (op === "preparations_livraison") {
    for (const d of liste.filter((x) => x.type === "preparation" && x.status !== "livree")) {
      crees.push(await creerDoc({ ...base(d), type: "livraison", lines: d.lines, sourceIds: [d.id], stock: true }));
      await maj(d.id, { status: "livree" });
    }
  } else if (op === "livraisons_facture") {
    // Une facture par client, regroupant ses bons de livraison cochés, acomptes déduits.
    const parClient = new Map<string, Doc[]>();
    for (const d of liste.filter((x) => x.type === "livraison" && x.status === "livree")) { const k = d.customerId ?? d.customerName; parClient.set(k, [...(parClient.get(k) ?? []), d]); }
    for (const bls of parClient.values()) {
      const cdes = await commandesDe(tenant.id, bls);
      const lines = [...bls.flatMap((b) => b.lines), ...(await deductionsAcomptes(tenant.id, cdes))];
      crees.push(await creerDoc({ ...base(bls[0]), type: "facture", lines, sourceIds: bls.map((b) => b.id), note: `Livraisons ${bls.map((b) => refDoc("livraison", b.number)).join(", ")}`, stock: false }));
      await db.update(schema.salesDocs).set({ status: "facturee", ...maintenant() }).where(inArray(schema.salesDocs.id, bls.map((b) => b.id)));
      const tout = await db.query.salesDocs.findMany({ where: eq(schema.salesDocs.tenantId, tenant.id) });
      for (const c of cdes) {
        const frais = tout.find((x) => x.id === c.id);
        if (frais?.status !== "livree") continue;
        const preps = tout.filter((p) => p.type === "preparation" && p.sourceIds.includes(c.id)).map((p) => p.id);
        const lies = tout.filter((b) => b.type === "livraison" && (b.sourceIds.includes(c.id) || b.sourceIds.some((s) => preps.includes(s))));
        if (lies.every((b) => b.status === "facturee")) await maj(c.id, { status: "facturee" });
      }
    }
  } else if (op === "commande_facture") {
    // Facture directe d'une commande pas encore livrée : le stock sort à la facturation.
    for (const d of liste.filter((x) => x.type === "commande" && x.status === "en_cours" && x.lines.every((l) => !l.done))) {
      const lines = [...d.lines, ...(await deductionsAcomptes(tenant.id, [d]))];
      crees.push(await creerDoc({ ...base(d), type: "facture", lines, sourceIds: [d.id], note: `Commande ${refDoc("commande", d.number)}`, stock: true }));
      await maj(d.id, { status: "facturee", lines: d.lines.map((l) => ({ ...l, done: l.qty })) });
    }
  } else if (op === "retours_avoir") {
    const parClient = new Map<string, Doc[]>();
    for (const d of liste.filter((x) => x.type === "retour" && x.status === "recu")) { const k = d.customerId ?? d.customerName; parClient.set(k, [...(parClient.get(k) ?? []), d]); }
    for (const rs of parClient.values()) {
      crees.push(await creerDoc({ ...base(rs[0]), type: "avoir", lines: rs.flatMap((r) => r.lines), sourceIds: rs.map((r) => r.id), note: `Retours ${rs.map((r) => refDoc("retour", r.number)).join(", ")}`, stock: false }));
      await db.update(schema.salesDocs).set({ status: "credite", ...maintenant() }).where(inArray(schema.salesDocs.id, rs.map((r) => r.id)));
    }
  }
  const refs = crees.map((d) => refDoc(d.type, d.number)).join(", ");
  if (crees.length) await journal(tenant.id, user, `Génération (${op}) : ${refs}`);
  if (crees.length === 1) fini(`/app/negoce/fiche?id=${crees[0].id}&ok=1`);
  fini(`/app/negoce/consultation?ok=${encodeURIComponent(crees.length ? `${crees.length} pièce(s) créée(s) : ${refs}` : "Aucune pièce à générer")}`);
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
    envoyer: { types: ["devis", "proforma"], de: ["brouillon"], vers: "envoye" },
    accepter: { types: ["devis"], de: ["brouillon", "envoye"], vers: "accepte" },
    refuser: { types: ["devis", "proforma"], de: ["brouillon", "envoye", "accepte"], vers: "refuse" },
    annuler: { types: ["commande"], de: ["en_cours"], vers: "annulee" },
    solder: { types: ["commande"], de: ["partielle"], vers: "soldee" },
    preparee: { types: ["preparation"], de: ["a_preparer"], vers: "preparee" },
    regler: { types: ["facture", "acompte"], de: ["a_regler"], vers: "reglee" },
    rembourser: { types: ["avoir"], de: ["a_rembourser"], vers: "rembourse" },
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
  if (!d.gerant) redirect("/app/negoce/natures?refus=1");
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  const choix = (Object.keys(TYPES) as TypeDoc[]).filter((t) => TYPES[t].obligatoire || f.get(`n_${t}`) === "on");
  s.company.negoceNatures = choix;
  s.company.annoncesLivraison = f.get("n_annonce") === "on";
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await journal(tenant.id, user, `Natures de pièces négoce : ${choix.map((t) => TYPES[t].court).join(", ")}`);
  revalidatePath("/app", "layout");
  redirect("/app/negoce/natures?ok=1");
}
