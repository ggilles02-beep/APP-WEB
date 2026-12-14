import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { enregistrerVenteHorsLigne } from "@/lib/sales-hors-ligne";

// Reçoit un ticket fait hors connexion. Idempotent : le même ticket renvoyé donne la même réponse.
export async function POST(req: Request) {
  const { user, tenant } = await requireUser();
  const r = await enregistrerVenteHorsLigne(tenant.id, user.id, tenant.settings, await req.json().catch(() => null));
  return NextResponse.json(r, { status: r.ok ? 200 : r.code === "sequence" ? 409 : 422 });
}
