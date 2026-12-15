import Link from "next/link";
import { pool } from "@/db";
import { db, schema } from "@/db";
import { and, asc, eq } from "drizzle-orm";
import { requireRight } from "@/lib/auth";
import { aujourdhui, frDate } from "@/lib/crm";
import { creerTache, terminerTache } from "../actions";

const VUES: Record<string, string> = { ouvertes: "À faire", retard: "En retard", jour: "Aujourd'hui", avenir: "À venir", faites: "Faites" };
/** Tâches et rappels : par vue (à faire, retard, aujourd'hui, à venir, faites) et par personne. */
export default async function Taches({ searchParams }: { searchParams: Promise<{ vue?: string; pour?: string }> }) {
  const { tenant, ecrire, user } = await requireRight("gestion");
  const sp = await searchParams;
  const vue = sp.vue && sp.vue in VUES ? sp.vue : "ouvertes", pour = sp.pour ?? "";
  const j = aujourdhui();
  const cond = { ouvertes: "not t.done", retard: "not t.done and t.due_date < $2", jour: "not t.done and t.due_date = $2", avenir: "not t.done and t.due_date > $2", faites: "t.done" }[vue];
  const [r, compt, clients, staff] = await Promise.all([
    pool.query<{ id: string; title: string; due_date: string; assigned: string; done: boolean; cid: string | null; client: string | null }>(
      `select t.id, t.title, t.due_date, t.assigned, t.done, c.id as cid, c.name as client from crm_taches t left join tiers c on c.id = t.customer_id
       where t.tenant_id = $1 and ${cond} and $2::text is not null and ($3 = '' or t.assigned = $3) order by ${vue === "faites" ? "t.done_at desc" : "t.due_date asc"} limit 300`, [tenant.id, j, pour]),
    pool.query<{ retard: number; jour: number; avenir: number; ouvertes: number }>(
      `select count(*) filter (where not done and due_date < $2)::int as retard, count(*) filter (where not done and due_date = $2)::int as jour,
              count(*) filter (where not done and due_date > $2)::int as avenir, count(*) filter (where not done)::int as ouvertes
       from crm_taches where tenant_id = $1 and ($3 = '' or assigned = $3)`, [tenant.id, j, pour]),
    db.query.customers.findMany({ where: and(eq(schema.customers.tenantId, tenant.id), eq(schema.customers.type, "client"), eq(schema.customers.closed, false)), columns: { id: true, name: true }, orderBy: asc(schema.customers.name), limit: 1000 }),
    db.query.users.findMany({ where: and(eq(schema.users.tenantId, tenant.id), eq(schema.users.active, true)), columns: { name: true } }),
  ]);
  const n = compt.rows[0];
  const ici = `/app/crm/taches?vue=${vue}${pour ? `&pour=${encodeURIComponent(pour)}` : ""}`;
  return (
    <>
      <h1>Tâches et rappels</h1>
      {/* Une seule ligne : filtres d'affichage puis création d'une tâche. */}
      <div className="card row filtres-1l crm-barre" style={{ alignItems: "flex-end", marginBottom: ".4rem", width: "fit-content", maxWidth: "100%" }}>
        <form data-filtres style={{ display: "contents" }}>
          <div className="field"><label htmlFor="v-v">Vue</label>
            <select id="v-v" name="vue" defaultValue={vue}>{Object.entries(VUES).map(([k, v]) => <option key={k} value={k}>{v}{k !== "faites" ? ` (${n[k as "ouvertes"]})` : ""}</option>)}</select></div>
          <div className="field"><label htmlFor="v-p">Pour</label><select id="v-p" name="pour" defaultValue={pour}><option value="">Tous</option>{staff.map((s) => <option key={s.name}>{s.name}</option>)}</select></div>
        </form>
        {ecrire && (
          <form action={creerTache} style={{ display: "contents" }}>
            <input type="hidden" name="retour" value={ici} />
            <span className="crm-sep" aria-hidden="true" />
            <div className="field" style={{ flex: 1, minWidth: "10rem" }}><label htmlFor="t-t">Nouvelle tâche</label><input id="t-t" name="title" maxLength={160} required /></div>
            <div className="field"><label htmlFor="t-c">Contact</label><select id="t-c" name="customerId"><option value="">—</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div className="field"><label htmlFor="t-d">Pour le</label><input id="t-d" type="date" name="dueDate" defaultValue={j} /></div>
            <div className="field"><label htmlFor="t-a">Assignée à</label><select id="t-a" name="assigned" defaultValue={user.name}>{staff.map((s) => <option key={s.name}>{s.name}</option>)}</select></div>
            <button className="btn btn-primary">Ajouter</button>
          </form>
        )}
      </div>
      <table className="list an-liste">
        <thead><tr><th>Échéance</th><th>Tâche</th><th>Contact</th><th>Pour</th><th /></tr></thead>
        <tbody>
          {r.rows.map((t) => (
            <tr key={t.id}>
              <td style={!t.done && t.due_date < j ? { color: "#dc2626", fontWeight: 600 } : undefined}>{frDate(t.due_date)}</td><td>{t.title}</td>
              <td>{t.cid ? <Link href={`/app/crm/contact?id=${t.cid}`}>{t.client}</Link> : "—"}</td><td>{t.assigned}</td>
              <td className="num">{ecrire && !t.done && <form action={terminerTache}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="retour" value={ici} /><button className="btn btn-sm">Terminée</button></form>}</td>
            </tr>
          ))}
          {!r.rows.length && <tr><td colSpan={5} className="muted">Aucune tâche.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
