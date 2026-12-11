"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { motDePasseOk } from "@/lib/reauth";
import {
  CONF_DEFAUT, NOMS_DEST, chiffrer, confSauvegarde, lancerSauvegarde, phraseCorrecte, tester, verifPhrase,
  type ConfSauvegarde, type Dest, type Frequence,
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

/** Chiffrement des sauvegardes : activer, changer la phrase secrète, désactiver (mot de passe du gérant à chaque fois). */
export async function reglerChiffrement(f: FormData) {
  const { tenant, user } = await gerant();
  const quoi = s(f, "quoi", 20);
  const err = (m: string) => redirect(`${PAGE}?err=${encodeURIComponent(m)}#chiffrement`);
  if (!(await motDePasseOk({ id: user.id, name: user.name, tenantId: tenant.id }, String(f.get("motDePasse") ?? ""), "réglage du chiffrement des sauvegardes"))) err("Mot de passe incorrect.");
  const conf = confSauvegarde(tenant.settings.company);
  if (quoi === "desactiver") {
    conf.chiffrement = { actif: false, phrase: "", verif: "" };
  } else {
    const p1 = String(f.get("phrase1") ?? ""), p2 = String(f.get("phrase2") ?? "");
    if (p1.length < 12) err("La phrase secrète doit faire au moins 12 caractères.");
    if (p1 !== p2) err("Les deux phrases secrètes ne sont pas identiques.");
    if (f.get("note") !== "on") err("Coche la case : sans la phrase secrète, les sauvegardes chiffrées sont irrécupérables.");
    if (quoi === "changer" && !phraseCorrecte(String(f.get("ancienne") ?? ""), conf.chiffrement.verif)) err("Ancienne phrase secrète incorrecte.");
    conf.chiffrement = { actif: true, phrase: chiffrer(p1), verif: verifPhrase(p1), depuis: new Date().toISOString() };
  }
  const st = structuredClone(tenant.settings);
  st.company ??= {};
  st.company.sauvegarde = conf;
  await db.update(schema.tenants).set({ settings: st }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "securite", message: quoi === "desactiver" ? "Chiffrement des sauvegardes désactivé" : quoi === "changer" ? "Phrase secrète des sauvegardes changée" : "Chiffrement des sauvegardes activé" });
  revalidatePath(PAGE);
  redirect(`${PAGE}?ok=${quoi === "desactiver" ? "dechiffre" : "chiffre"}#chiffrement`);
}
