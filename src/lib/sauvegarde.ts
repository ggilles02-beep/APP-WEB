import { FUSEAU } from "@/lib/fuseau";
// Sauvegarde et restauration d'un espace (GYL 11 déc. : Administration › Sauvegardes).
// Une sauvegarde = toutes les lignes de l'espace (tables avec tenant_id + lignes de tickets et paiements),
// en JSON compressé (.json.gz), envoyée vers les destinations choisies : dossier du serveur, cloud S3 compatible, WebDAV.
import { FUSEAU } from "@/lib/fuseau";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { pool } from "@/db";

export const FORMAT = "caisse-web/sauvegarde";
/** Tables jamais sauvegardées : connexions en cours, historique des sauvegardes lui-même. */
const EXCLUES = new Set(["sauvegardes", "caisses_connexions", "requetes_connexions"]);

export type Frequence = "6h" | "12h" | "jour" | "semaine";
export type ConfS3 = { actif: boolean; endpoint: string; region: string; bucket: string; dossier: string; cle: string; secret: string };
export type ConfWebdav = { actif: boolean; url: string; utilisateur: string; motDePasse: string };
export type ConfSauvegarde = {
  auto: boolean;
  frequence: Frequence;
  heure: string; // HH:MM, heure du logiciel
  jour: number; // 1 = lundi … 7 = dimanche (fréquence semaine)
  conserver: number; // copies gardées par destination
  serveur: { actif: boolean; dossier: string };
  s3: ConfS3;
  webdav: ConfWebdav;
  poste: { actif: boolean };
  /** Chiffrement des fichiers : phrase secrète gardée chiffrée (clé du serveur) pour les sauvegardes automatiques ; verif = sel:empreinte scrypt. */
  chiffrement: { actif: boolean; phrase: string; verif: string; depuis?: string };
  derniere?: string; // ISO de la dernière sauvegarde automatique lancée
};
export const CONF_DEFAUT: ConfSauvegarde = {
  auto: false, frequence: "jour", heure: "02:00", jour: 1, conserver: 7,
  serveur: { actif: true, dossier: "" },
  s3: { actif: false, endpoint: "", region: "", bucket: "", dossier: "", cle: "", secret: "" },
  webdav: { actif: false, url: "", utilisateur: "", motDePasse: "" },
  poste: { actif: false },
  chiffrement: { actif: false, phrase: "", verif: "" },
};
export function confSauvegarde(company: Record<string, unknown> | undefined): ConfSauvegarde {
  const c = (company?.sauvegarde ?? {}) as Partial<ConfSauvegarde>;
  return { ...CONF_DEFAUT, ...c, serveur: { ...CONF_DEFAUT.serveur, ...c.serveur }, s3: { ...CONF_DEFAUT.s3, ...c.s3 }, webdav: { ...CONF_DEFAUT.webdav, ...c.webdav }, poste: { ...CONF_DEFAUT.poste, ...c.poste }, chiffrement: { ...CONF_DEFAUT.chiffrement, ...c.chiffrement } };
}

// ——— Secrets (clé S3, mot de passe WebDAV) chiffrés dans les réglages ———
const cleChiffrement = () => createHash("sha256").update(`${process.env.SESSION_SECRET ?? "caisse"}|sauvegarde`).digest();
export function chiffrer(v: string) {
  if (!v) return "";
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", cleChiffrement(), iv);
  const e = Buffer.concat([c.update(v, "utf8"), c.final()]);
  return `enc:${Buffer.concat([iv, c.getAuthTag(), e]).toString("base64")}`;
}
export function dechiffrer(v: string) {
  if (!v?.startsWith("enc:")) return v ?? "";
  try {
    const b = Buffer.from(v.slice(4), "base64");
    const d = createDecipheriv("aes-256-gcm", cleChiffrement(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  } catch { return ""; }
}

// ——— Chiffrement des fichiers de sauvegarde ———
// Format : « CWSAVE1\n » + sel (16) + IV (12) + étiquette GCM (16) + données gzip chiffrées (AES-256-GCM).
// Clé = scrypt(phrase secrète, sel, N = 2^15, r = 8, p = 1) : sel et IV neufs à chaque fichier.
const MAGIC = Buffer.from("CWSAVE1\n");
const derive = (phrase: string, sel: Buffer) => scryptSync(phrase.normalize("NFC"), sel, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
export const estChiffre = (buf: Buffer) => buf.subarray(0, MAGIC.length).equals(MAGIC);
export function chiffrerFichier(buf: Buffer, phrase: string) {
  const sel = randomBytes(16), iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", derive(phrase, sel), iv);
  c.setAAD(MAGIC);
  const e = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([MAGIC, sel, iv, c.getAuthTag(), e]);
}
export class PhraseRequise extends Error { constructor(m = "Cette sauvegarde est chiffrée : saisis la phrase secrète.") { super(m); } }
export function dechiffrerFichier(buf: Buffer, phrase: string) {
  if (!phrase) throw new PhraseRequise();
  const o = MAGIC.length;
  const d = createDecipheriv("aes-256-gcm", derive(phrase, buf.subarray(o, o + 16)), buf.subarray(o + 16, o + 28));
  d.setAAD(MAGIC);
  d.setAuthTag(buf.subarray(o + 28, o + 44));
  try { return Buffer.concat([d.update(buf.subarray(o + 44)), d.final()]); }
  catch { throw new PhraseRequise("Phrase secrète incorrecte, ou fichier modifié ou abîmé : restauration impossible."); }
}
/** Empreinte de vérification d'une phrase secrète (jamais la phrase elle-même). */
export function verifPhrase(phrase: string) { const sel = randomBytes(16); return `${sel.toString("hex")}:${derive(phrase, sel).toString("hex")}`; }
export function phraseCorrecte(phrase: string, verif: string) {
  const [sel, h] = verif.split(":");
  if (!sel || !h || !phrase) return false;
  return timingSafeEqual(derive(phrase, Buffer.from(sel, "hex")), Buffer.from(h, "hex"));
}
/** Fichier final : gzip, chiffré si le chiffrement est actif. */
export function emballer(gz: Buffer, conf: ConfSauvegarde) {
  if (!conf.chiffrement.actif) return { buf: gz, chiffree: false };
  const phrase = dechiffrer(conf.chiffrement.phrase);
  if (!phrase) throw new Error("Chiffrement actif mais phrase secrète illisible (clé du serveur changée) : redéfinis-la.");
  return { buf: chiffrerFichier(gz, phrase), chiffree: true };
}

// ——— Dossier du serveur ———
/** Sur Vercel le disque n'est pas conservé : pas de dossier serveur. */
export const serveurDisponible = () => !process.env.VERCEL;
/** Dossier libre (chemin choisi par le gérant, ex. disque externe) seulement si l'installation l'autorise. */
export const dossierLibre = () => process.env.SAUVEGARDE_DOSSIER_LIBRE === "1";
const racine = () => path.resolve(process.env.SAUVEGARDE_DIR || path.join(process.cwd(), "sauvegardes"));
export function dossierServeur(tenantId: string, conf: ConfSauvegarde) {
  if (dossierLibre() && conf.serveur.dossier.trim()) return path.resolve(conf.serveur.dossier.trim());
  return path.join(racine(), tenantId);
}

// ——— Structure de la base (lue à chaque fois : suit les migrations) ———
type Table = { nom: string; cols: string[]; tenant: boolean; parent?: { col: string; table: string } };
async function structure(): Promise<Table[]> {
  const c = await pool.query<{ t: string; c: string }>(`select table_name t, column_name c from information_schema.columns c
    where table_schema='public' and exists (select 1 from information_schema.tables t where t.table_schema='public' and t.table_name=c.table_name and t.table_type='BASE TABLE')
    order by table_name, ordinal_position`);
  const fk = await pool.query<{ t: string; c: string; r: string }>(`
    select tc.table_name t, kcu.column_name c, ccu.table_name r
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
    join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name and ccu.table_schema = tc.table_schema
    where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public'`);
  const cols = new Map<string, string[]>();
  for (const r of c.rows) cols.set(r.t, [...(cols.get(r.t) ?? []), r.c]);
  const out: Table[] = [];
  for (const [nom, cs] of cols) {
    if (nom === "tenants" || nom.startsWith("__") || EXCLUES.has(nom)) continue;
    if (cs.includes("tenant_id")) { out.push({ nom, cols: cs, tenant: true }); continue; }
    // Table fille (lignes de tickets, paiements…) : rattachée à une table de l'espace.
    const p = fk.rows.find((f) => f.t === nom && cols.get(f.r)?.includes("tenant_id"));
    if (p) out.push({ nom, cols: cs, tenant: false, parent: { col: p.c, table: p.r } });
  }
  // Ordre d'insertion : une table après celles qu'elle référence.
  const dep = new Map(out.map((t) => [t.nom, new Set(fk.rows.filter((f) => f.t === t.nom && f.r !== t.nom && f.r !== "tenants").map((f) => f.r))]));
  const ordre: Table[] = [];
  const vus = new Set<string>();
  const visiter = (t: Table, pile = new Set<string>()) => {
    if (vus.has(t.nom) || pile.has(t.nom)) return;
    pile.add(t.nom);
    for (const d of dep.get(t.nom) ?? []) { const x = out.find((y) => y.nom === d); if (x) visiter(x, pile); }
    vus.add(t.nom); ordre.push(t);
  };
  out.sort((a, b) => a.nom.localeCompare(b.nom)).forEach((t) => visiter(t));
  return ordre;
}
const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
const filtre = (t: Table) => (t.tenant ? `tenant_id = $1` : `${q(t.parent!.col)} in (select id from ${q(t.parent!.table)} where tenant_id = $1)`);

export type Contenu = { format: string; version: number; tenantId: string; nom: string; date: string; migration: string; tenant: Record<string, unknown>; tables: Record<string, Record<string, unknown>[]>; controle?: string };
const controleDe = (c: Pick<Contenu, "tenantId" | "date" | "tenant" | "tables">) => createHash("sha256").update(JSON.stringify([c.tenantId, c.date, c.tenant, c.tables])).digest("hex");

/** Toutes les données de l'espace, compressées. */
export async function exporterEspace(tenantId: string): Promise<{ buf: Buffer; contenu: Contenu }> {
  const tables: Contenu["tables"] = {};
  for (const t of await structure()) {
    const r = await pool.query(`select coalesce(json_agg(x), '[]'::json) j from (select * from ${q(t.nom)} where ${filtre(t)}) x`, [tenantId]);
    tables[t.nom] = r.rows[0].j;
  }
  const tn = (await pool.query(`select row_to_json(t) j from tenants t where id = $1`, [tenantId])).rows[0]?.j ?? {};
  const mig = await pool.query(`select hash from drizzle.__drizzle_migrations order by created_at desc limit 1`).catch(() => ({ rows: [] as { hash: string }[] }));
  const contenu: Contenu = { format: FORMAT, version: 1, tenantId, nom: String(tn.name ?? ""), date: new Date().toISOString(), migration: mig.rows[0]?.hash ?? "", tenant: tn, tables };
  contenu.controle = controleDe(contenu);
  return { buf: gzipSync(Buffer.from(JSON.stringify(contenu))), contenu };
}

/** Lit une sauvegarde (déchiffrée avec la phrase si besoin) et vérifie son intégrité. */
export function lireFichier(brut: Buffer, phrase = ""): Contenu {
  const buf = estChiffre(brut) ? dechiffrerFichier(brut, phrase) : brut;
  let txt: string;
  try { txt = (buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf) : buf).toString("utf8"); } catch { throw new Error("Fichier illisible : ce n'est pas une sauvegarde."); }
  let c: Contenu;
  try { c = JSON.parse(txt); } catch { throw new Error("Fichier illisible : ce n'est pas une sauvegarde."); }
  if (c?.format !== FORMAT || !c.tables || !c.tenantId) throw new Error("Ce fichier n'est pas une sauvegarde de cette application.");
  if (c.controle && c.controle !== controleDe(c)) throw new Error("Contrôle d'intégrité en échec : le contenu de la sauvegarde a été modifié.");
  return c;
}

/** Résumé affiché avant restauration. */
export function resume(c: Contenu) {
  const n = (t: string) => c.tables[t]?.length ?? 0;
  return {
    date: c.date, nom: c.nom, version: c.version, controle: !!c.controle,
    lignes: Object.values(c.tables).reduce((t, r) => t + r.length, 0),
    articles: n("products"), tickets: n("sales"), clients: n("tiers"), utilisateurs: n("users"), mouvements: n("stock_movements"),
  };
}

/** Remplace toutes les données de l'espace par celles de la sauvegarde (une seule transaction : tout ou rien). */
export async function restaurerEspace(tenantId: string, c: Contenu) {
  if (c.tenantId !== tenantId) throw new Error("Cette sauvegarde vient d'un autre espace : restauration refusée.");
  const tabs = await structure();
  const client = await pool.connect();
  let lignes = 0;
  try {
    await client.query("begin");
    // Les déclencheurs de protection NF525 (tickets, règlements, journal chaîné) laissent passer la restauration, et elle seule : le réglage ne vaut que pour cette transaction.
    await client.query("set local caisse.restauration = 'on'");
    for (const t of [...tabs].reverse()) await client.query(`delete from ${q(t.nom)} where ${filtre(t)}`, [tenantId]);
    for (const t of tabs) {
      const rows = c.tables[t.nom];
      if (!rows?.length) continue;
      const cles = new Set(Object.keys(rows[0]));
      const cols = t.cols.filter((x) => cles.has(x));
      // Lignes autoréférencées (articles parents/enfants) : parents d'abord.
      const tri = t.cols.includes("parent_id") ? [...rows].sort((a, b) => Number(a.parent_id != null) - Number(b.parent_id != null)) : rows;
      for (let i = 0; i < tri.length; i += 2000) {
        const lot = tri.slice(i, i + 2000);
        await client.query(`insert into ${q(t.nom)} (${cols.map(q).join(",")}) select ${cols.map(q).join(",")} from json_populate_recordset(null::${q(t.nom)}, $1::json)`, [JSON.stringify(lot)]);
        lignes += lot.length;
      }
      // Compteurs automatiques (numéros) au-delà des valeurs restaurées.
      for (const col of t.cols) {
        const s = await client.query(`select pg_get_serial_sequence($1, $2) s`, [t.nom, col]);
        if (s.rows[0]?.s) await client.query(`select setval($1, greatest((select coalesce(max(${q(col)}),0) from ${q(t.nom)}), (select last_value from ${s.rows[0].s}), 1))`, [s.rows[0].s]);
      }
    }
    // Réglages de l'espace : ceux de la sauvegarde, sauf la configuration des sauvegardes actuelle.
    const actuel = (await client.query(`select settings from tenants where id = $1`, [tenantId])).rows[0]?.settings ?? {};
    const settings = (c.tenant.settings ?? {}) as Record<string, unknown> & { company?: Record<string, unknown> };
    settings.company = { ...(settings.company ?? {}), sauvegarde: actuel.company?.sauvegarde };
    await client.query(`update tenants set settings = $2, name = coalesce($3, name) where id = $1`, [tenantId, settings, c.tenant.name ?? null]);
    await client.query("commit");
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  return lignes;
}

// ——— Destinations ———
export type Dest = "serveur" | "s3" | "webdav";
export const NOMS_DEST: Record<Dest | "poste" | "telechargement", string> = { serveur: "Dossier du serveur", s3: "Cloud S3", webdav: "WebDAV", poste: "Ce poste / disque externe", telechargement: "Téléchargement" };

function s3Requete(conf: ConfS3, methode: "PUT" | "GET" | "DELETE", nom: string, corps?: Buffer) {
  const secret = dechiffrer(conf.secret);
  const ep = new URL(conf.endpoint.trim() || `https://s3.${conf.region || "us-east-1"}.amazonaws.com`);
  const region = conf.region.trim() || "us-east-1";
  const cle = [conf.dossier.trim().replace(/^\/+|\/+$/g, ""), nom].filter(Boolean).join("/");
  const chemin = `/${encodeURIComponent(conf.bucket.trim())}/${cle.split("/").map(encodeURIComponent).join("/")}`;
  const url = new URL(chemin, ep);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const jour = amzDate.slice(0, 8);
  const hash = createHash("sha256").update(corps ?? Buffer.alloc(0)).digest("hex");
  const h: Record<string, string> = { host: url.host, "x-amz-content-sha256": hash, "x-amz-date": amzDate };
  const signes = Object.keys(h).sort();
  const canon = [methode, url.pathname, "", ...signes.map((k) => `${k}:${h[k]}`), "", signes.join(";"), hash].join("\n");
  const portee = `${jour}/${region}/s3/aws4_request`;
  const aSigner = ["AWS4-HMAC-SHA256", amzDate, portee, createHash("sha256").update(canon).digest("hex")].join("\n");
  const hm = (k: Buffer | string, v: string) => createHmac("sha256", k).update(v).digest();
  const kS = hm(hm(hm(hm(`AWS4${secret}`, jour), region), "s3"), "aws4_request");
  const sig = createHmac("sha256", kS).update(aSigner).digest("hex");
  const headers: Record<string, string> = { ...h, authorization: `AWS4-HMAC-SHA256 Credential=${conf.cle.trim()}/${portee}, SignedHeaders=${signes.join(";")}, Signature=${sig}` };
  delete headers.host;
  return fetch(url, { method: methode, headers, body: corps ? new Uint8Array(corps) : undefined, signal: AbortSignal.timeout(120_000) });
}
function webdavRequete(conf: ConfWebdav, methode: "PUT" | "GET" | "DELETE", nom: string, corps?: Buffer) {
  const base = conf.url.trim().replace(/\/?$/, "/");
  const auth = Buffer.from(`${conf.utilisateur}:${dechiffrer(conf.motDePasse)}`).toString("base64");
  return fetch(new URL(encodeURIComponent(nom), base), { method: methode, headers: { authorization: `Basic ${auth}` }, body: corps ? new Uint8Array(corps) : undefined, signal: AbortSignal.timeout(120_000) });
}
async function verifier(r: Response, quoi: string) {
  if (r.ok) return;
  const t = (await r.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 160);
  throw new Error(`${quoi} : refus du service (${r.status})${t ? ` ${t}` : ""}`);
}

export async function envoyer(dest: Dest, tenantId: string, conf: ConfSauvegarde, nom: string, buf: Buffer) {
  if (dest === "serveur") {
    if (!serveurDisponible()) throw new Error("Dossier du serveur indisponible sur cet hébergement.");
    const d = dossierServeur(tenantId, conf);
    await mkdir(d, { recursive: true });
    await writeFile(path.join(d, nom), buf);
  } else if (dest === "s3") await verifier(await s3Requete(conf.s3, "PUT", nom, buf), "Cloud S3");
  else await verifier(await webdavRequete(conf.webdav, "PUT", nom, buf), "WebDAV");
}
export async function lire(dest: Dest, tenantId: string, conf: ConfSauvegarde, nom: string): Promise<Buffer> {
  if (dest === "serveur") return readFile(path.join(dossierServeur(tenantId, conf), path.basename(nom)));
  const r = dest === "s3" ? await s3Requete(conf.s3, "GET", nom) : await webdavRequete(conf.webdav, "GET", nom);
  await verifier(r, NOMS_DEST[dest]);
  return Buffer.from(await r.arrayBuffer());
}
export async function supprimer(dest: Dest, tenantId: string, conf: ConfSauvegarde, nom: string) {
  if (dest === "serveur") return unlink(path.join(dossierServeur(tenantId, conf), path.basename(nom))).catch(() => {});
  const r = dest === "s3" ? await s3Requete(conf.s3, "DELETE", nom) : await webdavRequete(conf.webdav, "DELETE", nom);
  if (!r.ok && r.status !== 404) await verifier(r, NOMS_DEST[dest]);
}
export function destinationsActives(conf: ConfSauvegarde): Dest[] {
  return [
    conf.serveur.actif && serveurDisponible() ? "serveur" : null,
    conf.s3.actif && conf.s3.bucket && conf.s3.cle ? "s3" : null,
    conf.webdav.actif && conf.webdav.url ? "webdav" : null,
  ].filter((x): x is Dest => x !== null);
}

/** Test d'une destination : écrit, relit et supprime un petit fichier. */
export async function tester(dest: Dest, tenantId: string, conf: ConfSauvegarde) {
  const nom = `test-${Date.now()}.txt`;
  const b = Buffer.from("test de sauvegarde");
  await envoyer(dest, tenantId, conf, nom, b);
  const r = await lire(dest, tenantId, conf, nom);
  await supprimer(dest, tenantId, conf, nom);
  if (!r.equals(b)) throw new Error("Le fichier relu ne correspond pas.");
}

export const nomFichier = (nom: string, d = new Date(), chiffree = false) => {
  const p = new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(d);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  const slug = nom.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 30) || "espace";
  return `sauvegarde-${slug}-${v("year")}${v("month")}${v("day")}-${v("hour")}${v("minute")}${v("second")}-${randomBytes(2).toString("hex")}${chiffree ? ".cwsave" : ".json.gz"}`;
};

export type ResultatDest = { dest: Dest; ok: boolean; message?: string; supprimee?: boolean };

/** Fait une sauvegarde, l'envoie aux destinations actives, l'inscrit à l'historique et ne garde que les N dernières. */
export async function lancerSauvegarde(tenantId: string, conf: ConfSauvegarde, origine: "manuelle" | "auto" | "avant-restauration" | "avant-maintenance", userName: string | null) {
  const ex = await exporterEspace(tenantId);
  const { buf, chiffree } = emballer(ex.buf, conf);
  const fichier = nomFichier(ex.contenu.nom, new Date(), chiffree);
  const empreinte = createHash("sha256").update(buf).digest("hex");
  const resultats: ResultatDest[] = [];
  for (const d of destinationsActives(conf)) {
    try { await envoyer(d, tenantId, conf, fichier, buf); resultats.push({ dest: d, ok: true }); }
    catch (e) { resultats.push({ dest: d, ok: false, message: (e as Error).message.slice(0, 200) }); }
  }
  const r = await pool.query<{ id: string }>(`insert into sauvegardes (tenant_id, origine, fichier, taille, empreinte, destinations, user_name, chiffree) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [tenantId, origine, fichier, buf.length, empreinte, JSON.stringify(resultats), userName, chiffree]);
  await nettoyer(tenantId, conf);
  return { id: r.rows[0].id, fichier, taille: buf.length, resultats, buf };
}

/** Ne garde que les `conserver` dernières copies réussies sur chaque destination. */
async function nettoyer(tenantId: string, conf: ConfSauvegarde) {
  const n = Math.max(1, Math.min(365, conf.conserver || 7));
  const rows = (await pool.query<{ id: string; fichier: string; destinations: ResultatDest[] }>(`select id, fichier, destinations from sauvegardes where tenant_id = $1 order by created_at desc`, [tenantId])).rows;
  const vus: Record<string, number> = {};
  for (const r of rows) {
    let change = false;
    for (const d of r.destinations) {
      if (!d.ok || d.supprimee) continue;
      vus[d.dest] = (vus[d.dest] ?? 0) + 1;
      if (vus[d.dest] > n) {
        try { await supprimer(d.dest, tenantId, conf, r.fichier); d.supprimee = true; change = true; } catch { /* nouvelle tentative au prochain passage */ }
      }
    }
    if (change) await pool.query(`update sauvegardes set destinations = $2 where id = $1`, [r.id, JSON.stringify(r.destinations)]);
  }
  // Historique limité à 500 lignes.
  await pool.query(`delete from sauvegardes where tenant_id = $1 and id not in (select id from sauvegardes where tenant_id = $1 order by created_at desc limit 500)`, [tenantId]);
}

// ——— Programmation ———
/** Moment de la dernière échéance prévue (≤ maintenant), heure du logiciel. */
export function derniereEcheance(conf: ConfSauvegarde, now = new Date()): Date {
  const [hh, mm] = (conf.heure || "02:00").split(":").map(Number);
  // Décalage de Paris à cet instant.
  const paris = new Date(now.toLocaleString("en-US", { timeZone: FUSEAU }));
  const decal = paris.getTime() - new Date(now.toLocaleString("en-US", { timeZone: "UTC" })).getTime();
  const base = new Date(paris); base.setHours(hh || 0, mm || 0, 0, 0);
  const vers = (d: Date) => new Date(d.getTime() - decal);
  if (conf.frequence === "6h" || conf.frequence === "12h") {
    const pas = conf.frequence === "6h" ? 6 : 12;
    while (base > paris) base.setHours(base.getHours() - pas);
    while (new Date(base.getTime() + pas * 3600e3) <= paris) base.setHours(base.getHours() + pas);
    return vers(base);
  }
  if (conf.frequence === "semaine") {
    const jour = ((conf.jour || 1) % 7); // 0 = dimanche
    while (base.getDay() !== jour || base > paris) base.setDate(base.getDate() - 1);
    return vers(base);
  }
  if (base > paris) base.setDate(base.getDate() - 1);
  return vers(base);
}
export const estDue = (conf: ConfSauvegarde, now = new Date()) => conf.auto && (!conf.derniere || new Date(conf.derniere) < derniereEcheance(conf, now));
