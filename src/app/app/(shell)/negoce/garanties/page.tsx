import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { dateFr } from "@/lib/dates";
import { socNum } from "@/lib/societe";
import { contient } from "@/lib/recherche-texte";
import { refDoc } from "@/lib/negoce";
import { finGarantie, garantieMoisDe } from "@/lib/garanties";
import { RechercheAssistee } from "@/components/RechercheAssistee";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { colonnesInitiales } from "@/lib/stock-colonnes";

type SP = { statut?: string; client?: string; q?: string; du?: string; au?: string };
const jours = (a: string, b: string) => Math.round((new Date(b + "T12:00:00Z").getTime() - new Date(a + "T12:00:00Z").getTime()) / 86400000);

/**
 * Garanties des ventes négoce : le point de départ est la remise de la marchandise (bon de livraison) ou la facture faite directement, sans bon de livraison.
 * Une facture issue d'un bon de livraison n'est pas comptée deux fois. Dates figées à la création de la pièce (durée de l'article ce jour-là) ; pour les pièces plus anciennes, calculées d'après la durée actuelle.
 */
export default async function GarantiesNegocePage({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant, d } = await requireUser();
  if (!d.gerant && !d.action("garanties")) return <p className="error">Tu n&apos;as pas le droit de consulter les garanties.</p>;
  const sp = await searchParams;
  const auj = new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU });
  const alerte = socNum(tenant.settings, "articles", "garantieAlerteJours") || 30;
  const statut = sp.statut ?? "encours";
  const docs = await db.query.salesDocs.findMany({ where: and(eq(schema.salesDocs.tenantId, tenant.id), inArray(schema.salesDocs.type, ["livraison", "facture"])), orderBy: [desc(schema.salesDocs.date), desc(schema.salesDocs.createdAt)], limit: 3000 });
  const idsLivraison = new Set(docs.filter((x) => x.type === "livraison").map((x) => x.id));
  const retenus = docs.filter((x) => x.type === "livraison" || !(x.sourceIds ?? []).some((s) => idsLivraison.has(s)));
  const pids = [...new Set(retenus.flatMap((x) => x.lines.map((l) => l.productId)).filter(Boolean))];
  const prods = pids.length ? await db.select({ id: schema.products.id, profile: schema.products.profile }).from(schema.products).where(and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, pids))) : [];
  const profils = new Map(prods.map((p) => [p.id, (p.profile ?? {}) as Record<string, unknown>]));
  type R = { id: string; docId: string; piece: string; client: string; article: string; qty: number; mois: number; debut: string; fin: string };
  const toutes: R[] = [];
  for (const x of retenus) for (const [i, l] of x.lines.entries()) {
    // Dates figées à la création de la pièce ; pièces plus anciennes : calcul d'après la durée actuelle de l'article.
    const figee = !!(l.garantieMois && l.garantieDebut && l.garantieFin);
    const mois = figee ? l.garantieMois! : garantieMoisDe(profils.get(l.productId), tenant.settings);
    if (!mois) continue;
    toutes.push({ id: `${x.id}-${i}`, docId: x.id, piece: refDoc(x.type, x.number), client: x.customerName, article: l.name, qty: l.qty, mois, debut: figee ? l.garantieDebut! : x.date, fin: figee ? l.garantieFin! : finGarantie(x.date, mois) });
  }
  toutes.sort((a, b) => a.fin.localeCompare(b.fin));
  const q = (sp.q ?? "").trim().toLowerCase();
  const etat = (fin: string) => (fin < auj ? "expiree" : jours(auj, fin) <= alerte ? "bientot" : "ok");
  const vue = toutes.filter((r) => {
    const e = etat(r.fin);
    return (statut === "tous" || (statut === "encours" ? e !== "expiree" : e === statut))
      && (!sp.client || contient(r.client, sp.client)) && (!sp.du || r.debut >= sp.du) && (!sp.au || r.debut <= sp.au)
      && (!q || r.article.toLowerCase().includes(q) || r.piece.toLowerCase().includes(q));
  });
  const colonnes: ColDef[] = [
    { cle: "piece", label: "Pièce", groupe: "Vente" }, { cle: "achat", label: "Date", groupe: "Vente" }, { cle: "client", label: "Client", groupe: "Vente" },
    { cle: "article", label: "Article", groupe: "Article" }, { cle: "qte", label: "Qté", groupe: "Article", num: true },
    { cle: "duree", label: "Durée (mois)", groupe: "Garantie", num: true }, { cle: "debut", label: "Début", groupe: "Garantie" }, { cle: "fin", label: "Fin", groupe: "Garantie", accent: true },
    { cle: "reste", label: "Jours restants", groupe: "Garantie", num: true }, { cle: "statut", label: "Statut", groupe: "Garantie" },
  ];
  const initial = await colonnesInitiales("tbl-garanties-negoce", colonnes, ["piece", "client", "article", "qte", "debut", "fin", "reste", "statut"]);
  const LIB = { ok: "Sous garantie", bientot: "Expire bientôt", expiree: "Expirée" } as const;
  const TON = { ok: "#047857", bientot: "#9a3412", expiree: "#991b1b" } as const;
  const lignes: LigneT[] = vue.map((r) => {
    const e = etat(r.fin);
    return {
      id: r.id,
      cells: { piece: "", achat: dateFr(r.debut), client: r.client, article: r.article, qte: r.qty.toLocaleString("fr-FR"), duree: String(r.mois), debut: dateFr(r.debut), fin: dateFr(r.fin), reste: e === "expiree" ? "" : String(jours(auj, r.fin)), statut: LIB[e] },
      tons: { statut: TON[e] },
      liens: { piece: { href: `/app/negoce/fiche?id=${r.docId}&lecture=1`, label: r.piece } },
    };
  });
  return (
    <>
      <h1>GARANTIES (VENTE NÉGOCE)</h1>
      <form data-filtres key={`${statut}|${sp.client}|${sp.du}|${sp.au}`} className="card row ach-filtres filtres-1l" style={{ alignItems: "center", marginBottom: ".5rem" }}>
        <div className="field"><label htmlFor="gn-st">Statut</label><select id="gn-st" name="statut" defaultValue={statut}><option value="encours">En cours</option><option value="ok">Sous garantie</option><option value="bientot">Expire bientôt</option><option value="expiree">Expirée</option><option value="tous">Tous</option></select></div>
        <div className="field"><label htmlFor="gn-cl">Client</label><RechercheAssistee type="client" id="gn-cl" name="client" defaultValue={sp.client ?? ""} placeholder="Tous" ariaLabel="Client" /></div>
        <div className="field"><label htmlFor="gn-du">Pièce du</label><input id="gn-du" type="date" name="du" defaultValue={sp.du ?? ""} /></div>
        <div className="field"><label htmlFor="gn-au">Au</label><input id="gn-au" type="date" name="au" defaultValue={sp.au ?? ""} /></div>
        <div className="field"><label htmlFor="gn-q">N° de pièce ou article</label><input id="gn-q" name="q" defaultValue={sp.q ?? ""} style={{ width: "10rem" }} /></div>
        <Link className="btn" href="/app/negoce/garanties?statut=tous">Tout afficher</Link>
      </form>
      <ZoneAjustee>
        <TableauColonnes tableId="tbl-garanties-negoce" colonnes={colonnes} lignes={lignes} initial={initial} pied={{ piece: `${vue.length} ligne${vue.length > 1 ? "s" : ""}` }} vide="Aucun article sous garantie pour ces critères." />
      </ZoneAjustee>
    </>
  );
}
