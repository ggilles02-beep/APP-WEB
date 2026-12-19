"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager } from "@/lib/auth";
import { addMovement } from "@/lib/stock";

export async function saisirMouvement(form: FormData) {
  const { user, tenant } = await requireManager();
  const type = String(form.get("type")) as "entree" | "sortie" | "inventaire";
  if (!["entree", "sortie", "inventaire"].includes(type)) throw new Error("Type inconnu");
  const qty = Number(String(form.get("quantity") ?? "").replace(",", "."));
  const back = String(form.get("back") || "/app/stock/mouvements");
  if (!Number.isFinite(qty) || (type !== "inventaire" && qty <= 0) || qty < 0) {
    redirect(`${back}${back.includes("?") ? "&" : "?"}err=${encodeURIComponent("Quantité invalide")}`);
  }
  const r = await addMovement({
    tenantId: tenant.id,
    userId: user.id,
    productId: String(form.get("productId")),
    type,
    quantity: qty,
    etabDepot: String(form.get("etablissement") ?? "") || undefined,
    note: [type === "sortie" ? String(form.get("reason") ?? "") : "", String(form.get("note") ?? "").trim()].filter(Boolean).join(" — "),
  });
  revalidatePath("/app/stock", "layout");
  redirect(`${back}${back.includes("?") ? "&" : "?"}ok=${encodeURIComponent(`Mouvement enregistré — nouveau stock : ${r.after.toLocaleString("fr-FR")}`)}`);
}
