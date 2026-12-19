import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { soc } from "@/lib/societe";
import type { TenantSettings } from "@/lib/metiers";

/** Délai de paiement (jours) : celui de la fiche du fournisseur s'il existe, sinon celui de « Délais et conservation ». */
export async function delaisFournisseurs(tenantId: string, settings: TenantSettings) {
  const defaut = Math.max(0, Math.round(Number(soc(settings, "delais", "delaiFournisseur")) || 30));
  const rows = await db.query.customers.findMany({ where: and(eq(schema.customers.tenantId, tenantId), eq(schema.customers.type, "fournisseur")), columns: { name: true, profile: true } });
  const propres = new Map<string, number>();
  for (const r of rows) {
    const n = Number(String((r.profile as Record<string, unknown> | null)?.delaiPaiement ?? "").replace(",", "."));
    if (Number.isFinite(n) && String((r.profile as Record<string, unknown>)?.delaiPaiement ?? "").trim() !== "") propres.set(r.name.trim().toLowerCase(), Math.max(0, Math.round(n)));
  }
  return { defaut, de: (nom: string) => propres.get(String(nom ?? "").trim().toLowerCase()) ?? defaut };
}

export const plusJours = (jour: string, n: number) => { const x = new Date(jour + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
