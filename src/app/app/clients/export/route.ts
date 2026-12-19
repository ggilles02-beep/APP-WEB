import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";

// RGPD — droit d'accès / portabilité : toutes les données d'un client en JSON.
export async function GET(req: Request) {
  const { tenant } = await requireUser();
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Introuvable", { status: 404 });
  const c = await db.query.customers.findFirst({ where: and(eq(schema.customers.id, id), eq(schema.customers.tenantId, tenant.id), eq(schema.customers.type, "client")) });
  if (!c) return new Response("Introuvable", { status: 404 });
  const sales = await db.query.sales.findMany({ where: and(eq(schema.sales.customerId, id), eq(schema.sales.tenantId, tenant.id)) });
  const data = {
    commerce: tenant.name,
    exporteLe: new Date().toISOString(),
    client: {
      nom: c.name, email: c.email, telephone: c.phone, notes: c.notes, type: c.status, carteFidelite: c.loyaltyCard,
      pointsFidelite: c.loyaltyPoints, champs: c.attributes, consentementCommercial: c.marketingConsent,
      consentementLe: c.marketingConsentAt, creeLe: c.createdAt,
    },
    achats: sales.map((s) => ({ ticket: s.number, date: s.createdAt, montant: s.totalCents / 100 })),
  };
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="donnees_client_${id.slice(0, 8)}.json"`,
    },
  });
}
