import "server-only";
import { cookies } from "next/headers";
import { POSTE_COOKIE, caissesFor, type Poste, type TenantSettings } from "./metiers";

/** Poste de travail de cet appareil (lu dans un cookie posé lors de sa déclaration), s'il est déclaré pour ce commerce. */
export async function currentPoste(settings: TenantSettings): Promise<Poste | null> {
  const id = (await cookies()).get(POSTE_COOKIE)?.value;
  if (!id) return null;
  return settings.postes?.find((p) => p.id === id) ?? null;
}

/** Front office : cet appareil est un poste lié à une caisse existante (GYL 11 déc. : Encaissement + Paramètres seulement). */
export async function estFrontOffice(settings: TenantSettings): Promise<boolean> {
  const p = await currentPoste(settings);
  return !!p?.caisseCode && caissesFor(settings).some((c) => c.code === p.caisseCode);
}
