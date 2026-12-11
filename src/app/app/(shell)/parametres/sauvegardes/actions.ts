"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, pool, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import {
  CONF_DEFAUT, NOMS_DEST, chiffrer, confSauvegarde, lancerSauvegarde, lire, lireFichier, restaurerEspace, tester,
  type ConfSauvegarde, type Dest, type Frequence, type ResultatDest,
} from "@/lib/sauvegarde";

const PAGE = "/app/parametres/sauvegardes";

/** Réservé au gérant (GYL 11 déc.). */
async function gerant() {
  const ctx = await requireUser();
  if (ctx.user.role !== "gerant") redirect("/app?refus=1");
  return ctx;
}
const s = (f: FormData, k: string, n = 300) => String(f.get(k) ?? "").trim().slice(0, n);

export async function enregistrerSauvegarde(f: FormData) {
  const { tenant, user } = await gerant();
  const ancien = confSauvegarde(tenant.settings.company);
  const freq = s(f, "frequence") as Frequence;
  const conf: ConfSauvegarde = {
    ...ancien,
    auto: f.get("auto") === "on",
    frequence: (["6h", "12h", "jour", "semaine"] as const).includes(freq) ? freq : "jour",
    heure: /^\d{2}:\d{2}$/.test(s(f, "heure")) ? s(f, "heure") : CONF_DEFAUT.heure,
    jour: Math.min(7, Math.max(1, Number(s(f, "jour")) || 1)),
    conserver: Math.min(365, Math.max(1, Number(s(f, "conserver")) || 7)),
    serveur: { actif: f.get("serveur_actif") === "on", dossier: s(f, "serveur_dossier", 260) },
    s3: {
      actif: f.get("s3_actif") === "on", endpoint: s(f, "s3_endpoint"), region: s(f, "s3_region", 40), bucket: s(f, "s3_bucket", 80),
      dossier: s(f, "s3_dossier", 120), cle: s(f, "s3_cle", 128),
      secret: s(f, "s3_secret") ? chiffrer(s(f, "s3_secret")) : ancien.s3.secret,
    },
    webdav: {
      actif: f.get("webdav_actif") === "on", url: s(f, "webdav_url"), utilisateur: s(f, "webdav_utilisateur", 120),
      motDePasse: s(f, "webdav_mdp") ? chiffrer(s(f, "webdav_mdp")) : ancien.webdav.motDePasse,
    },
    poste: { actif: f.get("poste_actif") === "on" },
  };
  for (const u of [conf.s3.endpoint, conf.webdav.url]) if (u && !/^https:\/\//.test(u)) redirect(`${PAGE}?err=${encodeURIComponent("Les adresses de cloud doivent commencer par https://")}`);
  const st = structuredClone(tenant.settings);
  st.company ??= {};
  st.company.sauvegarde = conf;
  await db.update(schema.tenants).set({ settings: st }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "sauvegarde", message: `Réglages des sauvegardes modifiés (automatique : ${conf.auto ? conf.frequence : "non"})` });
  revalidatePath(PAGE);
  redirect(`${PAGE}?ok=reglages`);
}

export async function sauvegarderMaintenant() {
  const { tenant, user } = await gerant();
  const conf = confSauvegarde(tenant.settings.company);
  const r = await lancerSauvegarde(tenant.id, conf, "manuelle", user.name);
  const ko = r.resultats.filter((x) => !x.ok);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "sauvegarde", message: `Sauvegarde manuelle ${r.fichier} (${r.resultats.map((x) => `${NOMS_DEST[x.dest]} ${x.ok ? "OK" : "échec"}`).join(", ") || "aucune destination"})` });
  revalidatePath(PAGE);
  redirect(`${PAGE}?${ko.length ? `err=${encodeURIComponent(ko.map((x) => `${NOMS_DEST[x.dest]} : ${x.message}`).join(" ; "))}` : "ok=faite"}`);
}

export async function testerDestination(dest: Dest) {
  const { tenant } = await gerant();
  try {
    await tester(dest, tenant.id, confSauvegarde(tenant.settings.company));
    return { ok: true, message: `${NOMS_DEST[dest]} : écriture, lecture et suppression réussies.` };
  } catch (e) {
    return { ok: false, message: `${NOMS_DEST[dest]} : ${(e as Error).message}` };
  }
}

/** Restauration d'une sauvegarde de l'historique (sauvegarde de l'état actuel faite avant). */
export async function restaurerHistorique(f: FormData) {
  const { tenant, user } = await gerant();
  if (s(f, "confirmation").toUpperCase() !== "RESTAURER") redirect(`${PAGE}?err=${encodeURIComponent("Tape RESTAURER pour confirmer.")}`);
  const id = s(f, "id", 40);
  const row = (await pool.query<{ fichier: string; destinations: ResultatDest[]; created_at: Date }>(`select fichier, destinations, created_at from sauvegardes where id = $1 and tenant_id = $2`, [id, tenant.id])).rows[0];
  if (!row) redirect(`${PAGE}?err=${encodeURIComponent("Sauvegarde introuvable.")}`);
  const conf = confSauvegarde(tenant.settings.company);
  let message = "";
  try {
    let buf: Buffer | null = null;
    for (const d of row.destinations.filter((x) => x.ok && !x.supprimee)) {
      try { buf = await lire(d.dest, tenant.id, conf, row.fichier); break; } catch { /* destination suivante */ }
    }
    if (!buf) throw new Error("Fichier introuvable sur les destinations (supprimé ou inaccessible).");
    const contenu = lireFichier(buf);
    await lancerSauvegarde(tenant.id, conf, "avant-restauration", user.name);
    const n = await restaurerEspace(tenant.id, contenu);
    await pool.query(`update sauvegardes set restauree_le = now() where id = $1`, [id]);
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "restauration", message: `Restauration de la sauvegarde ${row.fichier} (${n} lignes) ; état précédent sauvegardé` });
  } catch (e) {
    message = (e as Error).message;
  }
  revalidatePath("/app", "layout");
  redirect(`${PAGE}?${message ? `err=${encodeURIComponent(message)}` : "ok=restauree"}`);
}
