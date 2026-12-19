"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";

/** Préférence de l'utilisateur sur cet appareil : affichage compact ou aéré des rubriques. */
export async function setAffichage(f: FormData) {
  const v = f.get("mode") === "normal" ? "normal" : "compact";
  (await cookies()).set("affichage", v, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/app", "layout");
}
