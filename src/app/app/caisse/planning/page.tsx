import { FUSEAU } from "@/lib/fuseau";
import { redirect } from "next/navigation";
import { and, asc, eq, gte, isNull, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { dureeOf, planningFor } from "@/lib/salle";
import { Planning } from "./Planning";

const iso = (d: Date) => d.toISOString().slice(0, 10);

export default async function PlanningPage({ searchParams }: { searchParams: Promise<{ jour?: string; vue?: string; p?: string; ok?: string; err?: string }> }) {
  const { user, tenant } = await requireUser();
  const s = tenant.settings;
  if (!s.modules.planning) redirect("/app/caisse");
  const sp = await searchParams;
  const jour = /^\d{4}-\d{2}-\d{2}$/.test(sp.jour ?? "") ? sp.jour! : new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU });
  const vue = sp.vue === "semaine" ? "semaine" : "jour";
  const d = new Date(jour + "T12:00:00Z");
  const lundi = new Date(d); lundi.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  const dimanche = new Date(lundi); dimanche.setUTCDate(lundi.getUTCDate() + 6);
  const [from, to] = vue === "semaine" ? [iso(lundi), iso(dimanche)] : [jour, jour];
  const [rdvs, staff, prods, customers] = await Promise.all([
    db.query.appointments.findMany({ where: and(eq(schema.appointments.tenantId, tenant.id), gte(schema.appointments.day, from), lte(schema.appointments.day, to)), orderBy: [asc(schema.appointments.day), asc(schema.appointments.start)] }),
    db.query.users.findMany({ where: and(eq(schema.users.tenantId, tenant.id), eq(schema.users.active, true)), orderBy: asc(schema.users.name) }),
    db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), eq(schema.products.active, true)), orderBy: asc(schema.products.name) }),
    s.modules.clients ? db.query.customers.findMany({ where: and(eq(schema.customers.tenantId, tenant.id), eq(schema.customers.type, "client"), isNull(schema.customers.anonymizedAt), eq(schema.customers.closed, false)), orderBy: asc(schema.customers.name) }) : Promise.resolve([]),
  ]);
  const parents = new Set(prods.map((p) => p.parentId).filter(Boolean));
  const vendables = prods.filter((p) => !parents.has(p.id));
  const prestations = vendables.filter((p) => p.type === "prestation");
  return (
    <Planning
      shopName={tenant.name}
      jour={jour}
      vue={vue}
      week={Array.from({ length: 7 }, (_, i) => { const x = new Date(lundi); x.setUTCDate(lundi.getUTCDate() + i); return iso(x); })}
      conf={planningFor(s)}
      filtre={sp.p ?? ""}
      ok={!!sp.ok}
      err={sp.err ?? ""}
      me={user.name}
      prestataires={staff.map((u) => u.name)}
      prestations={(prestations.length ? prestations : vendables).map((p) => ({ id: p.id, name: p.name, price: p.priceCents, duree: dureeOf(p) }))}
      customers={customers.map((c) => ({ id: c.id, name: c.name, phone: c.phone }))}
      rdvs={rdvs.map((r) => ({ id: r.id, day: r.day, start: r.start, duration: r.durationMin, prestataire: r.prestataire, customerId: r.customerId, customerName: r.customerName, productId: r.productId, prestation: r.prestation, status: r.status, note: r.note }))}
    />
  );
}
