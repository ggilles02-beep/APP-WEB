"use server";
import { requireManager } from "@/lib/auth";
import { marquerLotsImprimes } from "@/lib/etiquettes-file";

/** Lots d'étiquettes de réception imprimés : ils sortent de la liste « Étiquettes des réceptions ». */
export async function marquerImprimes(receptions: number[]) {
  const { tenant } = await requireManager();
  await marquerLotsImprimes(tenant.id, receptions.filter((n) => Number.isInteger(n) && n > 0).slice(0, 200));
}
