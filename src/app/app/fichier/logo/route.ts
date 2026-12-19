import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";

// Logo du commerce (stocké en base, table assets). L'adresse change à chaque nouveau logo (?v=…).
export async function GET() {
  const { tenant } = await requireUser();
  const a = await db.query.assets.findFirst({ where: and(eq(schema.assets.tenantId, tenant.id), eq(schema.assets.kind, "logo")) });
  if (!a) return new Response("Aucun logo", { status: 404 });
  return new Response(new Uint8Array(a.data), {
    headers: { "Content-Type": a.mime, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
  });
}
