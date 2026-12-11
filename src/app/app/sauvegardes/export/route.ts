import { createHash } from "node:crypto";
import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { motDePasseOk } from "@/lib/reauth";
import { confSauvegarde, emballer, exporterEspace, nomFichier } from "@/lib/sauvegarde";

type Ctx = Awaited<ReturnType<typeof requireUser>>;
async function envoyer({ user, tenant }: Ctx, poste: boolean, auto: boolean) {
  const conf = confSauvegarde(tenant.settings.company);
  const ex = await exporterEspace(tenant.id);
  const { buf, chiffree } = emballer(ex.buf, conf);
  const fichier = nomFichier(ex.contenu.nom, new Date(), chiffree);
  await pool.query(`insert into sauvegardes (tenant_id, origine, fichier, taille, empreinte, destinations, user_name, chiffree) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [tenant.id, auto ? "auto" : "manuelle", fichier, buf.length, createHash("sha256").update(buf).digest("hex"), JSON.stringify([{ dest: poste ? "poste" : "telechargement", ok: true }]), user.name, chiffree]);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "sauvegarde", message: `Sauvegarde ${fichier} ${poste ? "écrite sur le poste" : "téléchargée"}${chiffree ? " (chiffrée)" : ""}` });
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${fichier}"`, "X-Fichier": fichier, "Cache-Control": "no-store" } });
}

/** Sauvegarde neuve vers le navigateur sans mot de passe : seulement si elle est chiffrée (écriture automatique sur le poste). */
export async function GET(req: Request) {
  const ctx = await requireUser();
  if (ctx.user.role !== "gerant") return new Response("Réservé au gérant", { status: 403 });
  if (!confSauvegarde(ctx.tenant.settings.company).chiffrement.actif) return new Response("Mot de passe requis : sauvegarde non chiffrée", { status: 401 });
  const u = new URL(req.url).searchParams;
  return envoyer(ctx, u.get("poste") === "1", u.get("auto") === "1");
}

/** Téléchargement ou écriture sur le poste, après ressaisie du mot de passe. */
export async function POST(req: Request) {
  const ctx = await requireUser();
  if (ctx.user.role !== "gerant") return new Response("Réservé au gérant", { status: 403 });
  const f = await req.formData();
  if (!(await motDePasseOk({ id: ctx.user.id, name: ctx.user.name, tenantId: ctx.tenant.id }, String(f.get("motDePasse") ?? ""), "téléchargement d'une sauvegarde"))) {
    return f.get("poste") === "1" ? new Response("Mot de passe incorrect", { status: 401 }) : Response.redirect(new URL(`/app/parametres/sauvegardes?err=${encodeURIComponent("Mot de passe incorrect.")}`, req.url), 303);
  }
  return envoyer(ctx, f.get("poste") === "1", false);
}
