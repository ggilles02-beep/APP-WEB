import { createHash } from "node:crypto";
import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { exporterEspace, nomFichier } from "@/lib/sauvegarde";

/** Nouvelle sauvegarde envoyée au navigateur : téléchargement, ou écriture dans un dossier du poste (disque externe). */
export async function GET(req: Request) {
  const { user, tenant } = await requireUser();
  if (user.role !== "gerant") return new Response("Réservé au gérant", { status: 403 });
  const poste = new URL(req.url).searchParams.get("poste") === "1";
  const { buf, contenu } = await exporterEspace(tenant.id);
  const fichier = nomFichier(contenu.nom);
  const dest = poste ? "poste" : "telechargement";
  await pool.query(`insert into sauvegardes (tenant_id, origine, fichier, taille, empreinte, destinations, user_name) values ($1,$2,$3,$4,$5,$6,$7)`,
    [tenant.id, new URL(req.url).searchParams.get("auto") === "1" ? "auto" : "manuelle", fichier, buf.length, createHash("sha256").update(buf).digest("hex"), JSON.stringify([{ dest, ok: true }]), user.name]);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "sauvegarde", message: `Sauvegarde ${fichier} ${poste ? "écrite sur le poste" : "téléchargée"}` });
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/gzip", "Content-Disposition": `attachment; filename="${fichier}"`, "X-Fichier": fichier } });
}
