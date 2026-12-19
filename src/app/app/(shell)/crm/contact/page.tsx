import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, pool, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { TYPES, refDoc, type TypeDoc } from "@/lib/negoce";
import { aujourdhui, etapesCrm, frDate, TYPES_INTERACTION } from "@/lib/crm";
import { etablissementsFor } from "@/lib/societe";
import { ajouterInteraction, creerOpportunite, rattacherContact, creerTache, terminerTache } from "../actions";

type Evt = { quand: Date; type: string; texte: string; detail: string; montant?: number; href?: string };

/** Fiche 360 d'un contact : indicateurs, saisie rapide (interaction, tâche, opportunité) et historique complet. */
export default async function Contact360({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const { id = "" } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await db.query.customers.findFirst({ where: and(eq(schema.customers.id, id), eq(schema.customers.tenantId, tenant.id)) });
  if (!c) notFound();
  const T = tenant.id, ici = `/app/crm/contact?id=${id}`, etapes = etapesCrm(tenant.settings), j = aujourdhui();
  const [ventes, pieces, inter, taches, opps, staff] = await Promise.all([
    pool.query<{ id: string; number: number; total_cents: number; created_at: Date }>(`select id, number, total_cents, created_at from sales where tenant_id=$1 and customer_id=$2 and cancels_sale_id is null order by created_at desc limit 100`, [T, id]),
    pool.query<{ id: string; nature: string; number: number; status: string; date: string; total_ht_cents: number; created_at: Date }>(`select id, nature, number, status, date, total_ht_cents, created_at from pieces_vente where tenant_id=$1 and customer_id=$2 order by created_at desc limit 100`, [T, id]),
    db.query.crmInteractions.findMany({ where: and(eq(schema.crmInteractions.tenantId, T), eq(schema.crmInteractions.customerId, id)) }),
    db.query.crmTaches.findMany({ where: and(eq(schema.crmTaches.tenantId, T), eq(schema.crmTaches.customerId, id)) }),
    db.query.crmOpportunites.findMany({ where: and(eq(schema.crmOpportunites.tenantId, T), eq(schema.crmOpportunites.customerId, id)) }),
    db.query.users.findMany({ where: and(eq(schema.users.tenantId, T), eq(schema.users.active, true)), columns: { name: true } }),
  ]);
  const ca = ventes.rows.reduce((s, v) => s + v.total_cents, 0);
  const evts: Evt[] = [
    ...ventes.rows.map((v) => ({ quand: v.created_at, type: "Ticket", texte: `Ticket n° ${v.number}`, detail: "", montant: v.total_cents, href: `/app/ticket/${v.id}` })),
    ...pieces.rows.map((p) => ({ quand: p.created_at, type: TYPES[p.nature as TypeDoc]?.court ?? p.nature, texte: refDoc(p.nature, p.number), detail: p.status, montant: p.total_ht_cents, href: `/app/negoce/fiche?id=${p.id}&lecture=1&retour=${encodeURIComponent(ici)}` })),
    ...inter.map((i) => ({ quand: i.createdAt, type: TYPES_INTERACTION[i.kind] ?? i.kind, texte: i.subject || "(sans objet)", detail: `${i.body}${i.userName ? ` — ${i.userName}` : ""}` })),
    ...taches.filter((t) => t.done).map((t) => ({ quand: t.doneAt ?? t.createdAt, type: "Tâche faite", texte: t.title, detail: t.assigned })),
    ...opps.map((o) => ({ quand: o.createdAt, type: "Opportunité", texte: o.title, detail: o.etape, montant: o.montantCents })),
  ].sort((a, b) => +b.quand - +a.quand);
  const ouvertes = taches.filter((t) => !t.done).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const champ = "field";
  const etabs = etablissementsFor(tenant.settings).etablissements;
  const etabC = String((c.profile as Record<string, unknown> | null)?.etablissement ?? "");
  return (
    <>
      <div className="row">
        <h1>{c.name}</h1>
        {c.status === "prospect" ? <span className="badge" style={{ background: "#fef3c7", color: "#92400e" }}>Prospect</span> : <span className="badge">Client</span>}
        <span className="muted">{[c.phone, c.email].filter(Boolean).join(" · ")}</span>
        <span className="spacer" />
        <Link className="btn" href={`/app/clients/fiche?id=${c.id}`}>Fiche client</Link>
        <Link className="btn" href="/app/crm/contacts">Fermer</Link>
      </div>
      <div className="stats">
        <div className="card stat"><div className="muted">CA</div><div className="value">{euros(ca)}</div></div>
        <div className="card stat"><div className="muted">Achats</div><div className="value">{ventes.rows.length}</div></div>
        <div className="card stat"><div className="muted">Panier moyen</div><div className="value">{ventes.rows.length ? euros(Math.round(ca / ventes.rows.length)) : "—"}</div></div>
        <div className="card stat"><div className="muted">Dernier achat</div><div className="value">{ventes.rows[0] ? ventes.rows[0].created_at.toLocaleDateString("fr-FR", { timeZone: FUSEAU }) : "—"}</div></div>
        <div className="card stat"><div className="muted">Points fidélité</div><div className="value">{c.loyaltyPoints}</div></div>
        <div className="card stat"><div className="muted">Consentement</div><div className="value">{c.marketingConsent ? "Oui" : "Non"}</div></div>
      </div>
      {ecrire && (
        <div className="row" style={{ alignItems: "stretch", gap: ".5rem" }}>
          <form action={ajouterInteraction} className="card row filtres-1l" style={{ flex: 2, alignItems: "flex-end" }}>
            <input type="hidden" name="customerId" value={c.id} /><input type="hidden" name="retour" value={ici} />
            <div className={champ}><label htmlFor="i-k">Interaction</label><select id="i-k" name="kind">{Object.entries(TYPES_INTERACTION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div className={champ}><label htmlFor="i-s">Objet</label><input id="i-s" name="subject" maxLength={120} /></div>
            <div className={champ} style={{ flex: 1 }}><label htmlFor="i-b">Détail</label><input id="i-b" name="body" maxLength={2000} /></div>
            <button className="btn btn-primary">Enregistrer</button>
          </form>
          <form action={creerTache} className="card row filtres-1l" style={{ flex: 1, alignItems: "flex-end" }}>
            <input type="hidden" name="customerId" value={c.id} /><input type="hidden" name="retour" value={ici} />
            <div className={champ} style={{ flex: 1 }}><label htmlFor="t-t">Tâche</label><input id="t-t" name="title" maxLength={160} required /></div>
            <div className={champ}><label htmlFor="t-d">Pour le</label><input id="t-d" type="date" name="dueDate" defaultValue={j} /></div>
            <div className={champ}><label htmlFor="t-a">Pour</label><select id="t-a" name="assigned">{staff.map((s) => <option key={s.name}>{s.name}</option>)}</select></div>
            <button className="btn btn-primary">Ajouter</button>
          </form>
        </div>
      )}
      {ecrire && etabs.length > 1 && (
        <form action={rattacherContact} className="card row filtres-1l" style={{ alignItems: "flex-end", marginTop: ".4rem" }}>
          <input type="hidden" name="customerId" value={c.id} /><input type="hidden" name="retour" value={ici} />
          <div className={champ}><label htmlFor="r-e">Établissement</label><select id="r-e" name="etablissement" defaultValue={etabC} style={{ minWidth: "max-content" }}><option value="">Tous (aucun rattachement)</option>{etabs.map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}</select></div>
          <button className="btn">Enregistrer</button>
        </form>
      )}
      {ecrire && (
        <form action={creerOpportunite} className="card row filtres-1l" style={{ alignItems: "flex-end", marginTop: ".4rem" }}>
          <input type="hidden" name="customerId" value={c.id} /><input type="hidden" name="retour" value={ici} />
          <div className={champ} style={{ flex: 1 }}><label htmlFor="o-t">Opportunité</label><input id="o-t" name="title" maxLength={120} required /></div>
          <div className={champ}><label htmlFor="o-e">Étape</label><select id="o-e" name="etape">{etapes.map((e) => <option key={e}>{e}</option>)}</select></div>
          {etabs.length > 1 && <div className={champ}><label htmlFor="o-e2">Établissement</label><select id="o-e2" name="etablissement" defaultValue={etabC}><option value="">Tous</option>{etabs.map((e) => <option key={e.code} value={e.code}>{e.code}</option>)}</select></div>}
          <div className={champ}><label htmlFor="o-m">Montant (€)</label><input id="o-m" name="montant" inputMode="decimal" style={{ width: "6rem" }} /></div>
          <div className={champ}><label htmlFor="o-c">Clôture prévue</label><input id="o-c" type="date" name="closeDate" /></div>
          <button className="btn btn-primary">Créer</button>
        </form>
      )}
      {ouvertes.length > 0 && (
        <table className="list an-liste" style={{ marginTop: ".5rem" }}>
          <thead><tr><th>Échéance</th><th>Tâche à faire</th><th>Pour</th><th /></tr></thead>
          <tbody>{ouvertes.map((t) => <tr key={t.id}><td style={t.dueDate < j ? { color: "#dc2626" } : undefined}>{frDate(t.dueDate)}</td><td>{t.title}</td><td>{t.assigned}</td>
            <td className="num">{ecrire && <form action={terminerTache}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="retour" value={ici} /><button className="btn btn-sm">Terminée</button></form>}</td></tr>)}</tbody>
        </table>
      )}
      <h2>Historique</h2>
      <table className="list an-liste">
        <thead><tr><th>Date</th><th>Type</th><th>Objet</th><th>Détail</th><th className="num">Montant</th></tr></thead>
        <tbody>
          {evts.map((e, i) => (
            <tr key={i}><td>{e.quand.toLocaleDateString("fr-FR", { timeZone: FUSEAU })}</td><td>{e.type}</td><td>{e.href ? <Link href={e.href}>{e.texte}</Link> : e.texte}</td><td>{e.detail}</td><td className="num">{e.montant !== undefined ? euros(e.montant) : ""}</td></tr>
          ))}
          {!evts.length && <tr><td colSpan={5} className="muted">Aucun historique.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
