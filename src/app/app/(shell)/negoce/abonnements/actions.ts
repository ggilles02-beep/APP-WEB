"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { PERIODES, estPeriode, premiereEcheance } from "@/lib/abonnements";
import { genererEcheances } from "@/lib/abonnements-serveur";
import { aujourdhui, lireLignes } from "@/lib/negoce-serveur";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const dat = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
const LISTE = "/app/negoce/abonnements";

async function droit() {
  const ctx = await requireUser();
  if (!ctx.ecrire) redirect(`${LISTE}?lecture=1`);
  return ctx;
}
const fin = () => { revalidatePath("/app/negoce", "layout"); };

/** Création ou modification d'un contrat ; les nouveaux prix ne valent que pour les factures à venir. */
export async function enregistrerAbonnement(f: FormData) {
  const { tenant, user } = await droit();
  const id = str(f, "id");
  const customerId = str(f, "customerId");
  const client = customerId ? await db.query.customers.findFirst({ where: and(eq(schema.customers.id, customerId), eq(schema.customers.tenantId, tenant.id)), columns: { id: true, name: true } }) : undefined;
  const lines = await lireLignes(f, tenant.id);
  const back = id ? `${LISTE}/fiche?id=${id}` : `${LISTE}/fiche`;
  if (!client) redirect(`${back}${id ? "&" : "?"}err=client`);
  if (!lines.length) redirect(`${back}${id ? "&" : "?"}err=lignes`);
  const jour = Math.min(28, Math.max(1, Math.round(Number(str(f, "jour"))) || 1));
  const periodicite = estPeriode(str(f, "periodicite")) ? str(f, "periodicite") : "mensuelle";
  const debut = dat(str(f, "dateDebut")) || aujourdhui();
  const dateFin = dat(str(f, "dateFin")) || null;
  const delai = Math.min(180, Math.max(0, Math.round(Number(str(f, "delai"))) || 30));
  const base = { customerId: client.id, customerName: client.name, label: str(f, "label"), lines, periodicite, jour, dateFin, delaiJours: delai, note: str(f, "note"), updatedAt: new Date() };
  if (id) {
    const a = await db.query.abonnements.findFirst({ where: and(eq(schema.abonnements.id, id), eq(schema.abonnements.tenantId, tenant.id)) });
    if (!a) redirect(LISTE);
    const prix = JSON.stringify(a.lines.map((l) => [l.productId, l.qty, l.priceCents, l.remisePct])) !== JSON.stringify(lines.map((l) => [l.productId, l.qty, l.priceCents, l.remisePct]));
    await db.update(schema.abonnements).set(base).where(eq(schema.abonnements.id, id));
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Abonnement ${client.name} modifié${prix ? " (lignes ou prix révisés)" : ""}` });
    fin();
    redirect(`${LISTE}/fiche?id=${id}&ok=1`);
  }
  const [a] = await db.insert(schema.abonnements).values({ tenantId: tenant.id, ...base, dateDebut: debut, prochaine: premiereEcheance(debut, jour), createdBy: user.name }).returning({ id: schema.abonnements.id });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Abonnement créé pour ${client.name} (${PERIODES[periodicite as keyof typeof PERIODES].label.toLowerCase()})` });
  fin();
  redirect(`${LISTE}/fiche?id=${a.id}&ok=1`);
}

/** Suspendre, reprendre ou résilier. À la reprise, les échéances manquées pendant la suspension ne sont pas rattrapées. */
export async function changerStatutAbonnement(f: FormData) {
  const { tenant, user } = await droit();
  const id = str(f, "id"), action = str(f, "action");
  const a = await db.query.abonnements.findFirst({ where: and(eq(schema.abonnements.id, id), eq(schema.abonnements.tenantId, tenant.id)) });
  if (!a) redirect(LISTE);
  const set: Partial<typeof schema.abonnements.$inferInsert> = { updatedAt: new Date() };
  if (action === "suspendre" && a.statut === "actif") set.statut = "suspendu";
  else if (action === "reprendre" && a.statut === "suspendu") {
    set.statut = "actif";
    const mois = PERIODES[estPeriode(a.periodicite) ? a.periodicite : "mensuelle"].mois;
    let p = a.prochaine;
    const j = aujourdhui();
    while (p < j) { const [y, m] = p.split("-").map(Number); const t = y * 12 + (m - 1) + mois; p = `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}-${String(a.jour).padStart(2, "0")}`; }
    set.prochaine = p;
  } else if (action === "resilier" && (a.statut === "actif" || a.statut === "suspendu")) { set.statut = "resilie"; set.dateFin = aujourdhui(); }
  else redirect(`${LISTE}/fiche?id=${id}`);
  await db.update(schema.abonnements).set(set).where(eq(schema.abonnements.id, id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Abonnement ${a.customerName} : ${action}` });
  fin();
  redirect(`${LISTE}/fiche?id=${id}&ok=1`);
}

/** Génère maintenant les factures échues (tous les contrats actifs, ou un seul). */
export async function genererAbonnements(f: FormData) {
  const { tenant, user } = await droit();
  const id = str(f, "id");
  const n = (await genererEcheances(tenant.id, user, aujourdhui(), id || undefined)).length;
  fin();
  redirect(`${id ? `${LISTE}/fiche?id=${id}&` : `${LISTE}?`}gen=${n}`);
}
