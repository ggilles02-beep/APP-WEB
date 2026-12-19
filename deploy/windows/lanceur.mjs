// Lanceur de l'installation Windows de démonstration (Rivtek Gestion sur un seul poste).
// Démarre la base PostgreSQL embarquée et l'application, puis ouvre sa fenêtre (sans barre d'adresse ni onglets).
//
//   node lanceur.mjs                 back office dans sa propre fenêtre d'application
//   node lanceur.mjs --caisse        écran de caisse (front office), fenêtre d'application à part
//   node lanceur.mjs --arreter       arrête l'application et la base
//   node lanceur.mjs --reinitialiser efface toutes les données et recrée les 3 espaces de démonstration
//
// Dossiers : le programme est à côté de ce fichier (node, pgsql, app) ; les données sont dans
// %LOCALAPPDATA%\CaisseWebTest (ou CAISSE_DONNEES), et ne sont pas touchées par une mise à jour.
import { spawn, spawnSync } from "node:child_process";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual, X509Certificate } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WIN = process.platform === "win32";
const EXE = WIN ? ".exe" : "";
const RACINE = path.dirname(fileURLToPath(import.meta.url));
const DONNEES = process.env.CAISSE_DONNEES || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), ".local", "share"), "CaisseWebTest");
const PG_BIN = path.join(RACINE, "pgsql", "bin");
const APP = path.join(RACINE, "app");
const BASE = path.join(DONNEES, "base");
const JOURNAUX = path.join(DONNEES, "journaux");
const NODE = process.execPath;
const args = process.argv.slice(2);
const MODE = args.includes("--arreter") ? "arreter" : args.includes("--reinitialiser") ? "reinitialiser" : args.includes("--caisse") ? "caisse" : "backoffice";
const CONFIRME = args.includes("--oui");
const SANS_NAVIGATEUR = args.includes("--sans-navigateur") || process.env.CAISSE_SANS_NAVIGATEUR === "1";

fs.mkdirSync(JOURNAUX, { recursive: true });
process.stdout.on("error", () => { /* fenêtre noire déjà fermée */ });
function dire(msg) {
  const l = `[${new Date().toLocaleTimeString("fr-FR")}] ${msg}`;
  // Journal d'abord, écrit tout de suite : à la fermeture de la fenêtre noire, la console n'existe plus.
  try { fs.appendFileSync(path.join(JOURNAUX, "lanceur.log"), l + os.EOL); } catch { /* rien */ }
  try { console.log(l); } catch { /* rien */ }
}

// Réglages du poste : ports et secrets tirés au hasard à la première ouverture, gardés ensuite.
const FICHIER_CONF = path.join(DONNEES, "config.json");
let conf = {};
try { conf = JSON.parse(fs.readFileSync(FICHIER_CONF, "utf8")); } catch { /* première ouverture */ }
// Choix faits à l'installation (installation.json écrit par le setup) : rôle du poste, base, démonstration.
//   role : "monoposte" (défaut) | "serveur" (base centrale, accès chiffré des caisses) | "caisse" | "web" (rien à démarrer ici)
//   base : "integree" (PostgreSQL embarqué, défaut) | "externe" (urlBase = serveur PostgreSQL existant)
const FICHIER_INSTALL = path.join(DONNEES, "installation.json");
try {
  const choix = JSON.parse(fs.readFileSync(FICHIER_INSTALL, "utf8").replace(/^\uFEFF/, ""));
  for (const k of ["role", "adresseServeur", "base", "urlBase", "demo"]) if (choix[k] !== undefined && choix[k] !== "") conf[k] = choix[k];
  fs.rmSync(FICHIER_INSTALL, { force: true });
} catch { /* pas de nouveau choix */ }
conf = {
  role: "monoposte",
  base: "integree",
  demo: true,
  portApp: 3210,
  portBase: 54329,
  portControle: 3211,
  portReseau: 3443, // serveur : accès chiffré (https) des postes de caisse
  motDePasseBase: randomBytes(18).toString("hex"),
  secretSession: randomBytes(32).toString("hex"),
  ...conf,
};
fs.writeFileSync(FICHIER_CONF, JSON.stringify(conf, null, 2));

const URL_APP = `http://localhost:${conf.portApp}`;
const BASE_EXTERNE = conf.base === "externe" && !!conf.urlBase;
const DATABASE_URL = BASE_EXTERNE ? conf.urlBase : `postgres://caisse:${conf.motDePasseBase}@127.0.0.1:${conf.portBase}/caisse`;
const SERVEUR_RESEAU = conf.role === "serveur";
if ((conf.role === "caisse" || conf.role === "web") && MODE !== "arreter") {
  dire(`Poste relié à ${conf.adresseServeur || "(adresse non renseignée)"} (${conf.role === "web" ? "version en ligne" : "poste de caisse"}) : rien à démarrer sur ce poste.`);
  process.exit(0);
}
// Caisse : lien direct du front office (après connexion, choix de la caisse de ce poste la première fois).
const PAGE = MODE === "caisse" ? "/caisse" : "/app";

/** Code HTTP d'une adresse locale, 0 si personne ne répond. */
function codeHttp(port, chemin, timeout = 1500) {
  return new Promise((ok) => {
    const req = http.get({ host: "127.0.0.1", port, path: chemin, timeout }, (r) => { r.resume(); ok(r.statusCode); });
    req.on("error", () => ok(0));
    req.on("timeout", () => { req.destroy(); ok(0); });
  });
}
// La page d'attente (plus bas) répond 503 : elle ne compte pas comme l'application.
const appRepond = async () => { const c = await codeHttp(conf.portApp, "/connexion"); return c > 0 && c < 500; };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function trouverNavigateurCaisse() {
  if (!WIN) return null;
  const pf = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
  const candidats = [];
  for (const d of pf) {
    candidats.push(path.join(d, "Microsoft", "Edge", "Application", "msedge.exe"));
    candidats.push(path.join(d, "Google", "Chrome", "Application", "chrome.exe"));
  }
  return candidats.find((c) => fs.existsSync(c)) ?? null;
}

function ouvrirNavigateur() {
  const url = URL_APP + PAGE;
  if (SANS_NAVIGATEUR) return dire(`Application prête : ${url}`);
  // Back office et caisse s'ouvrent chacun dans sa propre fenêtre d'application (Edge --app, présent sur tout
  // Windows 10/11) : pas de barre d'adresse, pas d'onglets ; titre et icône sont ceux de Rivtek Gestion.
  // Chaque fenêtre a son profil à part : la caisse est un « poste » distinct du back office (sa connexion, sa caisse liée).
  const nav = trouverNavigateurCaisse();
  if (nav) {
    const caisse = MODE === "caisse";
    const profil = path.join(DONNEES, caisse ? "profil-caisse" : "profil-backoffice");
    // CAISSE_KIOSQUE=1 ou --kiosque (caisse seulement) : plein écran verrouillé, Alt+F4 pour sortir.
    const kiosque = caisse && (process.env.CAISSE_KIOSQUE === "1" || args.includes("--kiosque"));
    spawn(nav, [`--app=${url}`, ...(kiosque ? ["--kiosk"] : ["--start-maximized"]), `--user-data-dir=${profil}`, "--no-first-run", "--no-default-browser-check"], { detached: true, stdio: "ignore" }).unref();
    dire(kiosque ? "Écran de caisse ouvert en mode kiosque (Alt+F4 pour le fermer)." : `${caisse ? "Écran de caisse" : "Back office"} ouvert dans sa propre fenêtre (F11 pour le plein écran).`);
    return;
  }
  // Ni Edge ni Chrome (rare) : navigateur par défaut, en dernier recours.
  if (WIN) spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  else spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
  dire(`Ouvert dans le navigateur : ${url}`);
}

function lancer(cmd, a, opts = {}) {
  const r = spawnSync(cmd, a, { encoding: "utf8", windowsHide: true, ...opts });
  if (r.error) throw r.error;
  return r;
}

/** Comme lancer, sans bloquer : la page d'attente et l'arrêt restent réactifs pendant les étapes longues. */
let etapeEnCours = null;
function lancerSansBloquer(cmd, a, opts = {}) {
  return new Promise((ok, ko) => {
    const p = spawn(cmd, a, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"], ...opts });
    etapeEnCours = p;
    let stdout = "", stderr = "";
    p.stdout?.setEncoding("utf8").on("data", (d) => { stdout += d; });
    p.stderr?.setEncoding("utf8").on("data", (d) => { stderr += d; });
    p.on("error", ko);
    p.on("close", (status) => { etapeEnCours = null; ok({ status, stdout, stderr }); });
  });
}

const PG_CTL = path.join(PG_BIN, "pg_ctl" + EXE);
const PID_BASE = path.join(BASE, "postmaster.pid");
/** Arrête la base si elle tourne vraiment ; un postmaster.pid laissé par un arrêt brutal est seulement retiré. */
function arreterBase() {
  if (!fs.existsSync(PID_BASE)) return;
  if (lancer(PG_CTL, ["status", "-D", BASE]).status === 0) {
    const r = lancer(PG_CTL, ["stop", "-D", BASE, "-m", "fast", "-w", "-t", "30"]);
    if (r.status !== 0) dire(`La base ne s'est pas arrêtée (code ${r.status}) : ${(r.stderr || r.stdout || "").trim()}`);
  } else {
    fs.rmSync(PID_BASE, { force: true });
  }
}

// ---- Application restée seule en marche (lanceur tué de force, PC mis en veille pendant un arrêt…) ----
// Elle garde le port de l'application et le relancement échouerait. Appelé seulement quand aucun lanceur ne tourne
// (verrou du port de contrôle libre ou arrêt demandé) : ce qui écoute alors ce port est un reste de Rivtek Gestion.
// Par prudence, on n'arrête qu'un processus node (l'application), jamais un autre logiciel qui aurait pris le port.
function pidSurPort(port) {
  if (WIN) {
    const r = spawnSync("netstat", ["-ano", "-p", "TCP"], { encoding: "utf8", windowsHide: true });
    for (const l of (r.stdout || "").split(/\r?\n/)) {
      const m = l.trim().split(/\s+/);
      if (m[0] === "TCP" && (m[1] === `127.0.0.1:${port}` || m[1] === `0.0.0.0:${port}`) && m[3] === "LISTENING") return Number(m[4]) || null;
    }
    return null;
  }
  const r = spawnSync("ss", ["-ltnpH", `sport = :${port}`], { encoding: "utf8" });
  const m = /pid=(\d+)/.exec(r.stdout || "");
  if (m) return Number(m[1]);
  const l = spawnSync("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"], { encoding: "utf8" });
  if (Number((l.stdout || "").trim().split(/\s+/)[0])) return Number(l.stdout.trim().split(/\s+/)[0]);
  const f = spawnSync("fuser", ["-n", "tcp", String(port)], { encoding: "utf8" });
  return Number((f.stdout || "").trim().split(/\s+/)[0]) || null;
}
function nomProcessus(pid) {
  if (WIN) {
    const r = spawnSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true });
    return (/^"([^"]+)"/.exec((r.stdout || "").trim())?.[1] ?? "").toLowerCase();
  }
  try { return fs.readFileSync(`/proc/${pid}/comm`, "utf8").trim().toLowerCase(); } catch { return ""; }
}
async function arreterAncienneApplication() {
  const pid = pidSurPort(conf.portApp);
  if (!pid || pid === process.pid) return;
  const nom = nomProcessus(pid);
  if (!/^(node(\.exe)?|next-server.*)$/.test(nom)) {
    dire(`Le port ${conf.portApp} est pris par un autre programme (${nom || "inconnu"}, n° ${pid}) : Rivtek Gestion ne pourra pas démarrer.`);
    return;
  }
  dire(`Ancienne application encore en marche (n° ${pid}) : arrêt.`);
  if (WIN) spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true });
  else { try { process.kill(pid, "SIGTERM"); } catch { /* déjà arrêtée */ } }
  for (let i = 0; i < 20 && pidSurPort(conf.portApp); i++) await pause(500);
  if (!WIN && pidSurPort(conf.portApp)) { try { process.kill(pid, "SIGKILL"); } catch { /* déjà arrêtée */ } }
  // Attendre la fin du processus lui-même, pas seulement du port : sous Windows, ses fichiers restent verrouillés
  // tant qu'il vit, et le patch qui suit doit pouvoir remplacer le dossier de l'application.
  for (let i = 0; i < 20 && nomProcessus(pid) === nom; i++) await pause(500);
}

async function demanderArret() {
  await codeHttp(conf.portControle, "/arreter", 3000);
  // Le lanceur en cours arrête lui-même l'application et la base : on lui en laisse le temps.
  for (let i = 0; i < 30 && (await codeHttp(conf.portControle, "/etat")); i++) await pause(500);
  await pause(500);
  // Base et application restées allumées (lanceur fermé brutalement) : on les arrête aussi.
  arreterBase();
  if (!(await codeHttp(conf.portControle, "/etat"))) await arreterAncienneApplication();
}

// ---- Arrêt demandé par le raccourci « Arrêter » ou la désinstallation ----
if (MODE === "arreter") {
  await demanderArret();
  dire("Rivtek Gestion arrêté.");
  process.exit(0);
}

// ---- Réinitialiser la démo : tout effacer (base, poste de caisse) puis recréer les espaces de démonstration ----
if (MODE === "reinitialiser") {
  if (!CONFIRME) {
    const readline = await import("node:readline/promises");
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    console.log("");
    console.log("RÉINITIALISER LA DÉMONSTRATION");
    console.log("Toutes les données de ce poste seront effacées (ventes, articles, clients, espaces créés à la main),");
    console.log("puis les 3 espaces de démonstration seront recréés comme au premier jour.");
    const r = (await rl.question("Taper O puis Entrée pour confirmer (autre touche = annuler) : ")).trim().toLowerCase();
    rl.close();
    if (r !== "o" && r !== "oui") { dire("Réinitialisation annulée : rien n'a été effacé."); await pause(1500); process.exit(0); }
  }
  dire("Réinitialisation de la démonstration : arrêt de Rivtek Gestion…");
  await demanderArret();
  for (const d of [BASE, path.join(DONNEES, "profil-caisse"), path.join(DONNEES, "profil-backoffice"), path.join(DONNEES, "demo-creee")]) {
    for (let i = 0; i < 10; i++) {
      try { fs.rmSync(d, { recursive: true, force: true }); break; } catch { await pause(1000); }
    }
  }
  if (fs.existsSync(BASE)) { dire(`ERREUR : le dossier ${BASE} est encore utilisé. Fermer Rivtek Gestion puis recommencer.`); if (WIN) spawnSync("cmd", ["/c", "pause"], { stdio: "inherit" }); process.exit(1); }
  dire("Données effacées. Recréation de la démonstration…");
}

// ---- Page d'attente : servie sur le port de l'application tant qu'elle n'est pas prête ----
// Même adresse que l'application : la fenêtre s'ouvre tout de suite, puis se recharge toute seule sur le logiciel.
const ETAPES = ["Base de données", "Mise à jour des tables", "Espaces de démonstration", "Ouverture du logiciel"];
const avancement = { etape: 0, erreur: "" };
const pageAttente = (caisse) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${caisse ? "Rivtek Gestion — Encaissement" : "Rivtek Gestion — Gestion commerciale"}</title><link rel="icon" href="/favicon.ico"><style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0e3a5f;font:16px/1.45 "Segoe UI",system-ui,sans-serif;color:#172033}
main{width:min(460px,92vw);background:#fff;border-radius:18px;padding:28px 32px}h1{font-size:22px;margin:0 0 4px}p{margin:0;color:#475467}
ol{list-style:none;margin:20px 0 4px;padding:0;display:grid;gap:10px}li{display:flex;align-items:center;gap:12px;color:#667085}
li i{flex:none;width:20px;height:20px;border-radius:50%;border:2px solid #cbd5e1}li.ok{color:#172033}li.ok i{background:#15803d;border-color:#15803d}
li.en{color:#172033;font-weight:600}li.en i{border-color:#f28c28;border-right-color:transparent;animation:t 1s linear infinite}@keyframes t{to{transform:rotate(1turn)}}
#err{color:#b42318;margin-top:16px;overflow-wrap:anywhere}#err:empty{display:none}</style></head><body><main><h1>Rivtek Gestion démarre</h1>
<p>Le premier démarrage prend environ une minute. Cette page s'ouvre ensuite sur le logiciel.</p>
<ol>${ETAPES.map((e) => `<li><i></i>${e}</li>`).join("")}</ol><p id="err" role="alert"></p></main><script>
const lis=[...document.querySelectorAll("li")];let muet=0;
function voir(n,err){lis.forEach((l,i)=>l.className=i<n?"ok":i===n&&!err?"en":"");if(err){document.querySelector("h1").textContent="Rivtek Gestion n'a pas démarré";document.querySelector("h1+p").hidden=true;document.querySelector("#err").textContent=err}}
async function tour(){try{const r=await fetch("/connexion",{cache:"no-store"});if(r.ok){location.reload();return}
const e=await(await fetch("/__demarrage",{cache:"no-store"})).json();muet=0;voir(e.etape,e.erreur)}
catch{if(++muet>90)voir(${ETAPES.length - 1},"Le logiciel ne répond plus. Relancer Rivtek Gestion avec l'icône du bureau.")}setTimeout(tour,700)}
voir(0,"");tour()</script></body></html>`;
const attente = http.createServer((req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.url === "/__demarrage") { res.setHeader("Content-Type", "application/json; charset=utf-8"); return res.end(JSON.stringify(avancement)); }
  if (req.url === "/favicon.ico") { try { return res.end(fs.readFileSync(path.join(RACINE, "caisse.ico"))); } catch { res.statusCode = 404; return res.end(); } }
  res.writeHead(503, { "Content-Type": "text/html; charset=utf-8" });
  res.end(pageAttente(/^\/(app\/)?caisse/.test(req.url ?? "")));
});
attente.on("error", () => { /* port pris : l'application le signalera dans son journal */ });
const ouvrirAttente = () => new Promise((ok) => {
  attente.once("error", () => ok(false));
  attente.listen(conf.portApp, "127.0.0.1", () => ok(true));
});
const fermerAttente = () => new Promise((ok) => {
  if (!attente.listening) return ok();
  attente.close(() => ok());
  attente.closeAllConnections();
});

// ---- Un seul lanceur à la fois : le port de contrôle sert de verrou ----
let arretEnCours = false;
const controle = http.createServer((req, res) => {
  if (req.url === "/etat") res.statusCode = avancement.erreur ? 500 : 200;
  res.end("ok");
  if (req.url === "/arreter") arreter(0);
});
const prendreVerrou = () => new Promise((ok) => {
  controle.once("error", () => ok(false));
  controle.listen(conf.portControle, "127.0.0.1", () => ok(true));
});
let verrou = await prendreVerrou();
// Le lancement précédent a échoué et attend encore dans sa fenêtre : on l'arrête et on recommence.
if (!verrou && (await codeHttp(conf.portControle, "/etat")) === 500) { await demanderArret(); verrou = await prendreVerrou(); }
if (!verrou) {
  dire("Rivtek Gestion est déjà lancé : ouverture de la fenêtre.");
  // L'application ou sa page d'attente, peu importe laquelle répond.
  for (let i = 0; i < 120 && !(await codeHttp(conf.portApp, "/connexion")); i++) await pause(1000);
  ouvrirNavigateur();
  await pause(500);
  process.exit(0);
}

let serveur = null;
function arreter(code) {
  if (arretEnCours) return;
  arretEnCours = true;
  dire("Arrêt de Rivtek Gestion…");
  try { serveur?.kill(); } catch { /* déjà arrêté */ }
  try { etapeEnCours?.kill(); } catch { /* déjà arrêtée */ }
  try { arreterBase(); } catch (e) { dire(`Arrêt de la base : ${e.message}`); }
  dire("Arrêtée.");
  process.exit(code);
}
// SIGHUP : fenêtre noire fermée avec la croix. Windows laisse alors quelques secondes au lanceur ; l'application et la base
// tournent dans leur propre console cachée, elles ne sont donc pas coupées en même temps que lui.
for (const s of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) process.on(s, () => arreter(0));

async function demarrer() {
  if (WIN) process.title = "Rivtek Gestion (démo) - garder cette fenêtre ouverte";
  dire(`Données : ${DONNEES}`);
  // Aucun autre lanceur ne tourne (verrou pris) : une application qui garde encore son port est un reste d'un arrêt forcé.
  await arreterAncienneApplication();
  // La fenêtre s'ouvre tout de suite sur la page d'attente, au lieu de rien pendant le démarrage.
  const dejaOuvert = !SANS_NAVIGATEUR && (await ouvrirAttente());
  if (dejaOuvert) ouvrirNavigateur();

  // 1. Base : création au premier lancement (base intégrée seulement).
  if (BASE_EXTERNE) dire("Base de données : serveur PostgreSQL choisi à l'installation.");
  if (!BASE_EXTERNE && !fs.existsSync(path.join(BASE, "PG_VERSION"))) {
    dire("Première ouverture : création de la base de données (quelques secondes)…");
    const pw = path.join(DONNEES, "pw.tmp");
    fs.writeFileSync(pw, conf.motDePasseBase);
    const r = await lancerSansBloquer(path.join(PG_BIN, "initdb" + EXE), ["-D", BASE, "-U", "caisse", "-A", "scram-sha-256", `--pwfile=${pw}`, "-E", "UTF8", "--no-locale"]);
    fs.rmSync(pw, { force: true });
    fs.writeFileSync(path.join(JOURNAUX, "initdb.log"), (r.stdout ?? "") + (r.stderr ?? ""));
    if (r.status !== 0) throw new Error(`Création de la base impossible (voir ${path.join(JOURNAUX, "initdb.log")})`);
  }

  // 2. Base : démarrage (seulement sur ce poste, pas sur le réseau).
  if (!BASE_EXTERNE && lancer(PG_CTL, ["status", "-D", BASE]).status !== 0) {
    fs.rmSync(PID_BASE, { force: true });
    dire("Démarrage de la base de données…");
    // Aucune sortie transmise. Un tube serait hérité par le serveur et pg_ctl ne rendrait jamais la main ; un fichier
    // ferait partager la fenêtre noire, et la fermer couperait la base brutalement. Le détail est dans base.log (-l).
    const r = await lancerSansBloquer(PG_CTL, ["start", "-w", "-t", "60", "-D", BASE, "-l", path.join(JOURNAUX, "base.log"), "-o", `-p ${conf.portBase} -h 127.0.0.1`], { stdio: "ignore" });
    if (r.status !== 0) throw new Error(`La base ne démarre pas (code ${r.status}, voir ${path.join(JOURNAUX, "base.log")})`);
  }

  const env = {
    ...process.env,
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    // Heure du PC pour les dates, tickets et journées de caisse (src/lib/fuseau.ts), pas l'heure de Paris.
    NEXT_PUBLIC_FUSEAU: "local",
    DATABASE_URL,
    SESSION_SECRET: conf.secretSession,
    PORT: String(conf.portApp),
    // Serveur : ouvert aux postes de caisse du réseau local ; sinon ce PC seulement.
    // L'application n'écoute que ce PC. Serveur : les caisses passent par l'accès chiffré (https, portReseau).
    HOSTNAME: "127.0.0.1",
    // La caisse suit l'heure du PC : tickets, début de la journée, périodes (GYL 19 déc.).
    CAISSE_FUSEAU: process.env.CAISSE_FUSEAU || Intl.DateTimeFormat().resolvedOptions().timeZone,
    // Active « Quitter et arrêter le serveur » dans l'appli (elle appelle <url>/arreter, géré plus haut).
    // Pas sur un serveur : une caisse du réseau ne doit pas pouvoir arrêter le serveur central.
    ...(SERVEUR_RESEAU ? {} : { CAISSE_CONTROLE_URL: `http://127.0.0.1:${conf.portControle}` }),
    // Sauvegardes et fichiers d'échange dans le dossier des données : ils survivent à une mise à jour ou une désinstallation.
    SAUVEGARDE_DIR: process.env.SAUVEGARDE_DIR || path.join(DONNEES, "sauvegardes"),
    ECHANGES_DOSSIER: process.env.ECHANGES_DOSSIER || path.join(DONNEES, "echanges"),
    // Poste à soi : le gérant peut choisir un autre dossier de sauvegarde (ex. disque externe).
    SAUVEGARDE_DOSSIER_LIBRE: process.env.SAUVEGARDE_DOSSIER_LIBRE || "1",
  };

  // 3. Base « caisse » et tables (mises à jour à chaque lancement, données conservées).
  const etape = async (fichier, libelle, extra = []) => {
    const r = await lancerSansBloquer(NODE, [path.join(APP, fichier), ...extra], { cwd: APP, env });
    fs.appendFileSync(path.join(JOURNAUX, "installation.log"), `--- ${new Date().toISOString()} ${fichier}\n${r.stdout ?? ""}${r.stderr ?? ""}`);
    if (r.status !== 0) throw new Error(`${libelle} : échec (voir ${path.join(JOURNAUX, "installation.log")})\n${(r.stderr ?? "").slice(-800)}`);
  };
  if (!BASE_EXTERNE) await etape("creer-base.mjs", "Création de la base");
  avancement.etape = 1;
  dire("Mise à jour des tables…");
  await etape("migrate.mjs", "Mise à jour des tables");

  // 4. Espaces de démonstration, une seule fois.
  avancement.etape = 2;
  const marque = path.join(DONNEES, "demo-creee");
  if (conf.demo !== false && !fs.existsSync(marque)) {
    dire("Création des 3 espaces de démonstration (détail, restauration, services)…");
    await etape("demo.mjs", "Espaces de démonstration");
    fs.writeFileSync(marque, new Date().toISOString());
  }

  // 5. Application.
  avancement.etape = 3;
  dire("Démarrage de l'application…");
  await fermerAttente();
  // Sorties par des tubes, pas un fichier transmis : l'application a ainsi sa console cachée et ne renomme plus la fenêtre noire.
  serveur = spawn(NODE, [path.join(APP, "server.js")], { cwd: APP, env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  const sortie = fs.createWriteStream(path.join(JOURNAUX, "application.log"), { flags: "a" });
  serveur.stdout.pipe(sortie, { end: false });
  serveur.stderr.pipe(sortie, { end: false });
  let prete = false;
  serveur.on("exit", (c) => { if (prete && !arretEnCours) { dire(`L'application s'est arrêtée (code ${c}). Voir ${path.join(JOURNAUX, "application.log")}`); arreter(1); } });
  for (let i = 0; i < 120 && serveur.exitCode === null && !(await appRepond()); i++) await pause(500);
  prete = serveur.exitCode === null && (await appRepond());
  if (!prete) throw new Error("L'application ne répond pas (voir application.log)");

  dire("");
  dire("Rivtek Gestion est prêt.");
  dire(`  Back office : ${URL_APP}/app       Caisse : ${URL_APP}/caisse`);
  if (SERVEUR_RESEAU) await ouvrirAccesChiffre(etape);
  dire("  Comptes de démo (mot de passe demo1234) : demo-detail@caisse.test, demo-resto@caisse.test, demo-services@caisse.test");
  dire("  Pour tout arrêter : fermer cette fenêtre ou le raccourci « Arrêter Rivtek Gestion ».");
  dire("  Pour repartir de zéro : menu Démarrer > Rivtek Gestion (démo) > « Réinitialiser la démonstration ».");
  if (!dejaOuvert) ouvrirNavigateur();
}

// ---- Serveur : accès chiffré des postes de caisse (https), certificat créé à la première ouverture ----
// Relais TLS devant l'application : https://<ce PC>:portReseau -> http://127.0.0.1:portApp.
// Seuls les postes APPAIRÉS passent : chacun a reçu un jeton à l'appairage (en-tête x-rivtek-jeton), révocable.
// Appairage (POST /_rivtek/appairage) : le code secret affiché sur le serveur n'est jamais envoyé sur le réseau.
// La caisse prouve qu'elle le connaît (HMAC lié à l'empreinte du certificat qu'elle voit : un intermédiaire
// avec un autre certificat est refusé), le serveur prouve à son tour qu'il le connaît, puis la caisse retient
// l'empreinte du certificat. Essais limités (5 erreurs par adresse : 15 min de blocage ; 20 erreurs par heure en tout).
const ALPHABET_CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const normaliserCode = (c) => String(c ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
function lireAppairage() {
  const f = path.join(DONNEES, "certificat", "appairage.json");
  let a = null;
  try { a = JSON.parse(fs.readFileSync(f, "utf8")); } catch { /* premier lancement */ }
  a ??= {};
  if (!a.code) {
    // Code secret : 12 caractères tirés au hasard (60 bits), sans lettres ambiguës (O/0, I/1).
    const brut = Array.from({ length: 12 }, () => ALPHABET_CODE[randomInt(ALPHABET_CODE.length)]).join("");
    a.code = brut.match(/.{4}/g).join("-");
  }
  a.postes ??= [];
  return a;
}
function ecrireAppairage(a) {
  const f = path.join(DONNEES, "certificat", "appairage.json");
  fs.writeFileSync(f, JSON.stringify(a, null, 2), { mode: 0o600 });
}
const hmac = (cle, txt) => createHmac("sha256", cle).update(txt).digest("hex");
const egal = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };

// ---- Pare-feu intégré du serveur (indépendant du pare-feu Windows) ----
// 1. Réseau local seulement : adresses privées (192.168.x, 10.x, 172.16-31.x, fe80::, fd00::) ; Internet refusé
//    (pareFeu.reseauxPublics = true dans config.json pour l'ouvrir, déconseillé).
// 2. Liste blanche facultative : pareFeu.adressesAutorisees = ["192.168.1.20", ...] dans config.json.
// 3. Débit : 1200 demandes par minute et 30 connexions simultanées par adresse.
// 4. Blocage 15 min d'une adresse après 5 appairages ratés ou 20 refus « poste non appairé » en 10 min.
// 5. Journal des refus : journaux/pare-feu.log. La base, elle, n'écoute que ce PC (127.0.0.1), jamais le réseau.
const PARE_FEU = { reseauxPublics: false, adressesAutorisees: [], ...(conf.pareFeu ?? {}) };
const journalPareFeu = fs.createWriteStream(path.join(JOURNAUX, "pare-feu.log"), { flags: "a" });
const dernierRefus = new Map();
function refusPareFeu(ip, motif) {
  const cle = ip + motif;
  if (Date.now() - (dernierRefus.get(cle) ?? 0) < 60e3) return; // une ligne par minute et par motif
  dernierRefus.set(cle, Date.now());
  journalPareFeu.write(`${new Date().toISOString()} ${ip} refusé : ${motif}${os.EOL}`);
}
const ipPropre = (ip) => String(ip ?? "").replace(/^::ffff:/, "");
function reseauPrive(ip) {
  const a = ipPropre(ip);
  if (/^(10\.|192\.168\.|127\.|169\.254\.)/.test(a) || /^172\.(1[6-9]|2\d|3[01])\./.test(a)) return true;
  if (/^(::1$|fe[89ab][0-9a-f]:|f[cd][0-9a-f]{2}:)/i.test(a)) return true;
  return false;
}
// Adresses de test réservées (RFC 5737) acceptées comme locales : réseaux d'essai.
const reseauTest = (ip) => /^(192\.0\.2\.|198\.51\.100\.|203\.0\.113\.)/.test(ipPropre(ip));
const compteurs = new Map(); // ip -> { minute, demandes, connexions, refus, refusDebut, bloqueJusqua }
function etatIp(ip) {
  let e = compteurs.get(ip);
  if (!e) { e = { minute: 0, demandes: 0, connexions: 0, refus: 0, refusDebut: 0, bloqueJusqua: 0 }; compteurs.set(ip, e); }
  return e;
}
function bloquer(ip, motif) {
  etatIp(ip).bloqueJusqua = Date.now() + 15 * 60e3;
  journalPareFeu.write(`${new Date().toISOString()} ${ip} BLOQUÉ 15 min : ${motif}${os.EOL}`);
  dire(`Pare-feu : ${ip} bloqué 15 minutes (${motif}).`);
}
function compterRefus(ip) {
  const e = etatIp(ip);
  if (Date.now() - e.refusDebut > 10 * 60e3) { e.refus = 0; e.refusDebut = Date.now(); }
  if (++e.refus >= 20) bloquer(ip, "trop de demandes sans appairage");
}
// Contrôle à l'ouverture de la connexion (avant même le chiffrement) : renvoie un motif de refus ou null.
function filtrerConnexion(ip) {
  const e = etatIp(ip);
  if (e.bloqueJusqua > Date.now()) return "adresse bloquée";
  if (PARE_FEU.adressesAutorisees.length && !PARE_FEU.adressesAutorisees.includes(ipPropre(ip))) return "hors liste des adresses autorisées";
  if (!PARE_FEU.reseauxPublics && !reseauPrive(ip) && !reseauTest(ip)) return "adresse hors réseau local";
  if (e.connexions >= 30) return "trop de connexions simultanées";
  return null;
}
function filtrerDemande(ip) {
  const e = etatIp(ip);
  const m = Math.floor(Date.now() / 60e3);
  if (e.minute !== m) { e.minute = m; e.demandes = 0; }
  return ++e.demandes > 1200 ? "plus de 1200 demandes par minute" : null;
}
setInterval(() => { const t = Date.now(); for (const [ip, e] of compteurs) if (!e.connexions && e.bloqueJusqua < t && t - e.refusDebut > 3600e3 && e.minute < Math.floor(t / 60e3) - 60) compteurs.delete(ip); }, 600e3).unref();

async function ouvrirAccesChiffre(etape) {
  const dossier = path.join(DONNEES, "certificat");
  if (!fs.existsSync(path.join(dossier, "certificat.pem"))) {
    dire("Création du certificat du serveur (liaison chiffrée avec les caisses)…");
    await etape("certificat.mjs", "Certificat du serveur", [dossier]);
  }
  const cle = fs.readFileSync(path.join(dossier, "cle.pem"));
  const cert = fs.readFileSync(path.join(dossier, "certificat.pem"));
  const empreinte = new X509Certificate(cert).fingerprint256.replace(/:/g, "");
  let appairage = lireAppairage();
  ecrireAppairage(appairage);
  const erreurs = new Map(); // adresse -> { n, jusqua }
  const noncesVus = new Set();
  let erreursHeure = { n: 0, debut: Date.now() };

  const repondre = (res, code, corps, type = "application/json") => {
    res.writeHead(code, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store", "x-content-type-options": "nosniff" });
    res.end(typeof corps === "string" ? corps : JSON.stringify(corps));
  };
  function appairer(req, res) {
    const ip = req.socket.remoteAddress ?? "?";
    const e = erreurs.get(ip);
    if (Date.now() - erreursHeure.debut > 3600e3) erreursHeure = { n: 0, debut: Date.now() };
    if ((e && e.jusqua > Date.now()) || erreursHeure.n >= 20) return repondre(res, 429, { erreur: "Trop d'essais : attendre 15 minutes." });
    let corps = "";
    req.setEncoding("utf8");
    req.on("data", (d) => { corps += d; if (corps.length > 4096) req.destroy(); });
    req.on("end", () => {
      let q;
      try { q = JSON.parse(corps); } catch { return repondre(res, 400, { erreur: "Demande illisible." }); }
      appairage = lireAppairage();
      const code = normaliserCode(appairage.code);
      const nonce = String(q.nonce ?? "");
      // Une preuve ne sert qu'une fois (rejeu refusé).
      if (noncesVus.has(nonce)) return repondre(res, 403, { erreur: "Demande déjà utilisée." });
      noncesVus.add(nonce);
      if (noncesVus.size > 5000) noncesVus.clear();
      if (!/^[0-9a-f]{32,64}$/.test(nonce) || !egal(String(q.preuve ?? ""), hmac(code, `caisse|${empreinte}|${nonce}`))) {
        const n = (e?.jusqua > Date.now() ? 0 : e?.n ?? 0) + 1;
        erreurs.set(ip, { n: n >= 5 ? 0 : n, jusqua: n >= 5 ? Date.now() + 15 * 60e3 : 0 });
        refusPareFeu(ip, "code d'appairage incorrect");
        if (n >= 5) bloquer(ip, "5 codes d'appairage incorrects");
        erreursHeure.n++;
        dire(`Appairage refusé (code incorrect) depuis ${ip}.`);
        return repondre(res, 403, { erreur: "Code d'appairage incorrect." });
      }
      erreurs.delete(ip);
      const jeton = randomBytes(32).toString("hex");
      const poste = { id: randomBytes(6).toString("hex"), nom: String(q.nom ?? "").slice(0, 60) || ip, adresse: ip, date: new Date().toISOString(), jeton: createHash("sha256").update(jeton).digest("hex") };
      appairage.postes.push(poste);
      ecrireAppairage(appairage);
      dire(`Poste de caisse appairé : ${poste.nom} (${ip}).`);
      repondre(res, 200, { jeton, preuve: hmac(code, `serveur|${empreinte}|${nonce}`) });
    });
  }
  const jetonValide = (j) => {
    if (!j || !/^[0-9a-f]{64}$/.test(j)) return false;
    const h = createHash("sha256").update(j).digest("hex");
    return appairage.postes.some((p) => egal(p.jeton, h));
  };
  setInterval(() => { try { appairage = lireAppairage(); } catch { /* rien */ } }, 10e3).unref(); // postes retirés ou nouveau code (application de bureau)

  const relais = https.createServer({ key: cle, cert, minVersion: "TLSv1.2", headersTimeout: 20e3, requestTimeout: 120e3 }, (req, res) => {
    const ip = req.socket.remoteAddress ?? "?";
    const tropVite = filtrerDemande(ip);
    if (tropVite) { refusPareFeu(ip, tropVite); return repondre(res, 429, { erreur: "Trop de demandes." }); }
    if (req.url === "/_rivtek/appairage" && req.method === "POST") return appairer(req, res);
    if (req.url?.startsWith("/_rivtek/")) return repondre(res, 404, { erreur: "Inconnu." });
    if (!jetonValide(String(req.headers["x-rivtek-jeton"] ?? ""))) {
      refusPareFeu(ip, "poste non appairé");
      compterRefus(ip);
      return repondre(res, 403, "<!doctype html><meta charset=utf-8><title>Rivtek Gestion</title><p>Poste non appairé : accès refusé. Utiliser l'application Rivtek Gestion installée en « Poste de caisse ».</p>", "text/html");
    }
    const entetes = { ...req.headers, "x-forwarded-proto": "https", "x-forwarded-for": req.socket.remoteAddress ?? "" };
    delete entetes["x-rivtek-jeton"];
    const amont = http.request({ host: "127.0.0.1", port: conf.portApp, method: req.method, path: req.url, headers: entetes }, (r) => {
      res.writeHead(r.statusCode ?? 502, { ...r.headers, "strict-transport-security": "max-age=31536000" });
      r.pipe(res);
    });
    amont.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    req.pipe(amont);
  });
  // Pare-feu : filtrage dès l'ouverture de la connexion TCP (avant le chiffrement).
  relais.on("connection", (sock) => {
    const ip = sock.remoteAddress ?? "?";
    const motif = filtrerConnexion(ip);
    if (motif) { refusPareFeu(ip, motif); sock.destroy(); return; }
    const e = etatIp(ip);
    e.connexions++;
    sock.once("close", () => { e.connexions--; });
  });
  relais.on("tlsClientError", (_e, sock) => refusPareFeu(sock.remoteAddress ?? "?", "échec du chiffrement (TLS)"));
  await new Promise((ok, ko) => { relais.once("error", ko); relais.listen(conf.portReseau, "0.0.0.0", ok); })
    .catch((e) => { throw new Error(`Accès des caisses impossible sur le port ${conf.portReseau} (${e.code ?? e.message})`); });
  const adresses = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal).map((i) => `https://${i.address}:${conf.portReseau}`);
  // Pour l'application (zone de notification) : adresse et code à taper sur les caisses.
  fs.writeFileSync(path.join(DONNEES, "appairage.json"), JSON.stringify({ adresses, code: appairage.code, postes: appairage.postes.map(({ jeton, ...p }) => p) }, null, 2), { mode: 0o600 });
  dire(`  Adresse à donner aux postes de caisse : ${adresses.join("  ou  ") || "(pas de réseau)"}`);
  dire(`  Code d'appairage des caisses : ${appairage.code} (${appairage.postes.length} poste(s) appairé(s))`);
}

demarrer().catch(async (e) => {
  if (arretEnCours) return;
  dire(`ERREUR : ${e.message}`);
  dire(`Journaux : ${JOURNAUX}`);
  if (SANS_NAVIGATEUR || !WIN) return arreter(1);
  // L'échec s'affiche dans la page d'attente : la fenêtre noire est réduite, on ne l'y verrait pas.
  avancement.erreur = `${e.message.split("\n")[0]}. Relancer avec l'icône du bureau ; si cela se reproduit, envoyer le dossier ${JOURNAUX}.`;
  try { serveur?.kill(); } catch { /* déjà arrêté */ }
  for (let i = 0; i < 5 && !attente.listening && !(await ouvrirAttente()); i++) await pause(1000);
  spawn("cmd", ["/c", "pause"], { stdio: "inherit" }).on("exit", () => arreter(1));
});
