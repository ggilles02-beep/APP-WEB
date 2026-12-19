import "server-only";
import { headers } from "next/headers";
import { langueDe, type Langue } from "./i18n";
import type { TenantSettings } from "./metiers";

/** Langue de l'utilisateur connecté pour cette requête. */
export async function langueRequete(userId: string, s: TenantSettings): Promise<Langue> {
  return langueDe(userId, s, (await headers()).get("accept-language"));
}
