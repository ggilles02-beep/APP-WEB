// Contrôle de caisse à la fermeture (saisie en aveugle, n° d'enveloppe, écart motivé, déconnexion en fin de journée) et message du jour sur le ticket. Compte de test.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
const CAP = "/mnt/project-files/caisse-web/captures/";
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await ctx.newPage();
  const connecter = async () => { await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500); };
  await connecter();
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  const sauve = sql(`select coalesce(settings#>'{caisses,0,prefs,reglages}','{}') from tenants where id='${tenant}'`);
  const maj = (j) => sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs,reglages}', coalesce(settings#>'{caisses,0,prefs,reglages}','{}'::jsonb) || '${j}'::jsonb) where id='${tenant}'`);
  const ouvrir = async () => { for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); } };
  try {
    sql(`update preferences set valeur='[]'::jsonb where tenant_id='${tenant}' and cle='caisse_attente'`);
    await ouvrir();
    const jour = () => sql(`select id from days where tenant_id='${tenant}' and caisse_code='001' and status='open' limit 1`);
    maj('{"controleCaisse":true,"aveugle":true,"enveloppe":true,"motiverEcarts":true,"deconnexionFin":false,"msgL1":"Soldes -30 %","msgL2":"","msgL3":""}');
    await p.goto(base + `/app/journee/fermeture?id=${jour()}`); await p.waitForTimeout(1000);
    let t = await p.locator("body").innerText();
    v("aveugle : espèces attendues masquées", !/Espèces attendues|Attendu :/.test(t));
    v("enveloppe : champ présent", (await p.locator("#fe-env").count()) === 1);
    maj('{"piecesBillets":true}');
    await p.goto(base + `/app/journee/fermeture?id=${jour()}`); await p.waitForTimeout(1000);
    v("pièces et billets coché : grille", (await p.locator(".cc-grille").count()) === 1);
    maj('{"piecesBillets":false}');
    await p.goto(base + `/app/journee/fermeture?id=${jour()}`); await p.waitForTimeout(1000);
    v("pièces et billets décoché : un seul montant, plus de grille", (await p.locator(".cc-grille").count()) === 0 && (await p.locator("input[id$=montant]").count()) === 1);
    await p.fill("input[id$=montant]", "12,50");
    v("montant direct repris dans le comptage", (await p.locator("input[name=counted]").inputValue()) === "1250");
    maj('{"piecesBillets":true}');
    await p.goto(base + `/app/journee/fermeture?id=${jour()}`); await p.waitForTimeout(1000);
    await p.setViewportSize({ width: 1366, height: 768 }); await p.screenshot({ path: CAP + "controle-aveugle-1366.png" });
    await p.setViewportSize({ width: 1920, height: 1080 }); await p.screenshot({ path: CAP + "controle-aveugle-1920.png" });
    // Envoi sans enveloppe : refusé (champ required retiré pour tester le serveur)
    await p.evaluate(() => { document.querySelector("#fe-env").removeAttribute("required"); document.querySelector("input[name=counted]").value = "1"; });
    await p.click("button:has-text('Fermer la journée')"); await p.waitForTimeout(1500);
    v("enveloppe obligatoire côté serveur", /err=enveloppe/.test(p.url()), p.url());
    await p.evaluate(() => { document.querySelector("#fe-env").value = "E12"; document.querySelector("input[name=counted]").value = "1"; });
    await p.click("button:has-text('Fermer la journée')"); await p.waitForTimeout(1500);
    v("écart sans remarque : refusé", /err=motif/.test(p.url()) && !!jour(), p.url());
    // Message du jour sur le ticket
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
    await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(300);
    await p.locator(".tk-pay button").first().click(); await p.waitForTimeout(3500);
    const sid = sql(`select id from sales where tenant_id='${tenant}' order by created_at desc limit 1`);
    await p.goto(base + `/app/ticket/${sid}?apercu=1`); await p.waitForTimeout(1000);
    v("message du jour imprimé sur le ticket", /Soldes -30 %/.test(await p.locator("body").innerText()));
    // Déconnexion en fin de journée + remarque fournie
    maj('{"deconnexionFin":true,"aveugle":false}');
    await p.goto(base + `/app/journee/fermeture?id=${jour()}`); await p.waitForTimeout(1000);
    await p.fill("#fe-env", "E13"); await p.fill("input[name=note]", "test");
    await p.evaluate(() => { document.querySelector("input[name=counted]").value = "1"; });
    await p.click("button:has-text('Fermer la journée')"); await p.waitForTimeout(2500);
    v("déconnexion en fin de journée", /\/connexion/.test(p.url()), p.url());
    v("journée fermée avec n° d'enveloppe", sql(`select count(*) from days where tenant_id='${tenant}' and caisse_code='001' and note like 'Enveloppe n° E13%' and closed_at > now() - interval '5 minutes'`) >= 1);
  } finally {
    sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs,reglages}','${sauve.replace(/'/g, "''")}'::jsonb) where id='${tenant}'`);
  }
  await connecter(); await ouvrir();
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(0);
})();
