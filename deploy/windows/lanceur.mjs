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
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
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
const journal = fs.createWriteStream(path.join(JOURNAUX, "lanceur.log"), { flags: "a" });
function dire(msg) {
  const l = `[${new Date().toLocaleTimeString("fr-FR")}] ${msg}`;
  console.log(l);
  journal.write(l + os.EOL);
}

// Réglages du poste : ports et secrets tirés au hasard à la première ouverture, gardés ensuite.
const FICHIER_CONF = path.join(DONNEES, "config.json");
let conf = {};
try { conf = JSON.parse(fs.readFileSync(FICHIER_CONF, "utf8")); } catch { /* première ouverture */ }
// Choix faits à l'installation (installation.json écrit par le setup) : rôle du poste, base, démonstration.
//   role : "monoposte" (défaut) | "serveur" (base centrale, ouvert au réseau local) | "caisse" (rien à démarrer ici)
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
  motDePasseBase: randomBytes(18).toString("hex"),
  secretSession: randomBytes(32).toString("hex"),
  ...conf,
};
fs.writeFileSync(FICHIER_CONF, JSON.stringify(conf, null, 2));

const URL_APP = `http://localhost:${conf.portApp}`;
const BASE_EXTERNE = conf.base === "externe" && !!conf.urlBase;
const DATABASE_URL = BASE_EXTERNE ? conf.urlBase : `postgres://caisse:${conf.motDePasseBase}@127.0.0.1:${conf.portBase}/caisse`;
const SERVEUR_RESEAU = conf.role === "serveur";
if (conf.role === "caisse" && MODE !== "arreter") {
  dire(`Poste de caisse relié au serveur ${conf.adresseServeur || "(adresse non renseignée)"} : rien à démarrer sur ce poste.`);
  process.exit(0);
}
// Caisse : lien direct du front office (après connexion, choix de la caisse de ce poste la première fois).
const PAGE = MODE === "caisse" ? "/caisse" : "/app";

function appRepond(timeout = 1500) {
  return new Promise((ok) => {
    const req = http.get({ host: "127.0.0.1", port: conf.portApp, path: "/connexion", timeout }, (r) => { r.resume(); ok(r.statusCode < 500); });
    req.on("error", () => ok(false));
    req.on("timeout", () => { req.destroy(); ok(false); });
  });
}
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

async function demanderArret() {
  await new Promise((ok) => {
    const req = http.get({ host: "127.0.0.1", port: conf.portControle, path: "/arreter", timeout: 3000 }, (r) => { r.resume(); r.on("end", ok); });
    req.on("error", ok);
    req.on("timeout", () => { req.destroy(); ok(); });
  });
  await pause(1500);
  // Base restée allumée (lanceur fermé brutalement) : on l'arrête aussi.
  if (fs.existsSync(path.join(BASE, "postmaster.pid"))) lancer(path.join(PG_BIN, "pg_ctl" + EXE), ["stop", "-D", BASE, "-m", "fast", "-w"]);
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

// ---- Un seul lanceur à la fois : le port de contrôle sert de verrou ----
let arretEnCours = false;
const controle = http.createServer((req, res) => {
  res.end("ok");
  if (req.url === "/arreter") arreter(0);
});
const verrou = await new Promise((ok) => {
  controle.once("error", () => ok(false));
  controle.listen(conf.portControle, "127.0.0.1", () => ok(true));
});
if (!verrou) {
  dire("Rivtek Gestion est déjà lancé : ouverture de la fenêtre.");
  for (let i = 0; i < 120 && !(await appRepond()); i++) await pause(1000);
  ouvrirNavigateur();
  await pause(500);
  process.exit(0);
}

let serveur = null;
let baseLanceeIci = false;
function arreter(code) {
  if (arretEnCours) return;
  arretEnCours = true;
  dire("Arrêt de Rivtek Gestion…");
  try { serveur?.kill(); } catch { /* déjà arrêté */ }
  if (baseLanceeIci || fs.existsSync(path.join(BASE, "postmaster.pid"))) {
    try { lancer(path.join(PG_BIN, "pg_ctl" + EXE), ["stop", "-D", BASE, "-m", "fast", "-w", "-t", "20"]); } catch { /* rien */ }
  }
  dire("Arrêtée.");
  process.exit(code);
}
for (const s of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) process.on(s, () => arreter(0));

async function demarrer() {
  if (WIN) process.title = "Rivtek Gestion (démo) - garder cette fenêtre ouverte";
  dire(`Données : ${DONNEES}`);

  // 1. Base : création au premier lancement (base intégrée seulement).
  if (BASE_EXTERNE) dire("Base de données : serveur PostgreSQL choisi à l'installation.");
  if (!BASE_EXTERNE && !fs.existsSync(path.join(BASE, "PG_VERSION"))) {
    dire("Première ouverture : création de la base de données (quelques secondes)…");
    const pw = path.join(DONNEES, "pw.tmp");
    fs.writeFileSync(pw, conf.motDePasseBase);
    const r = lancer(path.join(PG_BIN, "initdb" + EXE), ["-D", BASE, "-U", "caisse", "-A", "scram-sha-256", `--pwfile=${pw}`, "-E", "UTF8", "--no-locale"]);
    fs.rmSync(pw, { force: true });
    fs.writeFileSync(path.join(JOURNAUX, "initdb.log"), (r.stdout ?? "") + (r.stderr ?? ""));
    if (r.status !== 0) throw new Error(`Création de la base impossible (voir ${path.join(JOURNAUX, "initdb.log")})`);
  }

  // 2. Base : démarrage (seulement sur ce poste, pas sur le réseau).
  const pgCtl = path.join(PG_BIN, "pg_ctl" + EXE);
  if (!BASE_EXTERNE && lancer(pgCtl, ["status", "-D", BASE]).status !== 0) {
    fs.rmSync(path.join(BASE, "postmaster.pid"), { force: true });
    dire("Démarrage de la base de données…");
    // Sorties vers un fichier, pas vers un tube : sous Windows, le serveur hériterait du tube et pg_ctl ne rendrait jamais la main.
    const sortie = fs.openSync(path.join(JOURNAUX, "pg_ctl.log"), "a");
    const r = lancer(pgCtl, ["start", "-w", "-t", "60", "-D", BASE, "-l", path.join(JOURNAUX, "base.log"), "-o", `-p ${conf.portBase} -h 127.0.0.1`], { stdio: ["ignore", sortie, sortie] });
    fs.closeSync(sortie);
    if (r.status !== 0) throw new Error(`La base ne démarre pas (voir ${path.join(JOURNAUX, "base.log")} et pg_ctl.log)`);
    baseLanceeIci = true;
  }

  const env = {
    ...process.env,
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    DATABASE_URL,
    SESSION_SECRET: conf.secretSession,
    PORT: String(conf.portApp),
    // Serveur : ouvert aux postes de caisse du réseau local ; sinon ce PC seulement.
    HOSTNAME: SERVEUR_RESEAU ? "0.0.0.0" : "127.0.0.1",
    // Réseau local en http (pas de certificat) : cookie de session sans l'attribut Secure.
    ...(SERVEUR_RESEAU ? { COOKIE_NON_SECURISE: "1" } : {}),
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
  const etape = (fichier, libelle) => {
    const r = lancer(NODE, [path.join(APP, fichier)], { cwd: APP, env });
    fs.appendFileSync(path.join(JOURNAUX, "installation.log"), `--- ${new Date().toISOString()} ${fichier}\n${r.stdout ?? ""}${r.stderr ?? ""}`);
    if (r.status !== 0) throw new Error(`${libelle} : échec (voir ${path.join(JOURNAUX, "installation.log")})\n${(r.stderr ?? "").slice(-800)}`);
  };
  if (!BASE_EXTERNE) etape("creer-base.mjs", "Création de la base");
  dire("Mise à jour des tables…");
  etape("migrate.mjs", "Mise à jour des tables");

  // 4. Espaces de démonstration, une seule fois.
  const marque = path.join(DONNEES, "demo-creee");
  if (conf.demo !== false && !fs.existsSync(marque)) {
    dire("Création des 3 espaces de démonstration (détail, restauration, services)…");
    etape("demo.mjs", "Espaces de démonstration");
    fs.writeFileSync(marque, new Date().toISOString());
  }

  // 5. Application.
  dire("Démarrage de l'application…");
  const sortie = fs.openSync(path.join(JOURNAUX, "application.log"), "a");
  serveur = spawn(NODE, [path.join(APP, "server.js")], { cwd: APP, env, stdio: ["ignore", sortie, sortie], windowsHide: true });
  serveur.on("exit", (c) => { if (!arretEnCours) { dire(`L'application s'est arrêtée (code ${c}). Voir ${path.join(JOURNAUX, "application.log")}`); arreter(1); } });
  for (let i = 0; i < 120 && !(await appRepond()); i++) await pause(500);
  if (!(await appRepond())) throw new Error("L'application ne répond pas (voir application.log)");

  dire("");
  dire("Rivtek Gestion est prêt.");
  dire(`  Back office : ${URL_APP}/app       Caisse : ${URL_APP}/caisse`);
  if (SERVEUR_RESEAU) {
    const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal).map((i) => `http://${i.address}:${conf.portApp}`);
    dire(`  Adresse à donner aux postes de caisse : ${ips.join("  ou  ") || "(pas de réseau)"}`);
  }
  dire("  Comptes de démo (mot de passe demo1234) : demo-detail@caisse.test, demo-resto@caisse.test, demo-services@caisse.test");
  dire("  Pour tout arrêter : fermer cette fenêtre ou le raccourci « Arrêter Rivtek Gestion ».");
  dire("  Pour repartir de zéro : menu Démarrer > Rivtek Gestion (démo) > « Réinitialiser la démonstration ».");
  ouvrirNavigateur();
}

demarrer().catch((e) => {
  dire(`ERREUR : ${e.message}`);
  dire(`Journaux : ${JOURNAUX}`);
  if (WIN && !SANS_NAVIGATEUR) spawnSync("cmd", ["/c", "pause"], { stdio: "inherit" });
  arreter(1);
});
