"use server";
import { refTicket } from "@/lib/numerotation-caisse";
import { requireUser } from "@/lib/auth";
import { loadTicket, ticketText, journaliserImpressionTicket } from "@/lib/ticket";
import { logEvent } from "@/lib/events";
import { caissesFor } from "@/lib/metiers";
import { misesDe } from "@/lib/tickets-modeles";
import { currentPoste } from "@/lib/poste";
import { reglage } from "@/lib/reglages-caisse";

/** Ticket en texte (imprimante directe ou e-mail). */
export async function ticketTexte(id: string, rang?: number): Promise<{ ok: true; lines: string[]; email: string; number: number; client: boolean; ref: string } | { ok: false; error: string }> {
  const { tenant } = await requireUser();
  const t = await loadTicket(tenant, id, rang);
  if (!t) return { ok: false, error: "Ticket introuvable." };
  const largeur = t.caisse?.peripheriques?.imprimante?.largeur ?? 80;
  return { ok: true, lines: ticketText(tenant, t, largeur === 58 ? 32 : 48), email: t.customer?.email ?? "", number: t.sale.number, client: !!t.customer, ref: refTicket(t.sale) };
}

/** Ouverture du tiroir sans vente : réservée au gérant ou aux vendeurs qui en ont le droit, et journalisée. */
export async function ouvertureTiroir(caisseCode: string): Promise<{ ok: boolean; error?: string }> {
  const { user, tenant, d } = await requireUser();
  if (!d.action("tiroir")) return { ok: false, error: "Tu n'as pas le droit d'ouvrir le tiroir sans vente (Administration > Droits et autorisations)." };
  const c = caissesFor(tenant.settings).find((x) => x.code === caisseCode);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "tiroir", message: `Ouverture manuelle du tiroir-caisse, caisse ${c ? `${c.code} · ${c.label}` : caisseCode}` });
  return { ok: true };
}

/** Journalise une impression du ticket (original puis DUPLICATA) et renvoie son rang. */
export async function journaliserImpression(id: string): Promise<{ ok: true; rang: number } | { ok: false; error: string }> {
  const { tenant, user } = await requireUser();
  const t = await loadTicket(tenant, id);
  if (!t) return { ok: false, error: "Ticket introuvable." };
  if (!t.reimpression) return { ok: false, error: "Réimpression réservée au dernier ticket." };
  return { ok: true, rang: await journaliserImpressionTicket(tenant, user, t.sale) };
}

/** Tous les modèles de ticket (proposés et de l'entreprise) pour la liste de choix de l'aperçu. */
export async function modelesTicket(): Promise<{ id: string; nom: string; fourni: boolean }[]> {
  const { tenant } = await requireUser();
  // Fiche caisse > Ticket de caisse > Modèles autorisés : liste d'identifiants ou de noms séparés par des virgules (vide = tous).
  const poste = await currentPoste(tenant.settings);
  const caisses = caissesFor(tenant.settings);
  const caisse = caisses.find((c) => c.code === poste?.caisseCode) ?? caisses[0];
  const autorises = String(reglage(caisse?.prefs, "ticketAutorises") ?? "").split(/[;,\n]/).map((x) => x.trim().toLowerCase()).filter(Boolean);
  return misesDe(tenant.settings.company).filter((m) => !m.sansPrix && (!autorises.length || autorises.includes(m.id.toLowerCase()) || autorises.includes(m.nom.toLowerCase()))).map((m) => ({ id: m.id, nom: m.nom, fourni: !!m.fourni }));
}
