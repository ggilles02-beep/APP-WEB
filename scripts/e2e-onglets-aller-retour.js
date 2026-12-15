// Pour chaque onglet de la fiche caisse : modifie chaque réglage, enregistre, relit, compare, puis remet les valeurs d'origine.
// À lancer sur un compte de TEST seulement (les valeurs sont rétablies à la fin).
// Usage : NODE_PATH="$(npm root -g):$PWD/node_modules" node scripts/e2e-onglets-aller-retour.js <email> <mot de passe> [url]
const { chromium } = require("playwright");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const ONGLETS = ["preferences", "gestion", "remise", "journee", "ticket", "impression", "miseenforme"]; // onglets ajoutés ou refaits le 15 déc.

const lire = (p) => p.evaluate(() => {
  const f = [...document.querySelectorAll("form")].find((x) => x.querySelector("button.btn-primary") && /Enregistrer/.test(x.innerText));
  if (!f) return null;
  const out = {};
  for (const e of f.querySelectorAll("input,select,textarea")) {
    if (!e.name || e.type === "hidden" || e.type === "file" || e.type === "submit" || e.type === "button") continue;
    const k = e.type === "checkbox" && e.value && e.value !== "on" ? `${e.name}=${e.value}` : e.name;
    out[k] = { type: e.type, dis: e.disabled, v: e.type === "checkbox" || e.type === "radio" ? e.checked : e.value, opts: e.tagName === "SELECT" ? [...e.options].map((o) => o.value) : undefined, max: e.max || undefined };
  }
  return out;
});
const sel = (k) => `form :is(input,select,textarea)[name="${k.split("=")[0]}"]` + (k.includes("=") ? `[value="${k.split("=")[1]}"]` : "");

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  await p.goto(base + "/app/parametres/caisses"); await p.waitForTimeout(800);
  const code = new URL(await p.locator('a[href*="caisses/fiche?code="]').first().getAttribute("href"), base).searchParams.get("code");
  let ko = 0, n = 0;
  for (const o of ONGLETS) {
    const url = `${base}/app/parametres/caisses/fiche?code=${code}&onglet=${o}`;
    await p.goto(url); await p.waitForTimeout(700);
    const avant = await lire(p);
    if (!avant || !Object.keys(avant).length) { console.log("—", o, "(pas de réglage enregistrable ici)"); continue; }
    // 1. on modifie chaque réglage actif
    const attendu = {};
    // à l'envers : les réglages dépendants (qui suivent leur case parente) sont modifiés avant que la case parente ne les grise
    for (const [k, c] of Object.entries(avant).reverse()) {
      if (c.dis) continue;
      const s = p.locator(sel(k)).first();
      if (await s.isDisabled()) continue;
      if (k === "ownTicket" || k.startsWith("paiements=")) continue; // cas particuliers : voir plus bas
      if (/^(fundAmount|ecartTolere)$/.test(k)) { await s.fill("12,50"); attendu[k] = "12,50"; continue; }
      if (c.type === "checkbox") { await (c.v ? s.uncheck() : s.check()); attendu[k] = !c.v; }
      else if (c.type === "radio") continue;
      else if (c.opts) { const i = c.opts.indexOf(c.v); const nv = c.opts[(i + 1) % c.opts.length]; await s.selectOption(nv); attendu[k] = nv; }
      else if (c.type === "number") { const nv = String(Math.min(Number(c.max || 9), (Number(c.v) || 0) + 1)); await s.fill(nv); attendu[k] = nv; }
      else if (k === "ownTicket" || k.startsWith("paiements=")) continue; // cas particuliers : voir plus bas
      else if (c.type === "time") { await s.fill("08:30"); attendu[k] = "08:30"; }
      else if (c.type === "email" || c.type === "tel" || c.type === "url") continue;
      else { const nv = (c.v || "").slice(0, 20) + "t"; await s.fill(nv); attendu[k] = nv; }
    }
    await p.click('form button:has-text("Enregistrer")'); await p.waitForTimeout(1800);
    await p.goto(url); await p.waitForTimeout(600);
    const apres = await lire(p);
    const diff = [];
    for (const [k, v] of Object.entries(attendu)) { n++; const got = apres?.[k]?.v; if (apres?.[k]?.dis) continue; if (String(got) !== String(v) && !(typeof v === "string" && Number(v) === Number(got) && v !== "")) diff.push(`${k}: attendu ${v}, relu ${got}`); }
    // 2. on remet les valeurs d'origine
    for (const [k, c] of Object.entries(avant)) {
      if (c.dis || c.type === "radio" || c.type === "email" || c.type === "tel" || c.type === "url") continue;
      const s = p.locator(sel(k)).first();
      if ((await s.count()) === 0 || (await s.isDisabled())) continue;
      if (c.type === "checkbox") await (c.v ? s.check() : s.uncheck());
      else if (c.opts) await s.selectOption(c.v);
      else await s.fill(c.v);
    }
    await p.click('form button:has-text("Enregistrer")'); await p.waitForTimeout(1800);
    if (diff.length) { ko += diff.length; console.log("KO", o, "\n   " + diff.join("\n   ")); } else console.log("ok", o, `(${Object.keys(attendu).length} réglages)`);
  }
  console.log(ko ? `${ko} réglage(s) mal relus sur ${n}` : `${n} réglages enregistrés et relus correctement`);
  await b.close(); process.exit(ko ? 1 : 0);
})();
