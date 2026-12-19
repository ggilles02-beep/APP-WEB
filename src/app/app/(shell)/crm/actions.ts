"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, pool, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { codesEtab } from "@/lib/stock-etab";
import { aujourdhui, delaiInactif, delaiProspect, etapesCrm, probaEtape, TYPES_INTERACTION } from "@/lib/crm";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const uuid = (v: string) => (/^[0-9a-f-]{36}$/i.test(v) ? v : "");
const retour = (f: FormData, defaut: string) => { const r = str(f, "retour"); return r.startsWith("/app/crm") ? r : defaut; };
async function ecrivain() {
  const ctx = await requireRight("gestion");
  if (!ctx.ecrire) redirect("/app?refus=1");
  return ctx;
}
async function contactDe(tenantId: string, id: string) {
  const c = id ? await db.query.customers.findFirst({ where: and(eq(schema.customers.id, id), eq(schema.customers.tenantId, tenantId)), columns: { id: true } }) : null;
  return c?.id ?? "";
}

export async function ajouterInteraction(f: FormData) {
  const { tenant, user } = await ecrivain();
  const customerId = await contactDe(tenant.id, uuid(str(f, "customerId")));
  const back = retour(f, "/app/crm/contacts");
  if (!customerId) redirect(back);
  const kind = str(f, "kind") in TYPES_INTERACTION ? str(f, "kind") : "note";
  const subject = str(f, "subject").slice(0, 120), body = str(f, "body").slice(0, 2000);
  if (!subject && !body) redirect(back);
  await db.insert(schema.crmInteractions).values({ tenantId: tenant.id, customerId, kind, subject, body, userName: user.name });
  revalidatePath("/app/crm", "layout");
  redirect(back);
}

export async function creerOpportunite(f: FormData) {
  const { tenant, user } = await ecrivain();
  const customerId = await contactDe(tenant.id, uuid(str(f, "customerId")));
  const back = retour(f, "/app/crm/pipeline");
  const title = str(f, "title").slice(0, 120);
  if (!customerId || !title) redirect(`${back}${back.includes("?") ? "&" : "?"}err=${encodeURIComponent("Client et intitulé obligatoires.")}`);
  const etapes = etapesCrm(tenant.settings);
  const etape = etapes.includes(str(f, "etape")) ? str(f, "etape") : etapes[0];
  const montant = Math.round((parseFloat(str(f, "montant").replace(",", ".")) || 0) * 100);
  const etablissement = codesEtab(str(f, "etablissement"), tenant.settings)[0] ?? "";
  await db.insert(schema.crmOpportunites).values({ tenantId: tenant.id, customerId, title, etape, etablissement, montantCents: montant, probabilite: probaEtape(etapes, etape), closeDate: str(f, "closeDate") || null, owner: str(f, "owner") || user.name, createdBy: user.name });
  revalidatePath("/app/crm", "layout");
  redirect(back);
}

/** Déplace une opportunité vers une étape ; la probabilité suit l'étape (100 gagné, 0 perdu). */
export async function deplacerOpportunite(f: FormData) {
  const { tenant } = await ecrivain();
  const id = uuid(str(f, "id"));
  const etapes = etapesCrm(tenant.settings);
  const etape = str(f, "etape");
  if (id && etapes.includes(etape)) {
    await db.update(schema.crmOpportunites).set({ etape, probabilite: probaEtape(etapes, etape), updatedAt: new Date() }).where(and(eq(schema.crmOpportunites.id, id), eq(schema.crmOpportunites.tenantId, tenant.id)));
  }
  revalidatePath("/app/crm", "layout");
  redirect(retour(f, "/app/crm/pipeline"));
}

export async function supprimerOpportunite(f: FormData) {
  const { tenant } = await ecrivain();
  const id = uuid(str(f, "id"));
  if (id) await db.delete(schema.crmOpportunites).where(and(eq(schema.crmOpportunites.id, id), eq(schema.crmOpportunites.tenantId, tenant.id)));
  revalidatePath("/app/crm", "layout");
  redirect(retour(f, "/app/crm/pipeline"));
}

export async function creerTache(f: FormData) {
  const { tenant, user } = await ecrivain();
  const back = retour(f, "/app/crm/taches");
  const title = str(f, "title").slice(0, 160);
  if (!title) redirect(back);
  const customerId = (await contactDe(tenant.id, uuid(str(f, "customerId")))) || null;
  await db.insert(schema.crmTaches).values({ tenantId: tenant.id, customerId, title, dueDate: str(f, "dueDate") || aujourdhui(), assigned: str(f, "assigned") || user.name, createdBy: user.name });
  revalidatePath("/app/crm", "layout");
  redirect(back);
}

export async function terminerTache(f: FormData) {
  const { tenant } = await ecrivain();
  const id = uuid(str(f, "id"));
  if (id) await db.update(schema.crmTaches).set({ done: true, doneAt: new Date() }).where(and(eq(schema.crmTaches.id, id), eq(schema.crmTaches.tenantId, tenant.id)));
  revalidatePath("/app/crm", "layout");
  redirect(retour(f, "/app/crm/taches"));
}

export type Relance = { customerId: string; nom: string; motif: "inactif" | "prospect"; detail: string };

/** Clients sans achat depuis X jours et prospects sans contact depuis Y jours, sans tâche de relance déjà ouverte. */
export async function relancesACreer(tenantId: string, inactif: number, prospect: number): Promise<Relance[]> {
  const a = await pool.query<{ id: string; name: string; last: Date }>(
    `select c.id, c.name, max(s.created_at) as last from tiers c join sales s on s.customer_id = c.id and s.cancels_sale_id is null
     where c.tenant_id = $1 and c.type = 'client' and c.status = 'client' and not c.closed and c.anonymized_at is null
       and not exists (select 1 from crm_taches t where t.tenant_id = c.tenant_id and t.auto_key = 'inactif:' || c.id::text and not t.done)
     group by c.id, c.name having max(s.created_at) < now() - ($2 || ' days')::interval order by max(s.created_at) asc limit 200`,
    [tenantId, String(inactif)],
  );
  const b = await pool.query<{ id: string; name: string; last: Date }>(
    `select c.id, c.name, greatest(c.created_at, coalesce(max(i.created_at), c.created_at)) as last from tiers c left join crm_interactions i on i.customer_id = c.id
     where c.tenant_id = $1 and c.type = 'client' and c.status = 'prospect' and not c.closed and c.anonymized_at is null
       and not exists (select 1 from crm_taches t where t.tenant_id = c.tenant_id and t.auto_key = 'prospect:' || c.id::text and not t.done)
     group by c.id, c.name, c.created_at having greatest(c.created_at, coalesce(max(i.created_at), c.created_at)) < now() - ($2 || ' days')::interval order by 3 asc limit 200`,
    [tenantId, String(prospect)],
  );
  const jours = (d: Date) => Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  return [
    ...a.rows.map((r) => ({ customerId: r.id, nom: r.name, motif: "inactif" as const, detail: `Dernier achat il y a ${jours(r.last)} jours` })),
    ...b.rows.map((r) => ({ customerId: r.id, nom: r.name, motif: "prospect" as const, detail: `Sans contact depuis ${jours(r.last)} jours` })),
  ];
}

/** Crée les tâches de relance (une seule ouverte par contact et par motif). `un` = un seul contact. */
export async function genererRelances(f: FormData) {
  const { tenant, user } = await ecrivain();
  const un = uuid(str(f, "customerId"));
  const lst = (await relancesACreer(tenant.id, delaiInactif(tenant.settings), delaiProspect(tenant.settings))).filter((r) => !un || (r.customerId === un && r.motif === str(f, "motif")));
  for (const r of lst) {
    await pool.query(
      `insert into crm_taches (tenant_id, customer_id, title, due_date, assigned, auto_key, created_by) values ($1,$2,$3,$4,$5,$6,$7) on conflict do nothing`,
      [tenant.id, r.customerId, r.motif === "inactif" ? `Relancer le client ${r.nom} (${r.detail.toLowerCase()})` : `Relancer le prospect ${r.nom} (${r.detail.toLowerCase()})`, aujourdhui(), user.name, `${r.motif}:${r.customerId}`, user.name],
    );
  }
  revalidatePath("/app/crm", "layout");
  redirect(`${retour(f, "/app/crm/relances")}${(retour(f, "/app/crm/relances")).includes("?") ? "&" : "?"}ok=${lst.length}`);
}

/** Rattache (ou détache) un contact à un établissement : facultatif, le contact reste visible de tous. */
export async function rattacherContact(f: FormData) {
  const { tenant } = await ecrivain();
  const id = await contactDe(tenant.id, uuid(str(f, "customerId")));
  const back = retour(f, "/app/crm/contacts");
  if (!id) redirect(back);
  const code = codesEtab(str(f, "etablissement"), tenant.settings)[0] ?? "";
  await pool.query(
    code ? `update tiers set profile = coalesce(profile,'{}'::jsonb) || jsonb_build_object('etablissement', $3::text) where id = $1 and tenant_id = $2`
         : `update tiers set profile = coalesce(profile,'{}'::jsonb) - 'etablissement' where id = $1 and tenant_id = $2 and $3::text is not null`,
    [id, tenant.id, code]);
  revalidatePath("/app/crm", "layout");
  redirect(back);
}
