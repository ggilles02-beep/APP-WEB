// Listes de pièces négoce et achats : filtres, icône colonnes, lecture et modification. Compte de test.
const { chromium } = require("playwright");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
const CAP = "/mnt/project-files/caisse-web/captures/";
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await ctx.newPage();
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  for (const [nom, url] of [["negoce-consultation", "/app/negoce/consultation?du=&au="], ["negoce-modification", "/app/negoce/modification?du=&au="], ["achats-consultation", "/app/achats/consultation?du=&au="], ["achats-modification", "/app/achats/modification?du=&au="], ["achats-editions", "/app/achats/editions?du=&au="], ["commandes-fournisseurs", "/app/stock/commandes?du=&au="], ["annonces", "/app/achats/annonces?du=&au="]]) {
    await p.goto(base + url); await p.waitForTimeout(1500);
    const filtres = await p.locator("form[data-filtres] .field").count();
    v(nom + " : filtres", filtres >= 5, String(filtres));
    v(nom + " : icône colonnes", (await p.locator("button[title*='olonnes'], button[aria-label*='olonnes'], .tc-btn, [title*='Colonnes']").count()) >= 1);
    v(nom + " : lignes", (await p.locator("table tbody tr").count()) >= 1);
    const h = await p.evaluate(() => { const f = document.querySelector("form[data-filtres]"); return f ? f.getBoundingClientRect().height : 0; });
    v(nom + " : barre de filtres (1 ligne achats, 2 lignes négoce)", h > 0 && h < (nom.startsWith("negoce") ? 130 : 70), String(Math.round(h)));
    await p.screenshot({ path: CAP + "liste-" + nom + "-1366.png" });
    if (nom === "negoce-consultation") { await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(400); await p.screenshot({ path: CAP + "liste-" + nom + "-1920.png" }); await p.setViewportSize({ width: 1366, height: 768 }); }
  }
  await p.goto(base + "/app/negoce/consultation?du=&au=&origine=caisse"); await p.waitForTimeout(1000);
  const t = await p.locator("table tbody").innerText();
  v("filtre origine caisse : aucune ligne négoce", !/● Négoce/.test(t));
  await p.goto(base + "/app/negoce/modification?du=&au="); await p.waitForTimeout(1000);
  v("modification : lien Modifier ou Non modifiable", /Modifier|Non modifiable/.test(await p.locator("table tbody").innerText()));
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(0);
})();
