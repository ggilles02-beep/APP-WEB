"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { caissesFor, optionsCaisse } from "@/lib/metiers";
import { currentPoste } from "@/lib/poste";
import { enregistrerRetour } from "@/lib/retours";

const num = (v: unknown) => { const x = Number(String(v ?? "").replace(",", ".").trim()); return Number.isFinite(x) ? x : 0; };

export async function rendreArticles(f: FormData) {
  const { user, tenant, d } = await requireUser();
  const poste = await currentPoste(tenant.settings);
  const caisse = caissesFor(tenant.settings).find((c) => c.code === poste?.caisseCode && !c.unavailable) ?? caissesFor(tenant.settings).find((c) => !c.unavailable);
  const O = optionsCaisse(caisse);
  const mode = O.retours.mode === "libre" ? "libre" : "controle";
  const saleSaisie = String(f.get("ticket") ?? "");
  const retour = (q: string) => redirect(`/app/caisse/retour?${q}`);
  if (mode === "libre" && !d.action("retourSansControle")) retour(`err=${encodeURIComponent("Tu n'as pas le droit de faire un retour sans contrôle du ticket.")}`);
  const lignes = mode === "controle"
    ? f.getAll("ligne").map(String).map((id) => ({ id, qty: num(f.get(`qty_${id}`)) })).filter((l) => l.qty > 0)
    : f.getAll("article").map(String).map((id, i) => ({ id, qty: num(f.getAll("qte")[i]) })).filter((l) => l.id && l.qty > 0);
  const especes = String(f.get("remboursement") ?? "bon") === "especes";
  if (especes && !d.gerant && !d.action("retourEspeces")) retour(`err=${encodeURIComponent("Tu n'as pas le droit de rembourser un retour en espèces.")}`);
  let res;
  try {
    res = await enregistrerRetour({ tenantId: tenant.id, user, mode, delaiJours: O.retours.delaiJours, saleSaisie, motif: String(f.get("motif") ?? ""), lignes, remboursement: especes ? "especes" : "bon", caisseCode: caisse?.code });
  } catch (e) {
    retour(`${mode === "controle" ? `ticket=${encodeURIComponent(saleSaisie)}&` : ""}err=${encodeURIComponent((e as Error).message)}`);
  }
  revalidatePath("/app", "layout");
  if (res!.especes) retour(`ok=${encodeURIComponent(`Retour ${res!.ref} enregistré : ${(res!.total / 100).toFixed(2).replace(".", ",")} € remboursés en espèces (sortie du tiroir).`)}`);
  retour(`ok=${encodeURIComponent(`Retour ${res!.ref} enregistré : bon d'avoir ${res!.code} de ${(res!.total / 100).toFixed(2).replace(".", ",")} €, valable jusqu'au ${res!.expire.split("-").reverse().join("/")}.`)}`);
}
