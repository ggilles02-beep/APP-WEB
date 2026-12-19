// Après la fusion Remise + Retours dans Gestion : plafond par ligne et retour client agissent toujours (compte de test, valeurs rétablies).
const { chromium } = require("playwright");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  let rep = ""; p.on("dialog", (d) => d.accept(rep));
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
  await p.goto(base + "/app/parametres/caisses");
  const code = new URL(await p.locator('a[href*="caisses/fiche?code="]').first().getAttribute("href"), base).searchParams.get("code");
  const regler = async (f) => { await p.goto(`${base}/app/parametres/caisses/fiche?code=${code}&onglet=gestion`); await p.waitForTimeout(500); await f(); await p.click('form button:has-text("Enregistrer")'); await p.waitForTimeout(1500); };
  // plafond par ligne 10 %
  await regler(() => p.fill("#ligneMaxPct", "10"));
  await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
  await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(700);
  rep = "20%"; await p.locator('button[title="Remise sur la ligne"]').first().click(); await p.waitForTimeout(800);
  const t = await p.locator("body").innerText();
  v("plafond par ligne 10 % : remise de 20 % refusée", /limitée à 10 %/.test(t));
  rep = "5%"; await p.locator('button[title="Remise sur la ligne"]').first().click(); await p.waitForTimeout(800);
  v("remise de 5 % acceptée", !/limitée à 10 %/.test((await p.locator(".flash, .toast").allInnerTexts()).join("")));
  await regler(() => p.fill("#ligneMaxPct", "100"));
  // retour client : avec contrôle, puis sans contrôle
  await regler(() => p.selectOption("#retourMode", "controle"));
  await p.goto(base + "/app/caisse/retour"); await p.waitForTimeout(800);
  v("retour avec contrôle : champ « N° du ticket »", (await p.locator("#rt-ticket").count()) === 1);
  await regler(() => p.selectOption("#retourMode", "libre"));
  await p.goto(base + "/app/caisse/retour"); await p.waitForTimeout(800);
  v("retour sans contrôle : plus de champ ticket", (await p.locator("#rt-ticket").count()) === 0);
  await regler(() => p.selectOption("#retourMode", "controle"));
  console.log(ko ? ko + " KO" : "tout est bon"); await b.close(); process.exit(ko ? 1 : 0);
})();
