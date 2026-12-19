// Mise à jour de Rivtek Gestion (démonstration) déjà installée, SANS réinstaller ni perdre les données.
//
//   node mise-a-jour.mjs --appliquer <dossier_nouvelle_version> <dossier_installation>
//       1. arrête le logiciel, 2. sauvegarde le programme (app, lanceur) et la base (copie à froid),
//       3. remplace le programme, 4. met les tables à jour (migrations), 5. en cas d'échec : retour automatique.
//   node mise-a-jour.mjs --revenir [--oui]
//       remet la version et la base d'avant la dernière mise à jour (les saisies faites depuis sont perdues).
//
// Lancé par Mise-a-jour-demo.exe (patch NSIS) ou par le raccourci « Revenir à la version d'avant la mise à jour ».
// Node.js et PostgreSQL du poste ne changent pas : le patch ne contient que l'application.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WIN = process.platform === "win32";
const EXE = WIN ? ".exe" : "";
const args = process.argv.slice(2);
const MODE = args.includes("--revenir") ? "revenir" : args.includes("--appliquer") ? "appliquer" : null;
const CONFIRME = args.includes("--oui");
const positionnels = args.filter((a) => !a.startsWith("--"));
// Dossier d'installation : 2e argument (appliquer) ou dossier de ce fichier (revenir, copié dans l'installation).
const SOURCE = MODE === "appliquer" ? path.resolve(positionnels[0] ?? "") : null;
const RACINE = path.resolve(MODE === "appliquer" ? (positionnels[1] ?? "") : path.dirname(fileURLToPath(import.meta.url)));
const DONNEES = process.env.CAISSE_DONNEES || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), ".local", "share"), "CaisseWebTest");
const BASE = path.join(DONNEES, "base");
const SAUVEGARDES = path.join(DONNEES, "avant-mise-a-jour");
const JOURNAUX = path.join(DONNEES, "journaux");
const PG_BIN = path.join(RACINE, "pgsql", "bin");
const NODE = WIN ? path.join(RACINE, "node", "node.exe") : process.execPath;
const GARDER = 3; // sauvegardes d'avant mise à jour conservées
// Ce que la mise à jour remplace dans le dossier d'installation (node et pgsql ne bougent pas).
const FICHIERS = ["lanceur.mjs", "LISEZMOI.txt", "caisse.ico"];
// Dossiers remplacés en entier : l'application et, depuis le 19 déc., l'application de bureau (Electron).
const DOSSIERS = ["app", "bureau"];
function copierDossiers(de, vers) {
  for (const d of DOSSIERS) if (fs.existsSync(path.join(de, d))) fs.cpSync(path.join(de, d), path.join(vers, d), { recursive: true });
}
async function remplacerDossiers(de) {
  for (const d of DOSSIERS) {
    // Absent de la source (sauvegarde d'avant le 19 déc.) : on garde l'application de bureau en place,
    // elle fonctionne aussi avec l'ancienne version (raccourcis inchangés).
    if (!fs.existsSync(path.join(de, d))) continue;
    await supprimer(path.join(RACINE, d));
    fs.cpSync(path.join(de, d), path.join(RACINE, d), { recursive: true });
  }
}

fs.mkdirSync(JOURNAUX, { recursive: true });
const journal = path.join(JOURNAUX, "mise-a-jour.log");
function dire(msg) {
  const l = `[${new Date().toLocaleString("fr-FR")}] ${msg}`;
  console.log(l);
  fs.appendFileSync(journal, l + os.EOL);
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
function lancer(cmd, a, opts = {}) {
  const r = spawnSync(cmd, a, { encoding: "utf8", windowsHide: true, ...opts });
  if (r.error) throw r.error;
  return r;
}
async function supprimer(d) {
  for (let i = 0; i < 15; i++) {
    try { fs.rmSync(d, { recursive: true, force: true }); return; } catch { await pause(1000); }
  }
  throw new Error(`Impossible de supprimer ${d} (fichier encore ouvert ? fermer Rivtek Gestion et recommencer)`);
}
function taille(p) {
  let t = 0;
  for (const e of fs.readdirSync(p, { withFileTypes: true, recursive: true })) {
    if (e.isFile()) { try { t += fs.statSync(path.join(e.parentPath ?? e.path, e.name)).size; } catch { /* rien */ } }
  }
  return t;
}
function lireConf() {
  try { return JSON.parse(fs.readFileSync(path.join(DONNEES, "config.json"), "utf8")); } catch { return null; }
}
function controleRepond(port) {
  return new Promise((ok) => {
    const req = http.get({ host: "127.0.0.1", port, path: "/", timeout: 1500 }, (r) => { r.resume(); ok(true); });
    req.on("error", () => ok(false));
    req.on("timeout", () => { req.destroy(); ok(false); });
  });
}

const PG_CTL = path.join(PG_BIN, "pg_ctl" + EXE);
const PID_BASE = path.join(BASE, "postmaster.pid");
// postmaster.pid seul ne prouve rien : il reste en place quand la base a été coupée brutalement (fenêtre noire fermée, PC éteint).
function baseEnMarche() {
  return fs.existsSync(PID_BASE) && lancer(PG_CTL, ["status", "-D", BASE]).status === 0;
}

// Application restée seule en marche après un lanceur tué de force : elle garde son port (3210) et verrouille
// ses fichiers sous Windows. On n'arrête qu'un processus node qui écoute ce port, jamais un autre programme.
function pidSurPort(port) {
  if (WIN) {
    const r = spawnSync("netstat", ["-ano", "-p", "TCP"], { encoding: "utf8", windowsHide: true });
    for (const l of (r.stdout || "").split(/\r?\n/)) {
      const m = l.trim().split(/\s+/);
      if (m[0] === "TCP" && (m[1] === `127.0.0.1:${port}` || m[1] === `0.0.0.0:${port}`) && m[3] === "LISTENING") return Number(m[4]) || null;
    }
    return null;
  }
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
async function arreterAncienneApplication(port) {
  const pid = pidSurPort(port);
  if (!pid) return;
  const nom = nomProcessus(pid);
  if (!/^(node(\.exe)?|next-server.*)$/.test(nom)) throw new Error(`Le port ${port} est pris par un autre programme (${nom || "inconnu"}, n° ${pid}). Le fermer puis relancer la mise à jour.`);
  dire(`Application restée en marche (n° ${pid}) : arrêt.`);
  if (WIN) spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true });
  else { try { process.kill(pid, "SIGKILL"); } catch { /* déjà arrêtée */ } }
  for (let i = 0; i < 20 && nomProcessus(pid) === nom; i++) await pause(500);
}

// Arrête le logiciel (lanceur en cours et base), et vérifie qu'il l'est vraiment.
async function arreterCaisse() {
  const lanceur = path.join(RACINE, "lanceur.mjs");
  if (fs.existsSync(lanceur)) lancer(NODE, [lanceur, "--arreter"], { cwd: RACINE, timeout: 60000 });
  const conf = lireConf();
  for (let i = 0; i < 30; i++) {
    const enMarche = (conf && (await controleRepond(conf.portControle ?? 3211))) || baseEnMarche();
    if (!enMarche) { fs.rmSync(PID_BASE, { force: true }); await arreterAncienneApplication(conf?.portApp ?? 3210); return; }
    if (i === 10 && baseEnMarche()) lancer(PG_CTL, ["stop", "-D", BASE, "-m", "fast", "-w", "-t", "30"]);
    await pause(1000);
  }
  throw new Error("Rivtek Gestion ne s'arrête pas. Le fermer (fenêtre noire ou « Arrêter Rivtek Gestion ») puis relancer la mise à jour.");
}

// Démarre la base le temps des migrations (comme le lanceur), puis l'arrête.
function demarrerBase(conf) {
  const sortie = fs.openSync(path.join(JOURNAUX, "pg_ctl.log"), "a");
  const r = lancer(path.join(PG_BIN, "pg_ctl" + EXE), ["start", "-w", "-t", "60", "-D", BASE, "-l", path.join(JOURNAUX, "base.log"), "-o", `-p ${conf.portBase} -h 127.0.0.1`], { stdio: ["ignore", sortie, sortie] });
  fs.closeSync(sortie);
  if (r.status !== 0) throw new Error("La base ne démarre pas (voir journaux/base.log)");
}
function arreterBase() {
  if (baseEnMarche()) lancer(PG_CTL, ["stop", "-D", BASE, "-m", "fast", "-w", "-t", "30"]);
}
function migrer(conf) {
  const env = { ...process.env, NODE_ENV: "production", DATABASE_URL: `postgres://caisse:${conf.motDePasseBase}@127.0.0.1:${conf.portBase}/caisse` };
  const app = path.join(RACINE, "app");
  for (const f of ["creer-base.mjs", "migrate.mjs"]) {
    const r = lancer(NODE, [path.join(app, f)], { cwd: app, env, timeout: 300000 });
    fs.appendFileSync(journal, `--- ${f}\n${r.stdout ?? ""}${r.stderr ?? ""}\n`);
    if (r.status !== 0) throw new Error(`Mise à jour des tables (${f}) en échec :\n${(r.stderr || r.stdout || "").slice(-800)}`);
  }
}

// Version affichée par Windows (Applications installées) : elle suit un retour en arrière. Rien à faire pour un essai isolé.
function versionWindows(libelle) {
  if (!WIN || process.env.CAISSE_DONNEES) return;
  const cle = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\CaisseWebTest";
  try {
    const numero = /(\d+\.\d+\.\d+)/.exec(lancer("reg", ["query", cle, "/v", "DisplayVersion"]).stdout ?? "")?.[1];
    if (numero) lancer("reg", ["add", cle, "/v", "DisplayVersion", "/t", "REG_SZ", "/d", `${numero} (${libelle})`, "/f"]);
  } catch { /* affichage seulement */ }
}

// Remet une sauvegarde d'avant mise à jour (programme + base).
async function restaurer(dossier) {
  const infos = JSON.parse(fs.readFileSync(path.join(dossier, "infos.json"), "utf8"));
  await remplacerDossiers(dossier);
  for (const f of FICHIERS) if (fs.existsSync(path.join(dossier, f))) fs.copyFileSync(path.join(dossier, f), path.join(RACINE, f));
  if (infos.base) {
    await supprimer(BASE);
    fs.cpSync(path.join(dossier, "base"), BASE, { recursive: true });
    // PostgreSQL refuse un dossier de données lisible par tous (Linux, macOS) ; sans effet sous Windows.
    if (!WIN) fs.chmodSync(BASE, 0o700);
  }
  fs.writeFileSync(path.join(RACINE, "version-installee.txt"), infos.versionAvant ?? "version d'origine");
  versionWindows(infos.versionAvant ?? "version d'origine");
}

function sauvegardesExistantes() {
  if (!fs.existsSync(SAUVEGARDES)) return [];
  return fs.readdirSync(SAUVEGARDES).filter((d) => fs.existsSync(path.join(SAUVEGARDES, d, "infos.json"))).sort();
}

async function appliquer() {
  const nouvelle = JSON.parse(fs.readFileSync(path.join(SOURCE, "version.json"), "utf8"));
  dire(`=== Mise à jour vers : ${nouvelle.libelle}`);
  dire(`Installation : ${RACINE}`);
  dire(`Données : ${DONNEES}`);
  for (const p of ["lanceur.mjs", "app", "pgsql", "node"]) {
    if (!fs.existsSync(path.join(RACINE, p))) throw new Error(`Démonstration de Rivtek Gestion introuvable dans ${RACINE} (${p} manque). Installer d'abord le setup de démonstration.`);
  }
  const avecBase = fs.existsSync(path.join(BASE, "PG_VERSION"));
  const conf = lireConf();
  if (avecBase && !conf) throw new Error(`config.json introuvable dans ${DONNEES} : mise à jour impossible sans le mot de passe de la base.`);

  dire("1/5 Arrêt de Rivtek Gestion…");
  await arreterCaisse();

  // Place libre : la sauvegarde copie le programme et la base.
  const besoin = (taille(path.join(RACINE, "app")) + (avecBase ? taille(BASE) : 0)) * 1.2 + taille(path.join(SOURCE, "app"));
  try {
    const st = fs.statfsSync(DONNEES);
    if (st.bavail * st.bsize < besoin) throw new Error(`Pas assez de place sur le disque (il faut environ ${Math.ceil(besoin / 1e6)} Mo).`);
  } catch (e) { if (String(e.message).startsWith("Pas assez")) throw e; }

  const horodatage = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
  const dossier = path.join(SAUVEGARDES, horodatage);
  dire(`2/5 Sauvegarde du programme${avecBase ? " et de la base" : ""} dans ${dossier}…`);
  fs.mkdirSync(dossier, { recursive: true });
  copierDossiers(RACINE, dossier);
  for (const f of FICHIERS) if (fs.existsSync(path.join(RACINE, f))) fs.copyFileSync(path.join(RACINE, f), path.join(dossier, f));
  if (avecBase) fs.cpSync(BASE, path.join(dossier, "base"), { recursive: true });
  let versionAvant = "version d'origine (setup)";
  try { versionAvant = fs.readFileSync(path.join(RACINE, "version-installee.txt"), "utf8").trim() || versionAvant; } catch { /* setup d'origine */ }
  // infos.json en dernier : une sauvegarde sans lui est incomplète et ignorée.
  fs.writeFileSync(path.join(dossier, "infos.json"), JSON.stringify({ date: new Date().toISOString(), base: avecBase, versionAvant, versionApres: nouvelle.libelle }, null, 2));

  try {
    dire("3/5 Remplacement du programme…");
    await remplacerDossiers(SOURCE);
    for (const f of FICHIERS) if (fs.existsSync(path.join(SOURCE, f))) fs.copyFileSync(path.join(SOURCE, f), path.join(RACINE, f));
    fs.copyFileSync(path.join(SOURCE, "mise-a-jour.mjs"), path.join(RACINE, "mise-a-jour.mjs"));

    if (avecBase) {
      dire("4/5 Mise à jour des tables (les données sont gardées)…");
      demarrerBase(conf);
      try { migrer(conf); } finally { arreterBase(); }
    } else {
      dire("4/5 Pas encore de base sur ce poste : elle sera créée au premier lancement.");
    }
  } catch (e) {
    dire(`ÉCHEC : ${e.message}`);
    dire("Retour automatique à la version d'avant (programme et base)…");
    try { arreterBase(); } catch { /* rien */ }
    await restaurer(dossier);
    await supprimer(dossier).catch(() => {}); // sauvegarde de cet essai inutile : rien n'a changé
    dire("Version d'avant remise : le logiciel fonctionne comme avant la mise à jour.");
    throw new Error(`La mise à jour a échoué et a été annulée. Détail dans ${journal}`);
  }

  fs.writeFileSync(path.join(RACINE, "version-installee.txt"), nouvelle.libelle);
  // On garde les 3 dernières sauvegardes d'avant mise à jour.
  const liste = sauvegardesExistantes();
  for (const d of liste.slice(0, Math.max(0, liste.length - GARDER))) await supprimer(path.join(SAUVEGARDES, d)).catch(() => {});
  dire(`5/5 Mise à jour terminée : ${nouvelle.libelle}. Sauvegarde d'avant gardée dans ${dossier}`);
}

async function revenir() {
  const liste = sauvegardesExistantes();
  if (!liste.length) { dire("Aucune sauvegarde d'avant mise à jour sur ce poste : rien à remettre."); return 1; }
  const dossier = path.join(SAUVEGARDES, liste[liste.length - 1]);
  const infos = JSON.parse(fs.readFileSync(path.join(dossier, "infos.json"), "utf8"));
  if (!CONFIRME) {
    const readline = await import("node:readline/promises");
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    console.log("");
    console.log("REVENIR À LA VERSION D'AVANT LA MISE À JOUR");
    console.log(`Sauvegarde du ${new Date(infos.date).toLocaleString("fr-FR")} : ${infos.versionAvant}`);
    console.log("Le programme ET la base reviennent à ce moment-là : les ventes et saisies faites depuis la mise à jour seront perdues.");
    const r = (await rl.question("Taper O puis Entrée pour confirmer (autre touche = annuler) : ")).trim().toLowerCase();
    rl.close();
    if (r !== "o" && r !== "oui") { dire("Retour en arrière annulé : rien n'a changé."); return 0; }
  }
  dire(`=== Retour à la version d'avant la mise à jour du ${infos.date}`);
  await arreterCaisse();
  await restaurer(dossier);
  // La sauvegarde utilisée est retirée : un 2e retour remonterait à la mise à jour encore d'avant.
  await supprimer(dossier).catch(() => {});
  dire(`Retour fait : ${infos.versionAvant}. Relancer Rivtek Gestion avec l'icône « Rivtek Gestion commerciale ».`);
  return 0;
}

try {
  if (!MODE) { console.log("Usage : node mise-a-jour.mjs --appliquer <source> <installation> | --revenir [--oui]"); process.exit(64); }
  const code = MODE === "appliquer" ? (await appliquer(), 0) : await revenir();
  if (MODE === "revenir" && WIN && !CONFIRME) { await pause(4000); }
  process.exit(code);
} catch (e) {
  dire(`ERREUR : ${e.message}`);
  if (MODE === "revenir" && WIN && !CONFIRME) spawnSync("cmd", ["/c", "pause"], { stdio: "inherit" });
  process.exit(2);
}
