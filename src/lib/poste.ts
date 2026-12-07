import "server-only";
import { cookies } from "next/headers";
import { POSTE_COOKIE, type Poste, type TenantSettings } from "./metiers";

/** Poste de travail de cet appareil (lu dans un cookie posé lors de sa déclaration), s'il est déclaré pour ce commerce. */
export async function currentPoste(settings: TenantSettings): Promise<Poste | null> {
  const id = (await cookies()).get(POSTE_COOKIE)?.value;
  if (!id) return null;
  return settings.postes?.find((p) => p.id === id) ?? null;
}
