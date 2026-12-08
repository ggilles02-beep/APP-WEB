"use server";
import { requireUser } from "@/lib/auth";
import { loadTicket, ticketText } from "@/lib/ticket";
import { logEvent } from "@/lib/events";
import { aLeDroit } from "@/lib/societe";
import { caissesFor } from "@/lib/metiers";

/** Ticket en texte (imprimante directe ou e-mail). */
export async function ticketTexte(id: string): Promise<{ ok: true; lines: string[]; email: string; number: number } | { ok: false; error: string }> {
  const { tenant } = await requireUser();
  const t = await loadTicket(tenant, id);
  if (!t) return { ok: false, error: "Ticket introuvable." };
  const largeur = t.caisse?.peripheriques?.imprimante?.largeur ?? 80;
  return { ok: true, lines: ticketText(tenant, t, largeur === 58 ? 32 : 48), email: t.customer?.email ?? "", number: t.sale.number };
}

/** Ouverture du tiroir sans vente : réservée au gérant ou aux vendeurs qui en ont le droit, et journalisée. */
export async function ouvertureTiroir(caisseCode: string): Promise<{ ok: boolean; error?: string }> {
  const { user, tenant } = await requireUser();
  if (!aLeDroit(user.role, tenant.settings, "tiroir")) return { ok: false, error: "Tu n'as pas le droit d'ouvrir le tiroir sans vente (Paramètres société > Utilisateurs et droits)." };
  const c = caissesFor(tenant.settings).find((x) => x.code === caisseCode);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "tiroir", message: `Ouverture manuelle du tiroir-caisse, caisse ${c ? `${c.code} · ${c.label}` : caisseCode}` });
  return { ok: true };
}
