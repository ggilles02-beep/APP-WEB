"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager } from "@/lib/auth";
import { alimenterBaseTest, retirerBaseTest, DEFAUT_BASE_TEST, type OptionsBaseTest } from "@/lib/base-test";

const B = "/app/parametres/base-test";
const borne = (v: FormDataEntryValue | null, def: number, max: number) => { const x = Math.round(Number(String(v ?? "").trim())); return Number.isFinite(x) && String(v ?? "").trim() !== "" ? Math.max(0, Math.min(max, x)) : def; };

export async function alimenter(f: FormData) {
  const { user, tenant } = await requireManager();
  if (tenant.settings.company?.espaceDemo !== true) redirect(`${B}?err=${encodeURIComponent("Base de test réservée aux espaces de démonstration.")}`);
  const D = DEFAUT_BASE_TEST;
  const o: OptionsBaseTest = {
    articles: borne(f.get("articles"), D.articles, 1000), clients: borne(f.get("clients"), D.clients, 200), fournisseurs: borne(f.get("fournisseurs"), D.fournisseurs, 30),
    pieces: borne(f.get("pieces"), D.pieces, 60), tickets: borne(f.get("tickets"), D.tickets, 300), jours: Math.max(1, borne(f.get("jours"), D.jours, 365)),
  };
  let rapport: string[];
  try { rapport = await alimenterBaseTest(tenant, user, o); } catch (e) { redirect(`${B}?err=${encodeURIComponent(e instanceof Error ? e.message : "Erreur")}`); }
  revalidatePath("/app", "layout");
  redirect(`${B}?ok=${encodeURIComponent(rapport.join(" · "))}`);
}

export async function retirer(f: FormData) {
  const { user, tenant } = await requireManager();
  if (tenant.settings.company?.espaceDemo !== true) redirect(`${B}?err=${encodeURIComponent("Base de test réservée aux espaces de démonstration.")}`);
  if (f.get("confirme") !== "on") redirect(`${B}?err=${encodeURIComponent("Coche la confirmation pour retirer les données de test.")}`);
  const rapport = await retirerBaseTest(tenant.id, user);
  revalidatePath("/app", "layout");
  redirect(`${B}?ok=${encodeURIComponent(rapport.join(" · "))}`);
}
