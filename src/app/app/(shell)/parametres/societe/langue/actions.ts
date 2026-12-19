"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { estLangue } from "@/lib/i18n";

const ok = (v: string) => v === "" || v === "auto" || estLangue(v);

/** Langue par défaut de l'espace et langue de chaque utilisateur. */
export async function enregistrerLangues(f: FormData) {
  const { user, tenant } = await requireManager();
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  const espace = String(f.get("langue") ?? "fr");
  s.company.langue = espace !== "" && ok(espace) ? espace : "fr";
  const users = await db.query.users.findMany({ where: eq(schema.users.tenantId, tenant.id), columns: { id: true } });
  const map: Record<string, string> = {};
  for (const u of users) { const v = String(f.get(`u:${u.id}`) ?? ""); if (v && ok(v)) map[u.id] = v; }
  s.company.languesUtilisateurs = map;
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Langues modifiées (espace : ${s.company.langue})` });
  revalidatePath("/app", "layout");
  redirect("/app/parametres/societe/langue?ok=1");
}
