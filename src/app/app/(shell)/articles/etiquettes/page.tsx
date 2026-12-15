import { etablissementsFor } from "@/lib/societe";
import { lirePreference } from "@/app/app/preferences-actions";
import { and, asc, desc, eq, gte } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { lotsEtiquettes } from "@/lib/etiquettes-file";
import { lotsDlc } from "@/lib/dlc";
import { codesArticle, ref } from "@/lib/achats";
import { dimInfos, dimOptions } from "@/lib/dimfiltre";
import { refPieceFf, TYPES_FF } from "@/lib/factures-fournisseurs";
import { depotsInfo, refTr } from "@/lib/transferts";
import { EtiquettesForm, type EtqRow, type PieceEtq } from "./EtiquettesForm";
import { instantParis, prixEtiquette, reglagesPromo } from "@/lib/promotions";
import { attrsProduit, chargerPromos } from "@/lib/promotions-serveur";
import { flag } from "@/lib/articles";

export default async function EtiquettesPage({ searchParams }: { searchParams: Promise<{ reception?: string; depuis?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const [prods, lots, modeles, dlcs] = await Promise.all([
    db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), orderBy: asc(schema.products.name) }),
    lotsEtiquettes(tenant.id),
    db.query.preferences.findFirst({ where: and(eq(schema.preferences.tenantId, tenant.id), eq(schema.preferences.userId, ""), eq(schema.preferences.cle, "etiquettes_modeles")) }),
    lotsDlc(tenant.id, tenant.settings).catch(() => []),
  ]);
  const di = await dimInfos(tenant.id);
  // DLC imprimée : la plus proche parmi les lots encore en stock.
  const dlcDe = new Map<string, string>();
  for (const l of dlcs) if (l.dlc && l.restant > 0 && (!dlcDe.has(l.productId) || l.dlc < dlcDe.get(l.productId)!)) dlcDe.set(l.productId, l.dlc);
  // Prix promotionnel des articles en promotion aujourd'hui (Paramètres › Commercial › Promotions › étiquettes).
  const RP = reglagesPromo(tenant.settings.company);
  const promos = RP.actif && RP.etiquettesPromo ? await chargerPromos(tenant.id, { actives: true }) : [];
  const instant = instantParis();
  // Étiquettes : promotions de l'établissement de travail de l'utilisateur.
  const prefEtab = (await lirePreference("etablissement")) as string | null;
  const { etablissements: etabsE } = etablissementsFor(tenant.settings);
  const lieu = { etablissement: etabsE.find((e) => e.code === prefEtab)?.code ?? etabsE[0]?.code ?? "" };
  const parents = new Set(prods.filter((p) => p.parentId).map((p) => p.parentId));
  const byId = new Map(prods.map((p) => [p.id, p]));
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  // Une étiquette par article vendable : article simple ou article dimensionné (pas le générique lui-même).
  const rows: EtqRow[] = prods
    .filter((p) => !parents.has(p.id))
    .map((p) => {
      const par = p.parentId ? byId.get(p.parentId)?.profile ?? {} : {};
      const pr = (k: string) => str(p.profile[k]) || str(par[k]);
      const poids = Number(p.profile.poids ?? par.poids);
      return {
        id: p.id,
        sku: p.sku ?? "",
        name: p.name,
        dims: (p.variant?.values ?? []).join(" / "),
        codes: codesArticle(p.profile, p.attributes).codes,
        dim: di.get(p.id),
        ...(p.parentId && byId.get(p.parentId) ? { gen: { id: p.parentId, sku: byId.get(p.parentId)!.sku ?? "", name: byId.get(p.parentId)!.name } } : {}),
        code: str(p.profile.codeBarre) || str(p.attributes.code_barre),
        priceCents: p.priceCents,
        poids: p.type === "poids",
        stock: p.stock,
        famille: pr("famille"),
        fournisseur: pr("fournisseur"),
        marque: pr("marque") || str(p.attributes.marque),
        active: p.active,
        dlc: dlcDe.get(p.id) ?? null,
        contenance: poids > 0 ? poids : null,
        promoCents: promos.length ? prixEtiquette(promos, { productId: p.id, parentId: p.parentId, attrs: attrsProduit(p, p.parentId ? byId.get(p.parentId) : null), prixCents: p.priceCents, remisableLigne: flag(p.profile, "remisableLigne") }, instant, lieu) : null,
      };
    });
  const n = Number(sp.reception);
  // Réception choisie sans lot en attente (déjà imprimé, ou option désactivée) : lot refait depuis ses lignes.
  if (Number.isInteger(n) && n > 0 && !lots.some((l) => l.reception === n)) {
    const r = await db.query.receptions.findFirst({ where: and(eq(schema.receptions.tenantId, tenant.id), eq(schema.receptions.number, n)) });
    if (r) {
      const q = new Map<string, number>();
      for (const l of r.lines) if (l.qty > 0) q.set(l.productId, (q.get(l.productId) ?? 0) + (byId.get(l.productId)?.type === "poids" ? 1 : Math.ceil(l.qty)));
      lots.unshift({ reception: n, date: r.createdAt.toISOString(), fournisseur: r.supplier, lignes: [...q].map(([id, qte]) => ({ id, qte: Math.min(999, qte) })) });
    }
  }
  // Étiquettes par pièce (GYL 10 déc.) : pièces des 6 derniers mois, les articles sont chargés à la demande.
  const depuis = new Date(Date.now() - 183 * 864e5);
  const T = tenant.id;
  const [recs, cdes, ans, ffs, trs] = await Promise.all([
    db.select({ id: schema.receptions.id, n: schema.receptions.number, d: schema.receptions.createdAt, t: schema.receptions.supplier, l: schema.receptions.lines }).from(schema.receptions).where(and(eq(schema.receptions.tenantId, T), gte(schema.receptions.createdAt, depuis))).orderBy(desc(schema.receptions.number)).limit(400),
    db.select({ id: schema.purchaseOrders.id, n: schema.purchaseOrders.number, d: schema.purchaseOrders.createdAt, t: schema.purchaseOrders.supplier, l: schema.purchaseOrders.lines }).from(schema.purchaseOrders).where(and(eq(schema.purchaseOrders.tenantId, T), gte(schema.purchaseOrders.createdAt, depuis))).orderBy(desc(schema.purchaseOrders.number)).limit(400),
    db.select({ id: schema.annonces.id, n: schema.annonces.number, d: schema.annonces.createdAt, t: schema.annonces.supplier, l: schema.annonces.lines }).from(schema.annonces).where(and(eq(schema.annonces.tenantId, T), gte(schema.annonces.createdAt, depuis))).orderBy(desc(schema.annonces.number)).limit(400),
    db.select({ id: schema.facturesFournisseurs.id, n: schema.facturesFournisseurs.number, ty: schema.facturesFournisseurs.type, d: schema.facturesFournisseurs.createdAt, t: schema.facturesFournisseurs.supplier, l: schema.facturesFournisseurs.lines }).from(schema.facturesFournisseurs).where(and(eq(schema.facturesFournisseurs.tenantId, T), gte(schema.facturesFournisseurs.createdAt, depuis))).orderBy(desc(schema.facturesFournisseurs.createdAt)).limit(400),
    db.select({ id: schema.transferts.id, n: schema.transferts.number, d: schema.transferts.createdAt, st: schema.transferts.status, de: schema.transferts.depotFrom, a: schema.transferts.depotTo, l: schema.transferts.lines }).from(schema.transferts).where(and(eq(schema.transferts.tenantId, T), gte(schema.transferts.createdAt, depuis))).orderBy(desc(schema.transferts.number)).limit(400),
  ]);
  const qte = (ls: { qty: number }[]) => ls.reduce((a, l) => a + Math.abs(l.qty), 0);
  const depots = depotsInfo(tenant.settings);
  const nomDepot = (c: string) => depots.find((x) => x.code === c)?.name ?? c;
  const pieces: PieceEtq[] = [
    ...recs.map((r) => ({ type: "reception" as const, id: r.id, ref: ref("R", r.n), num: r.n, date: r.d.toISOString(), tiers: r.t, nb: r.l.length, qte: qte(r.l) })),
    ...cdes.map((r) => ({ type: "commande" as const, id: r.id, ref: ref("C", r.n), num: r.n, date: r.d.toISOString(), tiers: r.t, nb: r.l.length, qte: qte(r.l) })),
    ...ans.map((r) => ({ type: "annonce" as const, id: r.id, ref: ref("AL", r.n), num: r.n, date: r.d.toISOString(), tiers: r.t, nb: r.l.length, qte: qte(r.l) })),
    ...ffs.map((r) => ({ type: "facture" as const, id: r.id, ref: refPieceFf(r.ty, r.n), num: r.n, date: r.d.toISOString(), tiers: r.t, nb: r.l.length, qte: qte(r.l), sous: TYPES_FF[r.ty as keyof typeof TYPES_FF]?.label })),
    ...trs.filter((r) => r.st !== "annule" && r.st !== "demande").map((r) => ({ type: "transfert" as const, id: r.id, ref: refTr(r.n), num: r.n, date: r.d.toISOString(), tiers: `${nomDepot(r.de)} → ${nomDepot(r.a)}`, nb: r.l.length, qte: r.l.reduce((a, l) => a + ((r.st === "recu" || r.st === "ecart") ? l.recu ?? l.qty : l.qty), 0) })),
  ].filter((x) => x.nb > 0);
  return (
    <>
      <div className="row"><h1>Étiquettes articles</h1></div>
      <EtiquettesForm rows={rows} commerce={tenant.name} modelesEntreprise={modeles?.valeur ?? []} lots={lots} pieces={pieces} modeInitial={sp.depuis === "achat" ? "piece" : "demande"} reception={Number.isInteger(n) && n > 0 ? n : undefined} gerant dimOpts={dimOptions(tenant.settings, tenant.metier)} />
    </>
  );
}
