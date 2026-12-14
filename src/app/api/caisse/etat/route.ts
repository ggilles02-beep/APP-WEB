import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";

// Dernier numéro et dernière empreinte de la caisse : point de départ de la chaîne hors connexion.
export async function GET(req: Request) {
  const { tenant } = await requireUser();
  const caisse = new URL(req.url).searchParams.get("caisse") ?? "";
  const r = await db.execute(sql`SELECT last_number, last_hash FROM caisse_compteurs WHERE tenant_id = ${tenant.id} AND caisse = ${caisse}`);
  const c = (r.rows ?? r)[0] as { last_number: number; last_hash: string } | undefined;
  const t = c ? null : await db.execute(sql`SELECT last_sale_hash FROM tenants WHERE id = ${tenant.id}`);
  const h = c ? c.last_hash : ((t!.rows ?? t)[0] as { last_sale_hash: string }).last_sale_hash;
  return NextResponse.json({ caisse, number: c?.last_number ?? 0, hash: h, tenantId: tenant.id }, { headers: { "cache-control": "no-store" } });
}
