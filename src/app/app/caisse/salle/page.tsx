import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { sallesFor } from "@/lib/salle";
import { SallePlan } from "./SallePlan";

export default async function PlanDeSalle() {
  const { user, tenant, d } = await requireUser();
  if (!tenant.settings.modules.salle) redirect("/app/caisse");
  const open = await db.query.tableTickets.findMany({ where: eq(schema.tableTickets.tenantId, tenant.id) });
  return (
    <SallePlan
      shopName={tenant.name}
      isManager={d.action("choixCaisse")}
      salles={sallesFor(tenant.settings)}
      occupees={Object.fromEntries(open.map((t) => [t.tableCode, { total: t.totalCents, covers: t.covers, since: t.openedAt.toISOString(), by: t.openedBy, n: t.lines.reduce((s, l) => s + l.quantity, 0) }]))}
    />
  );
}
