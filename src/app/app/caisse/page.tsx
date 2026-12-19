import { FUSEAU } from "@/lib/fuseau";
import type { Metadata } from "next";
import { nomsVendeursParUtilisateur } from "@/lib/vendeurs";
import { refDevis } from "@/lib/negoce";
import { enVente } from "@/lib/articles";
import { controleLocal } from "@/app/app/fenetre-actions";
import { lireAxes } from "@/lib/declinaisons";
import { articleRows } from "@/lib/recherche";
import { and, asc, eq, isNull } from "drizzle-orm";
import { remiseMaxDe } from "@/lib/droits";
import { openDays } from "@/lib/journees";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { FermerListes } from "@/components/FermerListes";
import { estMetierBouche, lireGroupes, partagesDe } from "@/lib/groupes-options";
import { caissesFor, optionsCaisse, peripheriquesFor, posLayoutFor } from "@/lib/metiers";
import { currentPoste } from "@/lib/poste";
import Pos from "./Pos";
import { todayParis } from "@/lib/encaissements";
import { expirerReservations, reservesParProduit } from "@/lib/reservations";
import { articlesSuivis, seriesActives } from "@/lib/series";
import { flag } from "@/lib/articles";
import { depotCaisse, etablissementDeCaisse } from "@/lib/depots-caisse";
import { reglagesPromo } from "@/lib/promotions";
import { attrsProduit, chargerPromos, estFidele } from "@/lib/promotions-serveur";

// Fenêtre du front office : son propre titre, pas celui du back office (app/layout.tsx).
export const metadata: Metadata = { title: "Rivtek Gestion — Encaissement" };

export default async function CaissePage({ searchParams }: { searchParams: Promise<{ table?: string; rdv?: string; apercu?: string; resa?: string; devis?: string; facture?: string; part?: string }> }) {
  const { user, tenant, d } = await requireUser();
  const sp = await searchParams;
  const s = tenant.settings;
  const [cats, prods, customers, staff] = await Promise.all([
    db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id), orderBy: asc(schema.categories.position) }),
    db.query.products.findMany({
      where: and(eq(schema.products.tenantId, tenant.id), eq(schema.products.active, true)),
      orderBy: asc(schema.products.name),
    }),
    s.modules.clients
      ? db.query.customers.findMany({ where: and(eq(schema.customers.tenantId, tenant.id), eq(schema.customers.type, "client"), isNull(schema.customers.anonymizedAt), eq(schema.customers.closed, false)), orderBy: asc(schema.customers.name) })
      : Promise.resolve([]),
    s.modules.prestataire || s.modules.planning
      ? db.query.users.findMany({ where: and(eq(schema.users.tenantId, tenant.id), eq(schema.users.active, true)) })
      : Promise.resolve([]),
  ]);

  const nomsParUtilisateur = await nomsVendeursParUtilisateur(tenant.id);
  const vendeurs = (await db.query.users.findMany({ where: and(eq(schema.users.tenantId, tenant.id), eq(schema.users.active, true)), orderBy: asc(schema.users.name) })).map((u) => ({ id: u.id, name: nomsParUtilisateur.get(u.id) ?? u.name }));

  // Références déclinées : la tuile ouvre le choix taille / couleur… ; une référence sans déclinaison active disparaît.
  const live = prods.filter((p) => enVente(p.profile));
  const liveIds = new Set(live.map((p) => p.id));
  const withKids = new Set(live.filter((p) => p.parentId && liveIds.has(p.parentId)).map((p) => p.parentId!));
  const declined = new Set(prods.filter((p) => p.parentId).map((p) => p.parentId!));
  const byId = new Map(prods.map((p) => [p.id, p]));
  // Déclinaisons dans l'ordre des grilles (XS, S, M… puis les coloris), pas dans l'ordre alphabétique.
  const rank = (p: (typeof prods)[number]) => {
    const axes = lireAxes(byId.get(p.parentId ?? "")?.profile ?? {});
    return (p.variant?.values ?? []).reduce((acc, v, i) => acc * 1000 + Math.max(0, axes[i]?.values.indexOf(v) ?? 999), 0);
  };
  const kept = live.filter((p) => (p.parentId ? liveIds.has(p.parentId) : !declined.has(p.id) || withKids.has(p.id)));
  const sellable = [
    ...kept.filter((p) => !p.parentId),
    ...kept.filter((p) => p.parentId).sort((a, b) => a.parentId!.localeCompare(b.parentId!) || rank(a) - rank(b)),
  ];
  const sellableIds = new Set(sellable.map((p) => p.id));
  const suivisSerie = seriesActives(tenant.settings) ? await articlesSuivis(db, tenant.id, [...sellableIds]) : new Set<string>();
  const partages = partagesDe(s);
  const search = await articleRows(tenant.id, s, tenant.metier);
  const caisses = caissesFor(s)
    .filter((c) => !c.unavailable)
    .map((c) => ({ code: c.code, label: c.label, sale: c.sale, prefs: c.prefs, layout: posLayoutFor(tenant.metier, s, c), per: peripheriquesFor(c), opt: optionsCaisse(c), etablissement: etablissementDeCaisse(s, c), depot: depotCaisse(s, c) }));
  // Promotions actives (le serveur refait le calcul à l'enregistrement du ticket).
  const RP = reglagesPromo(s.company);
  const promos = RP.actif ? (await chargerPromos(tenant.id, { actives: true })).filter((p) => !p.fin || p.fin >= new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU })) : [];
  const poste = await currentPoste(s);
  const fixed = poste && caisses.some((c) => c.code === poste.caisseCode) ? poste.caisseCode : null;
  // Table ouverte depuis le plan de salle, ou rendez-vous du planning à encaisser.
  const tableCode = s.modules.salle && sp.table ? sp.table.slice(0, 20) : "";
  const tt = tableCode ? await db.query.tableTickets.findFirst({ where: and(eq(schema.tableTickets.tenantId, tenant.id), eq(schema.tableTickets.tableCode, tableCode)) }) : undefined;
  const rdv = s.modules.planning && sp.rdv && /^[0-9a-f-]{36}$/.test(sp.rdv) ? await db.query.appointments.findFirst({ where: and(eq(schema.appointments.tenantId, tenant.id), eq(schema.appointments.id, sp.rdv)) }) : undefined;
  // Réservations clients : stock réservé retiré du disponible ; un retrait (?resa=) charge la réservation et lui rend sa part.
  await expirerReservations(tenant.id);
  // Encaissement d'une part d'addition séparée : les lignes de la part (montants imposés) remplacent celles de la table.
  const partInit = await (async () => {
    if (!tt || sp.part === undefined || tenant.metier !== "restauration") return null;
    const { baseTicket, lirePlan } = await import("@/lib/addition-serveur");
    const plan = lirePlan(tt);
    const k = Math.round(Number(sp.part));
    const part = plan && plan.base === baseTicket(tt) ? plan.parts[k] : undefined;
    if (!plan || !part || part.saleId) return null;
    return { k, n: plan.parts.length, amountCents: part.amountCents, lines: part.lines.map((l) => ({ productId: l.productId, quantity: l.qty, discountCents: 0, ...(l.note ? { note: l.note } : {}), ...(l.opts ? { opts: l.opts } : {}), fixed: l.totalCents })) };
  })();
  const resaId = sp.resa && /^[0-9a-f-]{36}$/.test(sp.resa) ? sp.resa : "";
  const reserves = await reservesParProduit(tenant.id, resaId || undefined);
  const resaCh = resaId ? await db.query.reservationsClients.findFirst({ where: and(eq(schema.reservationsClients.id, resaId), eq(schema.reservationsClients.tenantId, tenant.id), eq(schema.reservationsClients.status, "active")) }) : undefined;
  // Devis à transformer en vente (consultation des devis) : client et lignes chargés, prix relus au tarif du jour.
  const devisId = sp.devis && /^[0-9a-f-]{36}$/i.test(sp.devis) ? sp.devis : "";
  const dv = devisId && (d.gerant || d.action("devisConsulter")) ? await db.query.salesDocs.findFirst({ where: and(eq(schema.salesDocs.id, devisId), eq(schema.salesDocs.tenantId, tenant.id), eq(schema.salesDocs.type, "devis")) }) : undefined;
  const devisOk = dv && ["brouillon", "envoye", "accepte"].includes(dv.status) && !(dv.dueDate && dv.dueDate < todayParis());
  const devisInit = dv && devisOk ? { id: dv.id, number: dv.number, facturer: sp.facture === "1" && (d.gerant || d.action("devisFacturer")), ref: refDevis(dv), customerId: dv.customerId, lines: dv.lines.flatMap((l) => { const pr = byId.get(l.productId); if (!pr || !sellableIds.has(pr.id)) return []; const brut = pr.priceCents * l.qty; return [{ productId: pr.id, quantity: l.qty, discountCents: Math.max(0, Math.min(brut, Math.round((brut * (l.remisePct || 0)) / 100))) }]; }) } : null;
  // Écarts entre les prix du devis (HT figés) et le tarif du jour : signalés à la caisse, le ticket suit le tarif du jour.
  const devisEcarts = dv && devisOk ? dv.lines.flatMap((l) => { const pr = byId.get(l.productId); if (!pr) return []; const devisTtc = Math.round(l.priceCents * (1 + l.vatRate / 10000) * (1 - (l.remisePct || 0) / 100)); return Math.abs(devisTtc - pr.priceCents) > 1 ? [`${pr.name} : ${(devisTtc / 100).toFixed(2).replace(".", ",")} € au devis, ${(pr.priceCents / 100).toFixed(2).replace(".", ",")} € au tarif du jour`] : []; }) : [];
  const message = s.dailyMessage?.active && s.dailyMessage.text ? s.dailyMessage.text : "";

  return (
    <>
    <FermerListes />
    <Pos
      fenetre={process.env.VERCEL ? null : { arret: !!(await controleLocal()) }}
      key={(tableCode ? tableCode + (partInit ? `-p${partInit.k}` : "") : "") || rdv?.id || resaCh?.id || "vente"}
      devisInit={devisInit ? { ...devisInit, ecarts: devisEcarts } : null}
      resaInit={resaCh ? { id: resaCh.id, number: resaCh.number, customerId: resaCh.customerId, arrhesCents: resaCh.arrhesSort ? 0 : resaCh.arrhesCents, lines: resaCh.lines.map((l) => ({ productId: l.productId, quantity: l.quantity, discountCents: l.discountCents })) } : null}
      peutReserver={d.gerant || d.action("reservationCaisse")}
      partInit={partInit ? { k: partInit.k, n: partInit.n, amountCents: partInit.amountCents } : null}
      tableInit={tableCode ? { code: tableCode, covers: tt?.covers ?? null, lines: partInit ? partInit.lines : tt?.lines ?? [], discountCents: partInit ? 0 : tt?.discountCents ?? 0, customerId: tt?.customerId ?? null, extra: tt?.extra ?? {} } : null}
      rdvInit={rdv && rdv.status !== "termine" ? { id: rdv.id, productId: rdv.productId, customerId: rdv.customerId, prestataire: rdv.prestataire, label: `${rdv.start} · ${rdv.customerName || "client"} · ${rdv.prestation}` } : null}
      caisses={caisses}
      apercu={user.role === "gerant" && sp.apercu && caisses.some((c) => c.code === sp.apercu) ? sp.apercu : undefined}
      poste={poste ? { name: poste.name, caisseCode: fixed } : null}
      canChooseCaisse={d.action("choixCaisse")}
      canDrawer={d.action("tiroir")}
      canFlash={d.gerant || d.action("flashStock")}
      peutChangerVendeur={d.gerant || d.action("changerVendeur")}
      peutFacture={d.gerant || d.action("factureTicket")}
      peutDevis={d.gerant || d.action("devisCaisse")}
      canSetup={user.role === "gerant"}
      maxDiscountPct={remiseMaxDe(d)}
      openCaisses={(await openDays(tenant.id)).map((d) => d.caisseCode)}
      logo={s.posLogo ? { url: `/app/fichier/logo?v=${s.posLogo.version}`, opacity: s.posLogo.opacity, size: s.posLogo.size, position: s.posLogo.position, where: s.posLogo.where } : null}
      message={message}
      shopName={tenant.name}
      metier={tenant.metier}
      cashier={user.name}
      meId={user.id}
      vendeurs={vendeurs}
      settings={s}
      categories={cats.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name, color: c.color }))}
      products={sellable.map((p) => ({
        id: p.id,
        name: p.name,
        type: p.type,
        priceCents: p.priceCents,
        vat: p.vatRate,
        categoryId: p.categoryId,
        stock: p.stock === null ? null : p.stock - (reserves.get(p.id) ?? 0),
        sku: p.sku,
        keywords: typeof p.profile.motsCles === "string" ? p.profile.motsCles : undefined,
        codes: typeof p.profile.autresCodes === "string" ? p.profile.autresCodes.split(/\s+/).filter(Boolean) : undefined,
        parentId: p.parentId,
        values: p.variant?.values,
        hasVariants: withKids.has(p.id),
        serie: suivisSerie.has(p.id) || undefined,
        ...(typeof p.attributes.poste === "string" ? { poste: p.attributes.poste } : {}),
        ...(estMetierBouche(tenant.metier) && lireGroupes(p.profile.groupesOptions, partages).length ? { groupes: lireGroupes(p.profile.groupesOptions, partages) } : {}),
        ...(promos.length ? { attrs: attrsProduit(p, p.parentId ? byId.get(p.parentId) : null) } : {}),
        rl: flag(p.profile, "remisableLigne"),
        rp: flag(p.profile, "remisablePied"),
        barcode: typeof p.profile.codeBarre === "string" ? p.profile.codeBarre : typeof p.attributes.code_barre === "string" ? p.attributes.code_barre : null,
      }))}
      customers={customers.map((c) => {
        const pr = (c.profile ?? {}) as Record<string, string>;
        return { id: c.id, name: c.name, phone: c.phone, code: c.code, email: c.email, card: c.loyaltyCard, first: pr.firstName, last: pr.lastName, city: pr.city, mobile: pr.mobile, adresse: [pr.address1, [pr.zip, pr.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || undefined, ...(promos.length ? { fidele: estFidele(c, RP) } : {}) };
      })}
      searchRows={search.rows.filter((r) => sellableIds.has(r.id))}
      searchConf={search.conf}
      staff={staff.map((u) => u.name)}
      promos={promos}
      reglagesPromo={RP}
    />
    </>
  );
}
