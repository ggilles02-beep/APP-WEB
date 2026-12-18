// En-têtes de sécurité + limite de tentatives de connexion (adresse inexistante : ne verrouille aucun vrai compte).
const { chromium } = require("playwright");
const base = process.argv[4] || "http://localhost:3000";
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const r = await fetch(base + "/connexion");
  v("X-Content-Type-Options nosniff", r.headers.get("x-content-type-options") === "nosniff");
  v("X-Frame-Options SAMEORIGIN", r.headers.get("x-frame-options") === "SAMEORIGIN");
  v("Referrer-Policy", !!r.headers.get("referrer-policy"));
  const b = await chromium.launch(); const p = await (await b.newContext()).newPage();
  const mail = "bloque-" + Date.now() + "@caisse.test";
  let dernier = "";
  for (let i = 0; i < 10; i++) {
    await p.goto(base + "/connexion"); await p.fill("#email", mail); await p.fill("#password", "mauvais-mdp-" + i);
    await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(900);
    dernier = await p.locator("body").innerText();
    if (i === 3) v("tentative 4 : message d'identifiants incorrects", /incorrect/i.test(dernier));
  }
  v("après 10 tentatives : message « Trop de tentatives »", /Trop de tentatives/.test(dernier));
  await p.goto(base + "/connexion"); await p.fill("#email", process.argv[2]); await p.fill("#password", process.argv[3]);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  v("un vrai compte se connecte toujours", /\/app/.test(p.url()), p.url());
  console.log(ko ? ko + " KO" : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
