// Liste type de modes de paiement : chargement, relecture, devise/coffre, caisse. Compte de test (valeurs rétablies par suppression).
const { chromium } = require("playwright");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  await p.goto(base + "/app/parametres/modes-paiement"); await p.waitForTimeout(500);
  await p.click("button:has-text('Charger la liste type')"); await p.waitForTimeout(1500);
  const lignes = await p.locator("table.modes-paiement tbody tr").count();
  v("liste type chargée (≥ 22 modes)", lignes >= 22, lignes + " lignes");
  const codes = await p.locator("table.modes-paiement tbody input[name^=c_]").evaluateAll((e) => e.map((x) => x.value));
  v("codes uniques de 3 lettres", new Set(codes).size === codes.length && codes.every((c) => /^[A-Z]{3}$/.test(c)));
  v("aucune marque dans les libellés", !(await p.locator("body").innerText()).includes("JMB"));
  await p.click("button:has-text('Charger la liste type')"); await p.waitForTimeout(1500);
  v("second chargement sans doublon", (await p.locator("table.modes-paiement tbody tr").count()) === lignes);
  // devise + coffre : aller-retour
  const esd = p.locator("tr", { has: p.locator("input[value=ESD]") });
  v("Espèces Dollars en USD", (await esd.locator("select[name^=d_]").inputValue()) === "USD");
  const div = p.locator("tr", { has: p.locator("input[value=DIV]") });
  v("Divers non utilisable en caisse", !(await div.locator("input[name^=a_]").isChecked()));
  await esd.locator("input[name^=k_]").check(); await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(1500);
  v("remis au coffre relu", await p.locator("tr", { has: p.locator("input[value=ESD]") }).locator("input[name^=k_]").isChecked());
  await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/modes-paiement-1366.png" });
  v("pas de défilement de page à 1366", (await p.evaluate(() => document.documentElement.scrollHeight - innerHeight)) <= 4, "");
  // nettoyage : supprime les modes créés (non utilisés)
  for (let i = 0; i < 40; i++) { const x = p.locator("table.modes-paiement tbody button[title=Supprimer]").first(); if (!(await x.count())) break; await x.click(); await p.waitForTimeout(700); }
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.goto(base + "/app/parametres/modes-paiement"); await p.waitForTimeout(600); await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/modes-paiement-1920.png" });
  console.log(ko ? ko + " KO" : "tout est bon"); await b.close(); process.exit(ko ? 1 : 0);
})();
