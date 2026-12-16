// Barre du haut de la caisse : plus de bouton « Opérations » (option des boutons du bas) ; « Réglages » réservé au gérant. Compte de test.
const { chromium } = require("playwright");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
  for (const [w, h] of [[1366, 768], [1920, 1080]]) {
    await p.setViewportSize({ width: w, height: h }); await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
    v(`${w} : plus de bouton Opérations dans la barre du haut`, (await p.locator('.pos-bar-btn[title="Opérations de caisse"]').count()) === 0);
    v(`${w} : Réglages visible pour le gérant`, (await p.locator('.pos-bar-btn[title="Paramétrage de cette caisse"]').count()) === 1);
    await p.screenshot({ path: `/mnt/project-files/caisse-web/captures/barre-haut-${w}.png`, clip: { x: 0, y: 0, width: w, height: 90 } });
  }
  console.log(ko ? ko + " KO" : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
