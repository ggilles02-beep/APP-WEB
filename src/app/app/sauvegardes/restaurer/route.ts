import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { confSauvegarde, lancerSauvegarde, lireFichier, restaurerEspace } from "@/lib/sauvegarde";

const PAGE = "/app/parametres/sauvegardes";
const retour = (req: Request, q: string) => Response.redirect(new URL(`${PAGE}?${q}`, req.url), 303);

/** Restauration depuis un fichier choisi sur le poste (clé USB, disque externe, téléchargement). */
export async function POST(req: Request) {
  const { user, tenant } = await requireUser();
  if (user.role !== "gerant") return new Response("Réservé au gérant", { status: 403 });
  const f = await req.formData();
  if (String(f.get("confirmation") ?? "").trim().toUpperCase() !== "RESTAURER") return retour(req, `err=${encodeURIComponent("Tape RESTAURER pour confirmer.")}`);
  const fichier = f.get("fichier");
  if (!(fichier instanceof File) || !fichier.size) return retour(req, `err=${encodeURIComponent("Choisis un fichier de sauvegarde.")}`);
  try {
    const contenu = lireFichier(Buffer.from(await fichier.arrayBuffer()));
    await lancerSauvegarde(tenant.id, confSauvegarde(tenant.settings.company), "avant-restauration", user.name);
    const n = await restaurerEspace(tenant.id, contenu);
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "restauration", message: `Restauration depuis le fichier ${fichier.name.slice(0, 120)} (sauvegarde du ${contenu.date.slice(0, 16).replace("T", " ")}, ${n} lignes) ; état précédent sauvegardé` });
    return retour(req, "ok=restauree");
  } catch (e) {
    return retour(req, `err=${encodeURIComponent((e as Error).message)}`);
  }
}
