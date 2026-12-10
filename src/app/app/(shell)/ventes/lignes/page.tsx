import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { and, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { formatVat } from "@/lib/metiers";
import { readFilters } from "@/lib/encaissements";
import { betweenDays } from "@/lib/periode";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { perimetreVentes, ticketsDuPerimetre } from "@/lib/ventes-perimetre";

type Vue = "lignes" | "vendeur" | "client" | "article";
const VUES: { key: Vue; label: string }[] = [
  { key: "lignes", label: "Lignes" }, { key: "vendeur", label: "Par vendeur" }, { key: "client", label: "Par client" }, { key: "article", label: "Par article" },
];

/** Consultation des lignes de tickets : par établissement, vendeur, client (GYL 10 déc.), avec regroupements et totaux. */
export default async function LignesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireUser();
  const sp = await searchParams;
  const f = readFilters(sp);
  const q = (sp.q ?? "").trim();
  const clientQ = (sp.client ?? "").trim();
  const clients = tenant.settings.modules.clients;
  const vue: Vue = VUES.some((v) => v.key === sp.vue) && (sp.vue !== "client" || clients) ? (sp.vue as Vue) : "lignes";
  const s = schema.sales;
  const l = schema.saleLines;
  const c = schema.customers;
  const vendeurs = await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(eq(schema.users.tenantId, tenant.id)).orderBy(schema.users.name);
  const vendeur = vendeurs.some((v) => v.id === sp.vendeur) ? sp.vendeur! : "";
  const conds: SQL[] = [eq(s.tenantId, tenant.id), betweenDays(s.createdAt, f.from, f.to)];
  if (q) conds.push(ilike(l.label, `%${q}%`));
  if (vendeur) conds.push(eq(s.userId, vendeur));
  if (clientQ === "-") conds.push(isNull(s.customerId));
  else if (clientQ) conds.push(or(ilike(c.name, `%${clientQ}%`), ilike(c.code, `%${clientQ}%`))!);
  // Établissements choisis (GYL 10 déc. : un, plusieurs ou tous).
  const per = await perimetreVentes(tenant.settings, d, sp.etab);
  const ids = await ticketsDuPerimetre(tenant.id, tenant.settings, per, f.from, f.to);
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
    .select({ n: sql<number>`count(*)`, qty: sql<number>`coalesce(sum(${l.quantity}), 0)`, total: sql<number>`coalesce(sum(${l.totalCents}), 0)`, remise: sql<number>`coalesce(sum(${l.discountCents}), 0)`, tickets: sql<number>`count(distinct ${s.id})` })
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
  const qs = (patch: Record<string, string>) => `?${new URLSearchParams(Object.entries({ du: f.from, au: f.to, etab: per.param, vendeur, client: clientQ, q, vue, ...patch }).filter(([, v]) => v) as [string, string][]).toString()}`;

  return (
    <>
      <div className="row">
        <h1>Consultation des lignes de tickets</h1>
        <span className="spacer" />
        <div className="tabs" style={{ margin: 0 }}>
          {VUES.filter((v) => v.key !== "client" || clients).map((v) => <Link key={v.key} className={`tab ${vue === v.key ? "on" : ""}`} href={qs({ vue: v.key })}>{v.label}</Link>)}
        </div>
      </div>
      <form key={qs({})} className="card row filtres" style={{ width: "fit-content", flexWrap: "nowrap" }}>
        <input type="hidden" name="vue" value={vue} />
        <div className="field"><label htmlFor="du">Du</label><input id="du" name="du" type="date" defaultValue={f.from} style={{ width: "8.4rem" }} /></div>
        <div className="field"><label htmlFor="au">Au</label><input id="au" name="au" type="date" defaultValue={f.to} style={{ width: "8.4rem" }} /></div>
        {per.autres && <ChoixEtablissements options={per.visibles} value={per.choix} />}
        <div className="field">
          <select id="vendeur" name="vendeur" aria-label="Vendeur" defaultValue={vendeur} style={{ width: "8.5rem" }}>
            <option value="">Tous les vendeurs</option>
            {vendeurs.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </div>
        {clients && <div className="field"><input id="client" name="client" aria-label="Client" defaultValue={clientQ} placeholder="Client" style={{ width: "6.5rem" }} /></div>}
        <div className="field"><input id="q" name="q" aria-label="Article" defaultValue={q} placeholder="Article" style={{ width: "6.5rem" }} /></div>
        <button className="btn btn-primary">Afficher</button>
      </form>
      <ZoneAjustee>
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
              {rows.length > 0 && (
                <tr style={{ fontWeight: 700 }}>
                  <td colSpan={3}>{Number(tot.n)} ligne{Number(tot.n) > 1 ? "s" : ""} · {Number(tot.tickets)} ticket{Number(tot.tickets) > 1 ? "s" : ""}{Number(tot.n) > rows.length ? ` (${rows.length} affichées)` : ""}</td>
                  <td className="num">{Number(tot.qty).toLocaleString("fr-FR")}</td><td /><td />
                  <td className="num">{euros(Number(tot.remise))}</td><td className="num">{euros(total)}</td><td colSpan={clients ? 2 : 1} />
                </tr>
              )}
            </tbody>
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
                  <td><Link href={qs({ vue: "lignes", ...(vue === "vendeur" ? { vendeur: g.filtre } : vue === "client" ? { client: g.filtre } : { q: g.filtre }) })}>Lignes</Link></td>
                </tr>
              ))}
              {!groupes.length && <tr><td colSpan={8} className="muted">Aucune ligne sur cette période.</td></tr>}
              {groupes.length > 0 && (
                <tr style={{ fontWeight: 700 }}><td>Total</td><td className="num">{Number(tot.tickets)}</td><td className="num">{Number(tot.n)}</td><td className="num">{Number(tot.qty).toLocaleString("fr-FR")}</td><td className="num">{euros(Number(tot.remise))}</td><td className="num">{euros(total)}</td><td className="num">100 %</td><td /></tr>
              )}
            </tbody>
          </table>
        )}
      </ZoneAjustee>
    </>
  );
}
