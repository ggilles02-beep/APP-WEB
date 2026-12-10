"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { deviseTenue, devisesReglees, historiqueTaux, toutesDevises, type DeviseReglee, type HistoTaux } from "@/lib/devises";

/** Paramètres › Caisses › Devises : devises utilisées et acceptées en caisse. */
export async function enregistrerDevises(f: FormData) {
  const { user, tenant, ecrire } = await requireManager();
  if (!ecrire) redirect("/app/parametres/devises?lecture=1");
  const avant = devisesReglees(tenant.settings);
  const tenue = deviseTenue(tenant.settings);
  const actives = new Set(f.getAll("active").map(String));
  const caisse = new Set(f.getAll("caisse").map(String));
  const r: Record<string, DeviseReglee> = {};
  for (const d of toutesDevises()) {
    const a = actives.has(d.code) || d.code === tenue;
    if (!a && !avant[d.code]?.taux) continue;
    // Le taux déjà saisi est gardé même si la devise est désactivée.
    r[d.code] = { ...avant[d.code], active: a, caisse: a && caisse.has(d.code) };
  }
  const s = structuredClone(tenant.settings);
  s.company = { ...(s.company ?? {}), devises: r };
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Paramètres modifiés : Devises (${Object.values(r).filter((x) => x.active).length} actives)` });
  revalidatePath("/app", "layout");
  redirect("/app/parametres/devises?ok=1");
}

/** Paramètres › Caisses › Taux de devises : seul un taux changé est daté et ajouté à l'historique. */
export async function enregistrerTaux(f: FormData) {
  const { user, tenant, ecrire } = await requireManager();
  if (!ecrire) redirect("/app/parametres/devises/taux?lecture=1");
  const r = structuredClone(devisesReglees(tenant.settings));
  const histo = historiqueTaux(tenant.settings);
  const le = new Date().toISOString();
  const changes: string[] = [];
  for (const [k, v] of f.entries()) {
    if (!k.startsWith("taux_")) continue;
    const code = k.slice(5);
    if (!r[code]) continue;
    const brut = String(v).trim().replace(/\s/g, "").replace(",", ".");
    if (!brut) continue;
    const t = Number(brut);
    if (!Number.isFinite(t) || t <= 0 || t > 1e9) redirect(`/app/parametres/devises/taux?err=${encodeURIComponent(`Taux invalide pour ${code}`)}`);
    const taux = Math.round(t * 1e6) / 1e6;
    if (r[code].taux === taux) continue;
    r[code] = { ...r[code], taux, majLe: le, majPar: user.name };
    histo.unshift({ code, taux, le, par: user.name } satisfies HistoTaux);
    changes.push(`${code} ${String(taux).replace(".", ",")}`);
  }
  if (changes.length) {
    const s = structuredClone(tenant.settings);
    s.company = { ...(s.company ?? {}), devises: r, devisesHistorique: histo.slice(0, 500) };
    await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Taux de devises modifiés : ${changes.join(", ")}` });
    revalidatePath("/app", "layout");
  }
  redirect(`/app/parametres/devises/taux?ok=${changes.length}`);
}
