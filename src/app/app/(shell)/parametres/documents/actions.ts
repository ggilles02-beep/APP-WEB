"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { configPropre, modelesDe, natureDoc, reglagesDocs, type DocsReglages, type NatureDoc } from "@/lib/documents";

const BASE = "/app/parametres/documents";
const nouvelId = () => `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function sauver(tenant: { id: string; settings: Record<string, unknown> & { company?: Record<string, unknown> } }, r: DocsReglages) {
  const s = structuredClone(tenant.settings);
  s.company = { ...(s.company ?? {}), documents: r };
  await db.update(schema.tenants).set({ settings: s as never }).where(eq(schema.tenants.id, tenant.id));
  revalidatePath("/app", "layout");
}

/** Enregistre un modèle. Un modèle fourni n'est jamais modifié : on en crée une copie personnalisée. */
export async function enregistrerModele(f: FormData) {
  const { user, tenant } = await requireManager();
  const nature = String(f.get("nature") ?? "") as NatureDoc;
  if (!natureDoc(nature)) redirect(BASE);
  const r = reglagesDocs(tenant.settings.company);
  let config;
  try { config = configPropre(nature, JSON.parse(String(f.get("config") ?? "{}"))); } catch { redirect(`${BASE}?err=config`); }
  const nom = String(f.get("nom") ?? "").trim().slice(0, 60) || "Mon modèle";
  let id = String(f.get("id") ?? "");
  const existant = r.modeles.find((m) => m.id === id);
  if (existant) Object.assign(existant, { nom, config });
  else { id = nouvelId(); r.modeles.push({ id, nature, nom, config }); }
  if (f.get("defaut") === "on") r.defauts[nature] = id;
  await sauver(tenant, r);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Modèle de document « ${nom} » (${natureDoc(nature)!.label}) enregistré` });
  redirect(`${BASE}/modele?id=${id}&nature=${nature}&ok=1`);
}

export async function actionModele(f: FormData) {
  const { user, tenant } = await requireManager();
  const nature = String(f.get("nature") ?? "") as NatureDoc;
  const id = String(f.get("id") ?? "");
  const op = String(f.get("op") ?? "");
  if (!natureDoc(nature)) redirect(BASE);
  const r = reglagesDocs(tenant.settings.company);
  const m = modelesDe(r, nature).find((x) => x.id === id);
  if (!m) redirect(`${BASE}?nature=${nature}`);
  if (op === "defaut") r.defauts[nature] = id;
  else if (op === "dupliquer") {
    const copie = { id: nouvelId(), nature, nom: `${m.nom} (copie)`, config: structuredClone(m.config) };
    r.modeles.push(copie);
    await sauver(tenant, r);
    redirect(`${BASE}/modele?id=${copie.id}&nature=${nature}`);
  } else if (op === "supprimer" && !m.fourni) {
    r.modeles = r.modeles.filter((x) => x.id !== id);
    if (r.defauts[nature] === id) delete r.defauts[nature];
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Modèle de document « ${m.nom} » supprimé` });
  }
  await sauver(tenant, r);
  redirect(`${BASE}?nature=${nature}&ok=1`);
}

/** Frais et taxes du pied par nature de document (GYL 9 déc.) : zones actives, mode de calcul, TVA, prix de revient. */
export async function enregistrerTaxes(f: FormData) {
  const { user, tenant } = await requireManager();
  const nature = String(f.get("nature") ?? "") as NatureDoc;
  if (!natureDoc(nature)) redirect(BASE);
  const conf: Record<string, unknown> = {};
  for (const cle of ["port", "frais", "taxes", "eco"]) {
    const tva = Math.round(Number(f.get(`${cle}_tva`) ?? 2000));
    conf[cle] = {
      actif: f.get(`${cle}_actif`) === "on", mode: f.get(`${cle}_mode`) === "pourcent" ? "pourcent" : "montant",
      tva: Number.isFinite(tva) ? tva : 2000, revient: f.get(`${cle}_revient`) === "on", ...(cle === "eco" ? { ligne: f.get("eco_ligne") === "on" } : {}),
    };
  }
  const s = structuredClone(tenant.settings) as Record<string, unknown> & { company?: Record<string, unknown> };
  const tp = { ...((s.company?.taxesPieces as Record<string, unknown>) ?? {}), [nature]: conf };
  s.company = { ...(s.company ?? {}), taxesPieces: tp };
  await db.update(schema.tenants).set({ settings: s as never }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Frais et taxes du pied : ${natureDoc(nature)!.label}` });
  revalidatePath("/app", "layout");
  redirect(`${BASE}?nature=${nature}&taxes=1`);
}
