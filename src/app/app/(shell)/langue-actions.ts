"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { estLangue } from "@/lib/i18n";

/** Langue choisie par l'utilisateur pour lui-même (menu en bas à gauche). "" = langue de l'espace, "auto" = navigateur. */
export async function setLangue(f: FormData) {
  const { user, tenant } = await requireUser();
  const v = String(f.get("langue") ?? "");
  if (v !== "" && v !== "auto" && !estLangue(v)) return;
  const fresh = await db.query.tenants.findFirst({ where: eq(schema.tenants.id, tenant.id) });
  if (!fresh) return;
  const s = structuredClone(fresh.settings);
  s.company ??= {};
  const map = { ...(s.company.languesUtilisateurs ?? {}) } as Record<string, string>;
  if (v) map[user.id] = v;
  else delete map[user.id];
  s.company.languesUtilisateurs = map;
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  revalidatePath("/app", "layout");
}
