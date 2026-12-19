import { FUSEAU } from "@/lib/fuseau";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { and, asc, gte } from "drizzle-orm";
import { dureeReservation, sallesFor, type Reservation } from "@/lib/salle";
import { PlanTablette } from "./PlanTablette";
import { Commerciaux } from "./Commerciaux";

export default async function Mobilite() {
  const { user, tenant } = await requireUser();
  if (!tenant.settings.modules.mobilite || tenant.metier === "services") redirect("/app");
  if (tenant.metier !== "restauration") return <Commerciaux />;
  const open = await db.query.tableTickets.findMany({ where: eq(schema.tableTickets.tenantId, tenant.id) });
  const aujourdhui = new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU });
  const [resas, clients] = await Promise.all([
    db.query.reservationsTables.findMany({ where: and(eq(schema.reservationsTables.tenantId, tenant.id), eq(schema.reservationsTables.status, "prevue"), gte(schema.reservationsTables.day, aujourdhui)), orderBy: [asc(schema.reservationsTables.day), asc(schema.reservationsTables.heure)] }),
    db.query.customers.findMany({ where: eq(schema.customers.tenantId, tenant.id), columns: { id: true, name: true }, orderBy: asc(schema.customers.name), limit: 300 }),
  ]);
  const reservations: Reservation[] = resas.map((r) => ({ id: r.id, table: r.tableCode, day: r.day, heure: r.heure, covers: r.covers, nom: r.nom, tel: r.telephone, customerId: r.customerId, note: r.note }));
  return (
    <PlanTablette
      reservations={reservations}
      clients={clients}
      dureeResa={dureeReservation(tenant.settings)}
      shopName={tenant.name}
      serveur={user.name}
      salles={sallesFor(tenant.settings)}
      occupees={Object.fromEntries(open.map((t) => [t.tableCode, { total: t.totalCents, covers: t.covers, since: t.openedAt.toISOString(), by: t.openedBy, addition: t.extra?.addition === "demandee", n: t.lines.reduce((s, l) => s + l.quantity, 0) }]))}
    />
  );
}
