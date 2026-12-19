import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { sallesFor } from "@/lib/salle";
import { PlanTablette } from "./PlanTablette";
import { Commerciaux } from "./Commerciaux";

export default async function Mobilite() {
  const { user, tenant } = await requireUser();
  if (!tenant.settings.modules.mobilite || tenant.metier === "services") redirect("/app");
  if (tenant.metier !== "restauration") return <Commerciaux />;
  const open = await db.query.tableTickets.findMany({ where: eq(schema.tableTickets.tenantId, tenant.id) });
  return (
    <PlanTablette
      shopName={tenant.name}
      serveur={user.name}
      salles={sallesFor(tenant.settings)}
      occupees={Object.fromEntries(open.map((t) => [t.tableCode, { total: t.totalCents, covers: t.covers, since: t.openedAt.toISOString(), by: t.openedBy, addition: t.extra?.addition === "demandee", n: t.lines.reduce((s, l) => s + l.quantity, 0) }]))}
    />
  );
}
