import { createHash } from "node:crypto";
import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { motDePasseOk } from "@/lib/reauth";
import { confSauvegarde, lancerSauvegarde, lire, lireFichier, restaurerEspace, type ResultatDest } from "@/lib/sauvegarde";

const PAGE = "/app/parametres/restauration";
const retour = (req: Request, q: string) => Response.redirect(new URL(`${PAGE}?${q}`, req.url), 303);

/** Restauration (fichier envoyé ou sauvegarde de l'historique) : RESTAURER + mot de passe + phrase secrète si chiffrée ; état actuel sauvegardé avant. */
export async function POST(req: Request) {
  const { user, tenant } = await requireUser();
  if (user.role !== "gerant") return new Response("Réservé au gérant", { status: 403 });
  const f = await req.formData();
  if (String(f.get("confirmation") ?? "").trim().toUpperCase() !== "RESTAURER") return retour(req, `err=${encodeURIComponent("Tape RESTAURER pour confirmer.")}`);
  if (!(await motDePasseOk({ id: user.id, name: user.name, tenantId: tenant.id }, String(f.get("motDePasse") ?? ""), "restauration"))) return retour(req, `err=${encodeURIComponent("Mot de passe incorrect.")}`);
  const conf = confSauvegarde(tenant.settings.company);
  let buf: Buffer | null = null, nom = "", id = "";
  try {
    const fichier = f.get("fichier");
    if (fichier instanceof File && fichier.size) { buf = Buffer.from(await fichier.arrayBuffer()); nom = `du fichier ${fichier.name.slice(0, 120)}`; }
    else {
      id = String(f.get("id") ?? "");
      const row = (await pool.query<{ fichier: string; destinations: ResultatDest[]; empreinte: string }>(`select fichier, destinations, empreinte from sauvegardes where id::text = $1 and tenant_id = $2`, [id, tenant.id])).rows[0];
      if (!row) return retour(req, `err=${encodeURIComponent("Sauvegarde introuvable.")}`);
      for (const d of row.destinations.filter((x) => x.ok && !x.supprimee)) { try { buf = await lire(d.dest, tenant.id, conf, row.fichier); break; } catch { /* suivante */ } }
      if (!buf) throw new Error("Fichier introuvable sur les destinations (supprimé ou inaccessible).");
      if (createHash("sha256").update(buf).digest("hex") !== row.empreinte) throw new Error("Empreinte SHA-256 différente de celle enregistrée : le fichier a été modifié, restauration refusée.");
      nom = `de la sauvegarde ${row.fichier}`;
    }
    if (!buf) return retour(req, `err=${encodeURIComponent("Choisis un fichier de sauvegarde.")}`);
    const contenu = lireFichier(buf, String(f.get("phrase") ?? ""));
    // NF525 (C4 de l'audit) : tickets, clôtures et journal sont inaltérables. Si des tickets sont plus récents que la sauvegarde, la restauration les effacerait : refusée.
    const recents = Number((await pool.query<{ n: string }>(`select count(*) n from sales where tenant_id = $1 and created_at > $2`, [tenant.id, contenu.date])).rows[0]?.n ?? 0);
    if (recents > 0) throw new Error(`Restauration refusée : ${recents} ticket(s) sont plus récents que cette sauvegarde (${contenu.date.slice(0, 16).replace("T", " ")}) et seraient effacés. Les tickets de caisse ne peuvent pas être supprimés (NF525).`);
    await lancerSauvegarde(tenant.id, conf, "avant-restauration", user.name);
    const n = await restaurerEspace(tenant.id, contenu);
    if (id) await pool.query(`update sauvegardes set restauree_le = now() where id::text = $1`, [id]);
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "restauration", message: `Restauration ${nom} (sauvegarde du ${contenu.date.slice(0, 16).replace("T", " ")}, ${n} lignes) ; état précédent sauvegardé` });
    return retour(req, "ok=restauree");
  } catch (e) {
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "restauration", message: `Restauration refusée ${nom || "(fichier)"} : ${(e as Error).message}` });
    return retour(req, `err=${encodeURIComponent((e as Error).message)}`);
  }
}
