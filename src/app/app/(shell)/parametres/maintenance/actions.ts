"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { motDePasseOk } from "@/lib/reauth";
import { confSauvegarde, lancerSauvegarde } from "@/lib/sauvegarde";
import { epurer, proprietaireId, type ParamsEpuration } from "@/lib/maintenance";

const PAGE = "/app/parametres/maintenance";
const err = (m: string): never => redirect(`${PAGE}?err=${encodeURIComponent(m)}`);

/** Réservé au propriétaire de l'espace (GYL 12 déc.), avec son mot de passe pour toute action. */
async function proprietaire(f: FormData, action: string) {
  const ctx = await requireUser();
  if (ctx.user.role !== "gerant" || (await proprietaireId(ctx.tenant.id)) !== ctx.user.id) redirect("/app?refus=1");
  if (!(await motDePasseOk({ id: ctx.user.id, name: ctx.user.name, tenantId: ctx.tenant.id }, String(f.get("motDePasse") ?? ""), action))) err("Mot de passe incorrect.");
  return ctx;
}

/** Optimisation : statistiques et nettoyage de l'espace des tables (VACUUM, ANALYZE), sans toucher aux données. */
export async function optimiserBase(f: FormData) {
  const { user, tenant } = await proprietaire(f, "optimisation de la base");
  const t0 = Date.now();
  try { await pool.query("VACUUM (ANALYZE)"); } catch (e) { err(`Optimisation impossible : ${(e as Error).message.slice(0, 160)}`); }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "maintenance", message: `Base optimisée (VACUUM, ANALYZE) en ${Math.round((Date.now() - t0) / 100) / 10} s` });
  revalidatePath(PAGE);
  redirect(`${PAGE}?ok=optimisee`);
}

/** Épuration : sauvegarde automatique d'abord, puis suppression des traces anciennes choisies. Jamais de tickets, de clôtures ni de pièces comptables. */
export async function epurerBase(f: FormData) {
  const { user, tenant } = await proprietaire(f, "épuration de la base");
  if (String(f.get("confirmation") ?? "").trim().toUpperCase() !== "EPURER") err("Tape EPURER pour confirmer.");
  const p: ParamsEpuration = { moisJournal: Math.min(120, Math.max(3, Number(f.get("moisJournal")) || 12)), joursRapports: Math.min(3650, Math.max(7, Number(f.get("joursRapports")) || 30)) };
  const quoi = { journal: f.get("journal") === "on", rapports: f.get("rapports") === "on" };
  if (!quoi.journal && !quoi.rapports) err("Coche au moins une épuration.");
  const sv = await lancerSauvegarde(tenant.id, confSauvegarde(tenant.settings.company), "avant-maintenance", user.name);
  if (sv.resultats.length && sv.resultats.every((x) => !x.ok)) err("La sauvegarde automatique a échoué : rien n'a été supprimé.");
  const r = await epurer(tenant.id, p, quoi);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "maintenance", message: `Épuration : ${quoi.journal ? `${r.journal} ligne(s) de journal de plus de ${p.moisJournal} mois` : ""}${quoi.journal && quoi.rapports ? ", " : ""}${quoi.rapports ? `${r.rapports} rapport(s) de plus de ${p.joursRapports} jours` : ""} (sauvegarde ${sv.fichier})` });
  revalidatePath(PAGE);
  redirect(`${PAGE}?ok=epuree&j=${r.journal}&r=${r.rapports}`);
}
