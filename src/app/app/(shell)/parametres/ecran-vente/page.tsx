import { redirect } from "next/navigation";
import { requireManager } from "@/lib/auth";
import { caissesFor } from "@/lib/metiers";

/** Ancienne page : l'écran de caisse se règle maintenant dans la fiche de chaque caisse (onglet « Écran de caisse »). */
export default async function EcranVente({ searchParams }: { searchParams: Promise<{ caisse?: string }> }) {
  const { tenant } = await requireManager();
  const { caisse } = await searchParams;
  const list = caissesFor(tenant.settings);
  const c = list.find((x) => x.code === caisse) ?? list[0];
  redirect(c ? `/app/parametres/caisses/fiche?code=${encodeURIComponent(c.code)}&onglet=ecran` : "/app/parametres/caisses");
}
