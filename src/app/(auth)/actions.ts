"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db, schema } from "@/db";
import { createSession, destroySession } from "@/lib/auth";
import { createTenant } from "@/lib/onboarding";
import { METIERS } from "@/lib/metiers";
import { logEvent } from "@/lib/events";

export type FormState = { error?: string } | undefined;

const signupSchema = z.object({
  shopName: z.string().trim().min(2, "Le nom du commerce est trop court"),
  metier: z.enum(Object.keys(METIERS) as [string, ...string[]], { message: "Choisis un métier" }),
  activite: z.string().optional(),
  name: z.string().trim().min(2, "Ton nom est trop court"),
  email: z.email("Adresse e-mail invalide"),
  password: z.string().min(8, "Le mot de passe doit faire au moins 8 caractères"),
});

export async function signup(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = signupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const data = parsed.data;

  const existing = await db.query.users.findFirst({ where: eq(schema.users.email, data.email.toLowerCase()) });
  if (existing) return { error: "Un compte existe déjà avec cette adresse e-mail" };

  const { tenant, user } = await createTenant({ ...data, withDemo: form.get("demo") === "on" });
  await createSession(user.id, tenant.id);
  redirect("/app");
}

export async function login(_prev: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").toLowerCase().trim();
  const password = String(form.get("password") ?? "");
  const user = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) {
    return { error: "E-mail ou mot de passe incorrect" };
  }
  await createSession(user.id, user.tenantId);
  await logEvent({ tenantId: user.tenantId, userId: user.id, userName: user.name, type: "connexion", message: "Connexion" });
  // Page demandée après connexion (ex. /app/caisse pour le raccourci « Caisse » de l'installation Windows) : seulement une page de l'appli.
  const suite = String(form.get("suite") ?? "");
  redirect(/^\/app(\/[\w\-\/]*)?$/.test(suite) ? suite : "/app");
}

export async function logout() {
  await destroySession();
  redirect("/connexion");
}
