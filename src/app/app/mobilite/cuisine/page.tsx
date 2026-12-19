import { redirect } from "next/navigation";
import { and, asc, eq, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { EcranCuisine } from "./EcranCuisine";

export default async function Cuisine({ searchParams }: { searchParams: Promise<{ poste?: string }> }) {
  const { tenant } = await requireUser();
  if (!tenant.settings.modules.mobilite || tenant.metier !== "restauration") redirect("/app");
  const poste = (await searchParams).poste === "Bar" ? "Bar" : "Cuisine";
  const bons = await db.query.mobiliteBons.findMany({ where: and(eq(schema.mobiliteBons.tenantId, tenant.id), eq(schema.mobiliteBons.poste, poste), ne(schema.mobiliteBons.status, "servi")), orderBy: asc(schema.mobiliteBons.sentAt), limit: 60 });
  return <EcranCuisine poste={poste} bons={bons.map((b) => ({ id: b.id, table: b.tableCode, lines: b.lines, by: b.sentBy, at: b.sentAt.toISOString(), status: b.status }))} />;
}
