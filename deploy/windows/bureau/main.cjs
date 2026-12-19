// Rivtek Gestion : application de bureau Windows (coque Electron).
// Sa propre fenêtre, son icône, son menu et son nom dans la barre des tâches ; plus de navigateur.
//
// Rôle du poste, choisi à l'installation (config.json du dossier des données, clé « role ») :
//   monoposte : base + serveur + back office + caisse sur ce PC (démarrés et arrêtés par l'application)
//   serveur   : base centrale + serveur pour le réseau + back office ; reste dans la zone de notification
//               tant qu'on ne choisit pas « Arrêter le serveur et quitter » (les caisses en dépendent)
//   caisse    : poste de caisse relié au serveur (adresseServeur) ; garde sa copie locale (file des ventes,
//               état de la chaîne NF525, pages en cache) et vend sans réseau, puis se synchronise.
//
//   "Rivtek Gestion.exe"              back office
//   "Rivtek Gestion.exe" --caisse     front office (écran de caisse)
//   "Rivtek Gestion.exe" --caisse --kiosque   front office plein écran verrouillé
"use strict";
const { app, BrowserWindow, Menu, Tray, dialog, shell, nativeImage, screen, session } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const tls = require("node:tls");
const { X509Certificate, createHmac, randomBytes, randomInt } = require("node:crypto");
const os = require("node:os");
const path = require("node:path");

const WIN = process.platform === "win32";
// Programme : <installation>\bureau\resources\app\main.cjs ; RIVTEK_RACINE pour les essais.
const RACINE = process.env.RIVTEK_RACINE || path.resolve(__dirname, "..", "..", "..");
const DONNEES = process.env.CAISSE_DONNEES || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), ".local", "share"), "CaisseWebTest");
const JOURNAUX = path.join(DONNEES, "journaux");
const ICONE = path.join(RACINE, "caisse.ico");
const ICONE_PNG = path.join(__dirname, "icone.png");
const NODE = path.join(RACINE, "node", WIN ? "node.exe" : "node");
const LANCEUR = path.join(RACINE, "lanceur.mjs");

fs.mkdirSync(JOURNAUX, { recursive: true });
function dire(msg) {
  try { fs.appendFileSync(path.join(JOURNAUX, "bureau.log"), `[${new Date().toLocaleString("fr-FR")}] ${msg}${os.EOL}`); } catch { /* rien */ }
}

// Profil Chromium dans le dossier des données (survit aux mises à jour) ; nom dans la barre des tâches.
app.setName("Rivtek Gestion");
app.setPath("userData", path.join(DONNEES, "bureau"));
if (WIN) app.setAppUserModelId("Rivtek.Gestion");

function lireConf() {
  let c = {};
  try { c = JSON.parse(fs.readFileSync(path.join(DONNEES, "config.json"), "utf8")); } catch { /* première ouverture */ }
  // Choix faits par l'installateur, pas encore repris par le lanceur.
  try { c = { ...c, ...JSON.parse(fs.readFileSync(path.join(DONNEES, "installation.json"), "utf8")) }; } catch { /* rien */ }
  return { role: "monoposte", portApp: 3210, portControle: 3211, ...c };
}
const conf = lireConf();
// web : version en ligne (installation web, SaaS) ouverte dans la fenêtre Rivtek ; rien ne tourne sur ce PC.
const ROLE = ["serveur", "caisse", "web"].includes(conf.role) ? conf.role : "monoposte";
const DISTANT = ROLE === "caisse" || ROLE === "web";
// Adresse du serveur : https par défaut (liaison chiffrée), port 3443 si rien n'est précisé.
const adresse = (a) => {
  let t = String(a || "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(t)) t = "https://" + t;
  try {
    const u = new URL(t);
    // Serveur du magasin (adresse IP ou nom de PC) sans port : port de l'accès chiffré des caisses.
    if (!u.port && u.protocol === "https:" && /^(\d+\.){3}\d+$|^[^.]+$/.test(u.hostname)) u.port = "3443";
    return u.origin;
  } catch { return t; }
};
const URL_APP = DISTANT ? adresse(conf.adresseServeur || "http://localhost:3210") : `http://localhost:${conf.portApp}`;

// Poste de caisse relié en https au serveur du magasin (certificat auto-signé du serveur) : seule l'empreinte retenue
// à l'appairage est acceptée (appairage = code affiché sur le serveur, tapé une fois sur la caisse).
// (Installation web : adresse publique en https avec un vrai certificat, vérification normale, pas d'appairage.)
const CAISSE_HTTPS_LOCAL = ROLE === "caisse" && (() => { try { const u = new URL(URL_APP); return u.protocol === "https:" && (/^(\d+\.){3}\d+$|^[^.]+$/.test(u.hostname) || u.port === "3443"); } catch { return false; } })();
function empreinte(pem) { try { return new X509Certificate(pem).fingerprint256.replace(/:/g, ""); } catch { return ""; } }
function enregistrerConf(maj) {
  const f = path.join(DONNEES, "config.json");
  let c = {};
  try { c = JSON.parse(fs.readFileSync(f, "utf8")); } catch { /* rien */ }
  Object.assign(c, maj);
  fs.writeFileSync(f, JSON.stringify(c, null, 2));
  Object.assign(conf, maj);
}
// Certificat présenté par le serveur (sans le vérifier : c'est l'empreinte qui compte).
function certificatServeur() {
  return new Promise((ok, ko) => {
    const u = new URL(URL_APP);
    const s = tls.connect({ host: u.hostname, port: Number(u.port || 443), servername: /^\d+(\.\d+){3}$/.test(u.hostname) ? undefined : u.hostname, rejectUnauthorized: false, timeout: 5000 }, () => {
      const c = s.getPeerX509Certificate?.();
      s.end();
      c ? ok(c.fingerprint256.replace(/:/g, "")) : ko(new Error("pas de certificat"));
    });
    s.on("error", ko);
    s.on("timeout", () => { s.destroy(); ko(new Error("délai dépassé")); });
  });
}
// Appairage : la caisse lit l'empreinte du serveur et demande le code affiché sur le serveur ; s'ils
// correspondent, l'empreinte est retenue. Sans réseau, on passe (la caisse vend avec sa copie locale).
async function appairer(forcer = false) {
  if (!CAISSE_HTTPS_LOCAL || (conf.empreinteServeur && conf.jetonPoste && !forcer)) return true;
  let fp;
  try { fp = await certificatServeur(); } catch (e) {
    dire(`Appairage impossible pour l'instant (${e.message}).`);
    if (!conf.empreinteServeur) await dialog.showMessageBox({ type: "warning", title: "Rivtek Gestion", message: "Serveur injoignable", detail: `Le serveur ${URL_APP} ne répond pas. Le poste de caisse doit être appairé une fois avec le réseau (serveur Rivtek Gestion démarré).` });
    return !!conf.empreinteServeur;
  }
  let message = "";
  for (let essai = 0; essai < 5; essai++) {
    const saisi = await demanderCode(message);
    if (saisi === null) return !!conf.empreinteServeur;
    const r = await echangerAppairage(fp, saisi).catch((e) => ({ erreur: e.message }));
    if (r.jeton) {
      enregistrerConf({ empreinteServeur: fp, jetonPoste: r.jeton });
      dire(`Appairé au serveur ${URL_APP} (empreinte ${fp.slice(0, 12)}…).`);
      return true;
    }
    message = r.erreur || "Appairage refusé.";
    dire(`Appairage refusé : ${message}`);
  }
  return !!conf.empreinteServeur;
}
// Échange d'appairage avec le serveur : le code n'est jamais envoyé, seulement une preuve liée au certificat vu
// (empreinte) et à un nombre tiré au hasard ; le serveur renvoie le jeton du poste et sa propre preuve.
function echangerAppairage(fp, saisi) {
  const code = String(saisi).toUpperCase().replace(/[^A-Z0-9]/g, "");
  const nonce = randomBytes(16).toString("hex");
  const hm = (t) => createHmac("sha256", code).update(t).digest("hex");
  const corps = JSON.stringify({ nonce, preuve: hm(`caisse|${fp}|${nonce}`), nom: os.hostname() });
  const u = new URL(URL_APP);
  return new Promise((ok, ko) => {
    const req = https.request({ host: u.hostname, port: Number(u.port || 443), path: "/_rivtek/appairage", method: "POST", rejectUnauthorized: false, timeout: 10000,
      headers: { "content-type": "application/json", "content-length": Buffer.byteLength(corps) } }, (res) => {
      // Même certificat que celui lu juste avant (sinon : quelqu'un s'intercale).
      const vu = res.socket.getPeerX509Certificate?.()?.fingerprint256.replace(/:/g, "");
      let t = "";
      res.setEncoding("utf8");
      res.on("data", (d) => { t += d; });
      res.on("end", () => {
        if (vu !== fp) return ok({ erreur: "Certificat du serveur changé pendant l'appairage." });
        let j = {};
        try { j = JSON.parse(t); } catch { /* rien */ }
        if (res.statusCode !== 200) return ok({ erreur: j.erreur || `Refus du serveur (${res.statusCode}).` });
        if (!j.jeton || j.preuve !== hm(`serveur|${fp}|${nonce}`)) return ok({ erreur: "Le serveur n'a pas prouvé qu'il connaît le code : appairage annulé." });
        ok({ jeton: j.jeton });
      });
    });
    req.on("error", ko);
    req.on("timeout", () => { req.destroy(new Error("délai dépassé")); });
    req.end(corps);
  });
}
function demanderCode(erreur) {
  return new Promise((ok) => {
    let fini = false;
    const w = new BrowserWindow({ width: 560, height: 300, resizable: false, minimizable: false, maximizable: false, title: "Appairer ce poste de caisse", icon: iconeFenetre(), autoHideMenuBar: true, backgroundColor: "#FFFFFF", show: false });
    w.setMenu(null);
    const html = `<!doctype html><meta charset="utf-8"><title>Appairer ce poste de caisse</title>
<style>html,body{margin:0;font:15px "Segoe UI",system-ui,sans-serif;color:#0A1726;background:#fff}
main{padding:24px 28px}h1{font-size:19px;margin:0 0 8px;color:#0E3A5F}p{margin:0 0 14px;line-height:1.45;color:#334}
form{display:flex;gap:10px;align-items:stretch}input{flex:1;font:600 20px Consolas,monospace;letter-spacing:2px;text-transform:uppercase;padding:0 12px;height:44px;border:1px solid #9bb;border-radius:6px;box-sizing:border-box;min-width:0}
input:focus{outline:2px solid #F28C28;border-color:#F28C28}button{font:inherit;height:44px;padding:0 18px;border:0;border-radius:6px;cursor:pointer;white-space:nowrap}
.ok{background:#0E3A5F;color:#fff}.non{background:#DCEBF7;color:#0E3A5F}.err{color:#b42318;font-weight:600;min-height:20px;margin:10px 0 0}
small{display:block;color:#567;margin-top:12px}</style>
<main><h1>Appairer ce poste de caisse</h1>
<p>Pour sécuriser la liaison avec le serveur <b>${URL_APP.replace(/[<>&"]/g, "")}</b>, taper le code d'appairage affiché sur le serveur (clic droit sur l'icône Rivtek Gestion près de l'horloge).</p>
<form id="f"><input id="c" maxlength="14" placeholder="XXXX-XXXX-XXXX" autofocus autocomplete="off" spellcheck="false"><button class="ok" type="submit">Appairer</button><button class="non" type="button" id="a">Annuler</button></form>
<p class="err">${String(erreur || "").replace(/[<>&"]/g, "")}</p>
<small>À faire une seule fois. Ensuite, la caisse refuse tout autre serveur que celui-ci.</small></main>
<script>f.onsubmit=e=>{e.preventDefault();location.href="rivtek-appairage://code/"+encodeURIComponent(c.value)};a.onclick=()=>{location.href="rivtek-appairage://annuler/"}</script>`;
    w.webContents.on("will-navigate", (e, url) => {
      if (!url.startsWith("rivtek-appairage://")) return;
      e.preventDefault();
      fini = true;
      const m = url.match(/^rivtek-appairage:\/\/code\/(.*)$/);
      w.destroy();
      ok(m ? decodeURIComponent(m[1]) : null);
    });
    w.on("closed", () => { if (!fini) ok(null); });
    w.once("ready-to-show", () => { w.show(); fermerAttente(); });
    w.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
  });
}

// Poste de caisse relié au serveur en http sur le réseau local : on le traite comme une origine sûre,
// sinon Chromium refuse le service worker (pages en cache pour vendre sans réseau) et le cookie de session.
if (DISTANT && !/^https:|\/\/(localhost|127\.0\.0\.1)[:/]/i.test(URL_APP + "/")) {
  app.commandLine.appendSwitch("unsafely-treat-insecure-origin-as-secure", new URL(URL_APP).origin);
}

const args = process.argv.slice(1);
const demande = (argv) => ({ caisse: argv.includes("--caisse"), kiosque: argv.includes("--kiosque") });

// Une seule application à la fois : un 2e double-clic ouvre (ou montre) la fenêtre voulue dans la première.
if (!app.requestSingleInstanceLock(demande(args))) { app.quit(); return; }
app.on("second-instance", (_e, argv, _cwd, donnees) => { if (pret) ouvrir(donnees ?? demande(argv)); else enAttente.push(donnees ?? demande(argv)); });

let pret = false;
const enAttente = [];
const fenetres = { backoffice: null, caisse: null };
let attente = null;
let tray = null;
let serveur = null;
let quitter = false;

function appRepond(timeout = 1500) {
  return new Promise((ok) => {
    const u = new URL(URL_APP);
    const req = http.get({ host: u.hostname === "localhost" ? "127.0.0.1" : u.hostname, port: u.port || 80, path: "/connexion", timeout }, (r) => { r.resume(); ok(r.statusCode < 500); });
    req.on("error", () => ok(false));
    req.on("timeout", () => { req.destroy(); ok(false); });
  });
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- Fenêtre « Démarrage… » pendant que la base et le serveur se lancent ----
function pageAttente(titre, texte, boutons = "") {
  return "data:text/html;charset=utf-8," + encodeURIComponent(`<!doctype html><meta charset="utf-8"><title>Rivtek Gestion</title>
<style>html,body{margin:0;height:100%;font:15px "Segoe UI",system-ui,sans-serif;background:#0E3A5F;color:#fff}
body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center;padding:0 24px;box-sizing:border-box}
h1{font-size:20px;font-weight:600;margin:0}p{margin:0;color:#DCEBF7;max-width:440px;line-height:1.45}
.r{width:28px;height:28px;border:3px solid #DCEBF7;border-top-color:#F28C28;border-radius:50%;animation:t 1s linear infinite}
@keyframes t{to{transform:rotate(360deg)}}button{font:inherit;padding:8px 18px;border:0;border-radius:6px;background:#F28C28;color:#0A1726;cursor:pointer;margin:0 4px}</style>
${boutons ? "" : '<div class="r"></div>'}<h1>${titre}</h1><p>${texte}</p>${boutons}`);
}
function montrerAttente(titre, texte) {
  if (!attente) {
    attente = new BrowserWindow({ width: 520, height: 300, resizable: false, minimizable: true, maximizable: false, frame: true, autoHideMenuBar: true, title: "Rivtek Gestion", icon: iconeFenetre(), show: false, backgroundColor: "#0E3A5F" });
    attente.setMenu(null);
    attente.once("ready-to-show", () => attente?.show());
    attente.on("closed", () => { attente = null; });
  }
  attente.loadURL(pageAttente(titre, texte));
}
function fermerAttente() { attente?.destroy(); attente = null; }
// Windows : l'icône .ico du setup ; ailleurs (essais Linux) : la même en PNG.
function iconeFenetre() { const i = WIN ? ICONE : ICONE_PNG; return fs.existsSync(i) ? i : undefined; }

// ---- Serveur et base locale (monoposte, serveur) : c'est le lanceur qui fait le travail ----
async function demarrerServeur() {
  // Déjà en marche avec son lanceur (fenêtre fermée de force, puis relancée) : on s'en sert.
  // L'application qui répond SANS lanceur (lanceur tué de force) est un reste : le lanceur ci-dessous l'arrête et repart proprement.
  if ((await appRepond()) && (await controleRepond())) { dire("Serveur déjà en marche."); return; }
  montrerAttente("Démarrage de Rivtek Gestion…", ROLE === "serveur" ? "Base de données centrale et serveur pour les caisses." : "Base de données et serveur de ce poste. Le premier démarrage prend environ une minute.");
  dire(`Démarrage du serveur (rôle ${ROLE}) : ${NODE} ${LANCEUR}`);
  serveur = spawn(NODE, [LANCEUR, "--sans-navigateur"], { cwd: RACINE, windowsHide: true, stdio: "ignore", env: { ...process.env, CAISSE_SANS_NAVIGATEUR: "1", CAISSE_DONNEES: DONNEES } });
  let sortie = null;
  serveur.on("exit", (code) => {
    sortie = code;
    serveur = null;
    if (quitter) return;
    // Arrêté de l'extérieur (« Arrêter Rivtek Gestion », mise à jour, « Quitter et arrêter le serveur ») : on ferme tout.
    dire(`Le serveur s'est arrêté (code ${code}).`);
    if (pret) { quitter = true; app.quit(); }
  });
  for (let i = 0; i < 240; i++) {
    if (await appRepond()) return;
    if (sortie !== null && sortie !== 0) break;
    if (sortie === 0 && !(await appRepond())) { await pause(500); continue; }
    await pause(500);
  }
  throw new Error(`Le serveur ne démarre pas. Détail dans ${path.join(JOURNAUX, "lanceur.log")}`);
}

function controleRepond() {
  return new Promise((ok) => {
    const req = http.get({ host: "127.0.0.1", port: conf.portControle, path: "/etat", timeout: 1500 }, (r) => { r.resume(); ok(true); });
    req.on("error", () => ok(false));
    req.on("timeout", () => { req.destroy(); ok(false); });
  });
}

function arreterServeur() {
  return new Promise((ok) => {
    const req = http.get({ host: "127.0.0.1", port: conf.portControle, path: "/arreter", timeout: 3000 }, (r) => { r.resume(); r.on("end", ok); });
    req.on("error", ok);
    req.on("timeout", () => { req.destroy(); ok(); });
  }).then(async () => { for (let i = 0; i < 40 && serveur; i++) await pause(250); });
}

// ---- Fenêtres de l'application ----
function ouvrir({ caisse = false, kiosque = false } = {}) {
  const cle = caisse ? "caisse" : "backoffice";
  const f = fenetres[cle];
  if (f && !f.isDestroyed()) { if (f.isMinimized()) f.restore(); f.show(); f.focus(); return f; }
  const titre = caisse ? "Rivtek Gestion — Encaissement" : "Rivtek Gestion — Gestion commerciale";
  // Toute la surface de l'écran (hors barre des tâches), puis fenêtre agrandie.
  const zone = screen.getPrimaryDisplay().workArea;
  const w = new BrowserWindow({
    x: zone.x, y: zone.y, width: zone.width, height: zone.height, minWidth: 1024, minHeight: 640, show: false, title: titre, icon: iconeFenetre(), backgroundColor: "#FFFFFF",
    kiosk: kiosque, autoHideMenuBar: caisse, // caisse : menu caché (touche Alt pour l'afficher), écran tactile
    webPreferences: { partition: caisse ? "persist:caisse" : "persist:backoffice", contextIsolation: true, sandbox: true, spellcheck: false },
  });
  fenetres[cle] = w;
  w.once("ready-to-show", () => { if (!kiosque) w.maximize(); w.show(); fermerAttente(); });
  // Titre fixe : la barre des tâches distingue toujours Back Office et Front Office.
  w.on("page-title-updated", (e) => { e.preventDefault(); w.setTitle(titre); });
  w.on("closed", () => { fenetres[cle] = null; apresFermeture(); });
  // Liens : même serveur = fenêtre de l'application (aperçus, impressions) ; ailleurs = navigateur de Windows.
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (memeServeur(url)) return { action: "allow", overrideBrowserWindowOptions: { icon: iconeFenetre(), autoHideMenuBar: true, webPreferences: { partition: caisse ? "persist:caisse" : "persist:backoffice", contextIsolation: true, sandbox: true } } };
    if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  w.webContents.on("will-navigate", (e, url) => { if (!memeServeur(url) && !url.startsWith("data:")) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  w.webContents.on("did-fail-load", (_e, code, _desc, url, principal) => {
    if (!principal || code === -3) return; // -3 = chargement annulé (navigation suivante)
    dire(`Chargement impossible (${code}) : ${url}`);
    const certificat = code === -2 || (code <= -200 && code > -300);
    if (certificat && CAISSE_HTTPS_LOCAL) {
      w.loadURL(pageAttente("Serveur non reconnu", `Le serveur ${URL_APP} ne présente pas le certificat appairé avec cette caisse : connexion refusée par sécurité. Si le serveur a été réinstallé, appairer à nouveau (menu Aide &gt; Appairer à nouveau le serveur).`, `<div><button onclick="location.href='${URL_APP}${caisse ? "/caisse" : "/app"}'">Réessayer</button></div>`));
      w.show(); fermerAttente();
      return;
    }
    w.loadURL(pageAttente("Serveur injoignable", DISTANT
      ? `Le serveur Rivtek Gestion (${URL_APP}) ne répond pas et cette page n'est pas encore en mémoire sur ce poste. Ouvrir la caisse une fois avec le réseau pour pouvoir ensuite vendre sans réseau.`
      : "L'application ne répond pas. Voir le dossier des journaux.", `<div><button onclick="location.href='${URL_APP}${caisse ? "/caisse" : "/app"}'">Réessayer</button></div>`));
    w.show(); fermerAttente();
  });
  w.loadURL(URL_APP + (caisse ? "/caisse" : "/app"));
  return w;
}
function memeServeur(url) {
  try { const a = new URL(url), b = new URL(URL_APP); return a.port === b.port && (a.hostname === b.hostname || (["localhost", "127.0.0.1"].includes(a.hostname) && ["localhost", "127.0.0.1"].includes(b.hostname))); } catch { return false; }
}
function apresFermeture() {
  if (quitter) return;
  if (Object.values(fenetres).some((f) => f && !f.isDestroyed())) return;
  // Serveur : reste en marche pour les caisses (zone de notification). Monoposte, caisse : on quitte.
  if (ROLE === "serveur") {
    tray?.displayBalloon?.({ title: "Rivtek Gestion", content: "Le serveur reste en marche pour les caisses. Clic droit sur l'icône pour l'arrêter.", iconType: "info" });
    return;
  }
  toutQuitter();
}
async function toutQuitter() {
  if (quitter) return;
  quitter = true;
  for (const f of Object.values(fenetres)) f?.destroy();
  if (!DISTANT && (serveur || (await appRepond(800)))) {
    montrerAttente("Arrêt de Rivtek Gestion…", "Arrêt du serveur et de la base de données.");
    await arreterServeur();
  }
  app.quit();
}

// ---- Menu de l'application et zone de notification ----
function menuApplication() {
  const aide = [
    { label: "Mode d'emploi", click: () => shell.openPath(fs.existsSync(path.join(RACINE, "Guide-utilisation-Rivtek-Gestion.pdf")) ? path.join(RACINE, "Guide-utilisation-Rivtek-Gestion.pdf") : path.join(RACINE, "LISEZMOI.txt")) },
    { label: "Dossier des données et journaux", click: () => shell.openPath(DONNEES) },
    ...(ROLE === "serveur" ? [{ label: "Appairer un poste de caisse…", click: afficherAppairage }, { label: "Nouveau code d'appairage…", click: nouveauCode }, { label: "Retirer un poste de caisse…", click: retirerPoste }] : []),
    ...(CAISSE_HTTPS_LOCAL ? [{ label: "Appairer à nouveau le serveur…", click: reappairer }] : []),
    { type: "separator" },
    { label: "Outils techniques", accelerator: "Ctrl+Shift+I", click: (_m, w) => w?.webContents.toggleDevTools() },
    { label: "À propos de Rivtek Gestion", click: aPropos },
  ];
  return Menu.buildFromTemplate([
    { label: "&Fichier", submenu: [
      { label: "Gestion commerciale", accelerator: "Ctrl+Shift+G", click: () => ouvrir({ caisse: false }) },
      { label: "Encaissement", accelerator: "Ctrl+Shift+E", click: () => ouvrir({ caisse: true }) },
      { type: "separator" },
      { label: "Imprimer…", accelerator: "Ctrl+P", click: (_m, w) => w?.webContents.print() },
      { type: "separator" },
      { label: DISTANT ? "Quitter" : ROLE === "serveur" ? "Arrêter le serveur et quitter" : "Quitter (arrête le serveur)", accelerator: "Ctrl+Q", click: toutQuitter },
    ] },
    { label: "&Affichage", submenu: [
      { label: "Actualiser", accelerator: "F5", click: (_m, w) => w?.webContents.reload() },
      { type: "separator" },
      { label: "Zoom avant", accelerator: "Ctrl+=", click: (_m, w) => w && w.webContents.setZoomLevel(w.webContents.getZoomLevel() + 0.5) },
      { label: "Zoom arrière", accelerator: "Ctrl+-", click: (_m, w) => w && w.webContents.setZoomLevel(w.webContents.getZoomLevel() - 0.5) },
      { label: "Taille normale", accelerator: "Ctrl+0", click: (_m, w) => w?.webContents.setZoomLevel(0) },
      { type: "separator" },
      { label: "Plein écran", accelerator: "F11", click: (_m, w) => w?.setFullScreen(!w.isFullScreen()) },
    ] },
    { label: "&Aide", submenu: aide },
  ]);
}
function aPropos() {
  let version = "";
  try { version = fs.readFileSync(path.join(RACINE, "version-installee.txt"), "utf8").trim(); } catch { /* setup d'origine */ }
  const role = { monoposte: "Poste unique (base, serveur, back office et caisse)", serveur: "Serveur (base centrale)", caisse: `Poste de caisse relié à ${URL_APP}`, web: `Version en ligne : ${URL_APP}` }[ROLE];
  dialog.showMessageBox({ type: "info", title: "À propos", message: "Rivtek Gestion", detail: `Logiciel de gestion et d'encaissement.\n${version ? `Version : ${version}\n` : ""}Rôle de ce poste : ${role}\nDonnées : ${DONNEES}`, icon: iconeFenetre() ? nativeImage.createFromPath(iconeFenetre()) : undefined });
}
// Serveur : adresse et code d'appairage à taper sur chaque poste de caisse (écrits par le lanceur).
function afficherAppairage() {
  let a = null;
  try { a = JSON.parse(fs.readFileSync(path.join(DONNEES, "appairage.json"), "utf8")); } catch { /* pas encore */ }
  dialog.showMessageBox({ type: "info", title: "Appairer un poste de caisse", icon: iconeFenetre() ? nativeImage.createFromPath(iconeFenetre()) : undefined,
    message: a ? `Code d'appairage : ${a.code}` : "Serveur en cours de démarrage",
    detail: a ? `Sur le poste de caisse, à l'installation, choisir « Poste de caisse » et taper l'adresse :\n${a.adresses.join("\n") || "(pas de réseau)"}\n\nAu premier démarrage de la caisse, taper ce code. La liaison entre la caisse et ce serveur est chiffrée ; seuls les postes appairés y ont accès.\n\nPostes appairés : ${(a.postes ?? []).map((p) => p.nom).join(", ") || "aucun"}` : "Réessayer dans quelques secondes." });
}
// Serveur : nouveau code d'appairage (l'ancien ne sert plus ; les postes déjà appairés restent) et retrait d'un poste.
const FICHIER_APPAIRAGE = path.join(DONNEES, "certificat", "appairage.json");
function lireSecret() { try { return JSON.parse(fs.readFileSync(FICHIER_APPAIRAGE, "utf8")); } catch { return null; } }
function ecrireSecret(a) {
  fs.writeFileSync(FICHIER_APPAIRAGE, JSON.stringify(a, null, 2), { mode: 0o600 });
  // Copie lisible par l'application (sans les jetons).
  let pub = {};
  try { pub = JSON.parse(fs.readFileSync(path.join(DONNEES, "appairage.json"), "utf8")); } catch { /* rien */ }
  fs.writeFileSync(path.join(DONNEES, "appairage.json"), JSON.stringify({ ...pub, code: a.code, postes: a.postes.map(({ jeton, ...p }) => p) }, null, 2), { mode: 0o600 });
}
async function nouveauCode() {
  const a = lireSecret();
  if (!a) return;
  const r = await dialog.showMessageBox({ type: "question", title: "Nouveau code d'appairage", message: "Remplacer le code d'appairage ?", detail: "L'ancien code ne permettra plus d'appairer une caisse. Les caisses déjà appairées continuent de fonctionner.", buttons: ["Remplacer le code", "Annuler"], defaultId: 0, cancelId: 1 });
  if (r.response !== 0) return;
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  a.code = Array.from({ length: 12 }, () => A[randomInt(A.length)]).join("").match(/.{4}/g).join("-");
  ecrireSecret(a);
  dire("Nouveau code d'appairage créé.");
  afficherAppairage();
}
async function retirerPoste() {
  const a = lireSecret();
  if (!a?.postes?.length) return dialog.showMessageBox({ type: "info", title: "Postes appairés", message: "Aucun poste de caisse appairé." });
  const liste = a.postes.slice(0, 8);
  const r = await dialog.showMessageBox({ type: "question", title: "Retirer un poste de caisse", message: "Quel poste ne doit plus accéder au serveur ?", detail: "Le poste retiré est refusé dans la minute ; il devra être appairé à nouveau avec le code.",
    buttons: [...liste.map((p) => `${p.nom} (${p.adresse}, ${new Date(p.date).toLocaleDateString("fr-FR")})`), "Annuler"], cancelId: liste.length });
  if (r.response >= liste.length) return;
  const p = liste[r.response];
  a.postes = a.postes.filter((x) => x.id !== p.id);
  ecrireSecret(a);
  dire(`Poste retiré : ${p.nom} (${p.adresse}).`);
}
async function reappairer() {
  if (await appairer(true)) for (const f of Object.values(fenetres)) f?.webContents.reload();
}
function creerTray() {
  const img = iconeFenetre();
  if (!img) return;
  tray = new Tray(img);
  tray.setToolTip(ROLE === "serveur" ? "Rivtek Gestion (serveur en marche)" : "Rivtek Gestion");
  const lignes = ROLE === "serveur" ? [{ label: "Appairer un poste de caisse…", click: afficherAppairage }, { label: "Nouveau code d'appairage…", click: nouveauCode }, { label: "Retirer un poste de caisse…", click: retirerPoste }] : ROLE === "caisse" && CAISSE_HTTPS_LOCAL ? [{ label: "Appairer à nouveau le serveur…", click: reappairer }] : [];
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Ouvrir la gestion commerciale", click: () => ouvrir({ caisse: false }) },
    { label: "Ouvrir l'encaissement", click: () => ouvrir({ caisse: true }) },
    ...(lignes.length ? [{ type: "separator" }, ...lignes] : []),
    { type: "separator" },
    { label: DISTANT ? "Quitter" : ROLE === "serveur" ? "Arrêter le serveur et quitter" : "Quitter (arrête le serveur)", click: toutQuitter },
  ]));
  tray.on("double-click", () => ouvrir({ caisse: false }));
}

app.on("window-all-closed", () => { /* géré par apresFermeture (le serveur reste dans la zone de notification) */ });
app.on("before-quit", (e) => { if (!quitter) { e.preventDefault(); toutQuitter(); } });

app.whenReady().then(async () => {
  Menu.setApplicationMenu(menuApplication());
  // Pas de demande de micro, caméra, géolocalisation… ; notifications et presse-papiers autorisés.
  for (const p of ["persist:backoffice", "persist:caisse"]) {
    if (CAISSE_HTTPS_LOCAL) {
      // Serveur du magasin : seul le certificat appairé est accepté (et alors tenu pour valide : service worker,
      // cookies sécurisés et copie locale fonctionnent). Les autres sites gardent la vérification normale.
      // Jeton du poste (reçu à l'appairage) joint à chaque demande vers le serveur : sans lui, le serveur refuse.
      session.fromPartition(p).webRequest.onBeforeSendHeaders({ urls: [`${URL_APP}/*`] }, (d, cb) => {
        cb({ requestHeaders: conf.jetonPoste ? { ...d.requestHeaders, "x-rivtek-jeton": conf.jetonPoste } : d.requestHeaders });
      });
      session.fromPartition(p).setCertificateVerifyProc((req, cb) => {
        if (`${req.hostname}` !== new URL(URL_APP).hostname) return cb(-3);
        cb(conf.empreinteServeur && empreinte(req.certificate.data) === conf.empreinteServeur ? 0 : -2);
      });
    }
    session.fromPartition(p).setPermissionRequestHandler((_wc, perm, cb) => cb(["clipboard-read", "clipboard-sanitized-write", "notifications", "fullscreen"].includes(perm)));
  }
  try { creerTray(); } catch (e) { dire(`Icône de notification indisponible : ${e.message}`); }
  dire(`Ouverture (rôle ${ROLE}, ${URL_APP})`);
  try {
    if (!DISTANT) await demarrerServeur();
    else await appairer();
  } catch (e) {
    dire(`ERREUR : ${e.message}`);
    fermerAttente();
    const r = await dialog.showMessageBox({ type: "error", title: "Rivtek Gestion", message: "Rivtek Gestion n'a pas pu démarrer.", detail: e.message, buttons: ["Ouvrir les journaux", "Fermer"], defaultId: 1 });
    if (r.response === 0) await shell.openPath(JOURNAUX);
    quitter = true;
    app.quit();
    return;
  }
  pret = true;
  ouvrir(demande(args));
  for (const d of enAttente.splice(0)) ouvrir(d);
});
