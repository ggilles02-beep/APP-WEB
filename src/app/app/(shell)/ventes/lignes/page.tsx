import { RechercheAssistee } from "@/components/RechercheAssistee";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { VuesTri } from "@/components/VuesTri";
import Link from "next/link";
import { and, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { formatVat } from "@/lib/metiers";
import { readFilters } from "@/lib/encaissements";
import { betweenDays } from "@/lib/periode";
import { FiltresTickets } from "@/components/FiltresTickets";
import { idsSelonCriteres, lireCriteresTickets } from "@/lib/tickets-filtres";

type Vue = "lignes" | "vendeur" | "client" | "article";
const VUES: { key: Vue; label: string }[] = [
  { key: "lignes", label: "Lignes" }, { key: "vendeur", label: "Par vendeur" }, { key: "client", label: "Par client" }, { key: "article", label: "Par article" },
];

/** Consultation des lignes de tickets : par établissement, vendeur, client (GYL 10 déc.), avec regroupements et totaux. */
export default async function LignesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireUser();
  const sp = await searchParams;
  // Mêmes critères que la Consultation des tickets (GYL 11 déc.) + recherche d'article (param art).
  const crit = await lireCriteresTickets(tenant.id, tenant.settings, d, sp);
  const f = { ...readFilters(sp), from: crit.du, to: crit.au };
  const q = (sp.art ?? "").trim();
  const clients = tenant.settings.modules.clients;
  const vue: Vue = VUES.some((v) => v.key === sp.vue) && (sp.vue !== "client" || clients) ? (sp.vue as Vue) : "lignes";
  const s = schema.sales;
  const l = schema.saleLines;
  const c = schema.customers;
  const conds: SQL[] = [eq(s.tenantId, tenant.id), betweenDays(s.createdAt, f.from, f.to)];
  if (q) conds.push(ilike(l.label, `%${q}%`));
  const ids = await idsSelonCriteres(tenant.id, tenant.settings, crit);
  if (ids) conds.push(ids.length ? inArray(s.id, ids) : eq(s.id, "00000000-0000-0000-0000-000000000000"));
  const where = and(...conds);

  const rows = vue === "lignes"
    ? await db
        .select({
          id: l.id, saleId: s.id, number: s.number, createdAt: s.createdAt, label: l.label, qty: l.quantity,
          unit: l.unitPriceCents, vat: l.vatRate, discount: l.discountCents, total: l.totalCents, note: l.note,
          seller: schema.users.name, customer: c.name, cancels: s.cancelsSaleId,
        })
        .from(l)
        .innerJoin(s, eq(s.id, l.saleId))
        .leftJoin(schema.users, eq(schema.users.id, s.userId))
        .leftJoin(c, eq(c.id, s.customerId))
        .where(where)
        .orderBy(desc(s.number))
        .limit(2000)
    : [];
  // Totaux sur toute la sélection (pas seulement les lignes affichées).
  const [tot] = await db
    .select({ n: sql<number>`count(*)`, qty: sql<number>`coalesce(sum(${l.quantity}), 0)`, total: sql<number>`coalesce(sum(${l.totalCents}), 0)`, remise: sql<number>`coalesce(sum(${l.discountCents}), 0)`, tickets: sql<number>`count(distinct ${s.id})`, nVendeurs: sql<number>`count(distinct coalesce(${s.userId}::text, ''))`, nClients: sql<number>`count(distinct coalesce(${s.customerId}::text, ''))`, nArticles: sql<number>`count(distinct ${l.label})` })
    .from(l).innerJoin(s, eq(s.id, l.saleId)).leftJoin(c, eq(c.id, s.customerId)).where(where);
  const cle = vue === "vendeur" ? sql<string>`coalesce(${schema.users.name}, '—')` : vue === "client" ? sql<string>`coalesce(${c.code} || ' · ', '') || coalesce(${c.name}, 'Client de passage')` : sql<string>`${l.label}`;
  const filtre = vue === "vendeur" ? sql<string>`coalesce(${s.userId}::text, '')` : vue === "client" ? sql<string>`coalesce(${c.code}, ${c.name}, '-')` : sql<string>`${l.label}`;
  const groupes = vue === "lignes"
    ? []
    : await db
        .select({ cle, filtre, qty: sql<number>`sum(${l.quantity})`, total: sql<number>`sum(${l.totalCents})`, remise: sql<number>`sum(${l.discountCents})`, tickets: sql<number>`count(distinct ${s.id})`, n: sql<number>`count(*)` })
        .from(l).innerJoin(s, eq(s.id, l.saleId)).leftJoin(schema.users, eq(schema.users.id, s.userId)).leftJoin(c, eq(c.id, s.customerId))
        .where(where).groupBy(cle, filtre).orderBy(sql`sum(${l.totalCents}) desc`).limit(2000);
  const total = Number(tot.total);
  const pct = (x: number) => (total ? `${((x * 100) / total).toFixed(1).replace(".", ",")} %` : "");
  const qs = (patch: Record<string, string>) => `?${new URLSearchParams(Object.entries({ ...crit.params, art: q, vue, ...patch }).filter(([, v]) => v) as [string, string][]).toString()}`;

  return (
    <>
      <div className="row">
        <h1>Consultation des lignes de tickets</h1>
        <span className="spacer" />
        <VuesTri active={vue} vues={VUES.filter((v) => v.key !== "client" || clients).map((v) => ({ key: v.key, label: v.label, href: qs({ vue: v.key }), n: Number(v.key === "lignes" ? tot.n : v.key === "vendeur" ? tot.nVendeurs : v.key === "client" ? tot.nClients : tot.nArticles) }))} />
      </div>
      <FiltresTickets c={crit} clients={clients} caches={{ vue }} extra={<div className="field"><RechercheAssistee type="article" id="art" name="art" ariaLabel="Article" defaultValue={q} placeholder="Article" largeur="10rem" /></div>} />
      <ZoneAjustee key={vue} className="vue-fondu">
        {vue === "lignes" ? (
          <table className="list">
            <thead>
              <tr><th>Ticket</th><th>Date</th><th>Article</th><th className="num">Qté</th><th className="num">PU TTC</th><th className="num">TVA</th><th className="num">Remise</th><th className="num">Total</th><th>Vendeur</th>{clients && <th>Client</th>}</tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} style={r.cancels ? { color: "#dc2626" } : undefined}>
                  <td><Link href={`/app/ventes/${r.saleId}`}>N° {r.number}</Link></td>
                  <td>{r.createdAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" })}</td>
                  <td>{r.label}{r.note && <div className="muted">📝 {r.note}</div>}</td>
                  <td className="num">{r.qty.toLocaleString("fr-FR")}</td>
                  <td className="num">{euros(r.unit)}</td>
                  <td className="num">{formatVat(r.vat)}</td>
                  <td className="num">{r.discount ? euros(r.discount) : ""}</td>
                  <td className="num"><b>{euros(r.total)}</b></td>
                  <td>{r.seller}</td>
                  {clients && <td>{r.customer ?? "—"}</td>}
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={10} className="muted">Aucune ligne sur cette période.</td></tr>}
            </tbody>
            <tfoot>
              {rows.length > 0 && (
                <tr style={{ fontWeight: 700 }}>
                  <td colSpan={3}>{Number(tot.n)} ligne{Number(tot.n) > 1 ? "s" : ""} · {Number(tot.tickets)} ticket{Number(tot.tickets) > 1 ? "s" : ""}{Number(tot.n) > rows.length ? ` (${rows.length} affichées)` : ""}</td>
                  <td className="num">{Number(tot.qty).toLocaleString("fr-FR")}</td><td /><td />
                  <td className="num">{euros(Number(tot.remise))}</td><td className="num">{euros(total)}</td><td colSpan={clients ? 2 : 1} />
                </tr>
              )}
            </tfoot>
          </table>
        ) : (
          <table className="list">
            <thead><tr><th>{VUES.find((v) => v.key === vue)!.label.replace("Par ", "").replace(/^./, (x) => x.toUpperCase())}</th><th className="num">Tickets</th><th className="num">Lignes</th><th className="num">Qté</th><th className="num">Remises</th><th className="num">Total TTC</th><th className="num">Part</th><th /></tr></thead>
            <tbody>
              {groupes.map((g) => (
                <tr key={`${g.cle}|${g.filtre}`}>
                  <td><b>{g.cle}</b></td>
                  <td className="num">{Number(g.tickets)}</td><td className="num">{Number(g.n)}</td><td className="num">{Number(g.qty).toLocaleString("fr-FR")}</td>
                  <td className="num">{euros(Number(g.remise))}</td><td className="num">{euros(Number(g.total))}</td><td className="num">{pct(Number(g.total))}</td>
                  <td><Link href={qs({ vue: "lignes", ...(vue === "vendeur" ? { vendeur: g.filtre } : vue === "client" ? { client: g.filtre } : { art: g.filtre }) })}>Lignes</Link></td>
                </tr>
              ))}
              {!groupes.length && <tr><td colSpan={8} className="muted">Aucune ligne sur cette période.</td></tr>}
            </tbody>
            <tfoot>
              {groupes.length > 0 && (
                <tr style={{ fontWeight: 700 }}><td>Total</td><td className="num">{Number(tot.tickets)}</td><td className="num">{Number(tot.n)}</td><td className="num">{Number(tot.qty).toLocaleString("fr-FR")}</td><td className="num">{euros(Number(tot.remise))}</td><td className="num">{euros(total)}</td><td className="num">100 %</td><td /></tr>
              )}
            </tfoot>
          </table>
        )}
      </ZoneAjustee>
    </>
  );
}
