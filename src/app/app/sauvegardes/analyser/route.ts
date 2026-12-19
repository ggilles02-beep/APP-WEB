import { createHash } from "node:crypto";
import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { PhraseRequise, confSauvegarde, estChiffre, lire, lireFichier, resume, type ResultatDest } from "@/lib/sauvegarde";

/** Vérification et aperçu d'une sauvegarde avant restauration (fichier envoyé, ou sauvegarde de l'historique). Rien n'est modifié. */
export async function POST(req: Request) {
  const { user, tenant } = await requireUser();
  if (user.role !== "gerant") return Response.json({ ok: false, erreur: "Réservé au gérant" }, { status: 403 });
  const f = await req.formData();
  const phrase = String(f.get("phrase") ?? "");
  let buf: Buffer | null = null, empreinteAttendue = "";
  try {
    const fichier = f.get("fichier");
    if (fichier instanceof File && fichier.size) buf = Buffer.from(await fichier.arrayBuffer());
    else {
      const row = (await pool.query<{ fichier: string; destinations: ResultatDest[]; empreinte: string }>(`select fichier, destinations, empreinte from sauvegardes where id::text = $1 and tenant_id = $2`, [String(f.get("id") ?? ""), tenant.id])).rows[0];
      if (!row) return Response.json({ ok: false, erreur: "Sauvegarde introuvable." });
      const conf = confSauvegarde(tenant.settings.company);
      for (const d of row.destinations.filter((x) => x.ok && !x.supprimee)) { try { buf = await lire(d.dest, tenant.id, conf, row.fichier); break; } catch { /* suivante */ } }
      if (!buf) return Response.json({ ok: false, erreur: "Fichier introuvable sur les destinations (supprimé ou inaccessible)." });
      empreinteAttendue = row.empreinte;
    }
    const empreinte = createHash("sha256").update(buf).digest("hex");
    if (empreinteAttendue && empreinte !== empreinteAttendue) return Response.json({ ok: false, erreur: "Empreinte SHA-256 différente de celle enregistrée : le fichier a été modifié." });
    const chiffree = estChiffre(buf);
    const c = lireFichier(buf, phrase);
    return Response.json({ ok: true, chiffree, empreinte, memeEspace: c.tenantId === tenant.id, ...resume(c) });
  } catch (e) {
    return Response.json({ ok: false, phrase: e instanceof PhraseRequise, erreur: (e as Error).message });
  }
}
