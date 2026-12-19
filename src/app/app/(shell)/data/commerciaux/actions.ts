"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";

/** Enregistre un commercial (vendeur) et son éventuel utilisateur rattaché. Jamais de suppression : on désactive. */
export async function saveCommercial(f: FormData): Promise<void> {
  const { user, tenant } = await requireManager();
  const g = (k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);
  const id = g("id", 40);
  const name = g("name", 60);
  if (!name) redirect(`/app/data/commerciaux/fiche${id ? `?id=${id}&` : "?"}err=nom`);
  const code = g("code", 10).toUpperCase();
  const active = id ? f.get("active") === "on" : true;
  const userId = g("userId", 40);
  const avant = id ? await db.query.vendeurs.findFirst({ where: and(eq(schema.vendeurs.id, id), eq(schema.vendeurs.tenantId, tenant.id)) }) : undefined;
  let userOk: string | null = null;
  if (userId) {
    const u = await db.query.users.findFirst({ where: and(eq(schema.users.id, userId), eq(schema.users.tenantId, tenant.id)) });
    const pris = u ? await db.query.vendeurs.findFirst({ where: and(eq(schema.vendeurs.tenantId, tenant.id), eq(schema.vendeurs.userId, u.id)) }) : null;
    if (u && (!pris || pris.id === id)) userOk = u.id;
  }
  if (avant) {
    await db.update(schema.vendeurs).set({ name, code, active, userId: userOk }).where(eq(schema.vendeurs.id, avant.id));
  } else {
    await db.insert(schema.vendeurs).values({ tenantId: tenant.id, name, code, active: true, userId: userOk });
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "equipe", message: `Commercial ${avant ? "modifié" : "créé"} : ${name}` });
  revalidatePath("/app", "layout");
  redirect("/app/data/commerciaux");
}
