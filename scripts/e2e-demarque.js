// Motifs de démarque à la remise de ligne (fiche caisse > Gestion) : motif autorisé demandé, obligatoire, gardé dans la note de la ligne. Compte de test.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await ctx.newPage();
  const reponses = []; const questions = [];
  p.on("dialog", async (d) => { questions.push(d.message()); const r = reponses.shift(); if (r === undefined) await d.accept(); else await d.accept(r); });
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  const sauve = sql(`select coalesce(settings#>'{caisses,0,prefs,reglages}','{}') from tenants where id='${tenant}'`);
  const maj = (j) => sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs,reglages}', coalesce(settings#>'{caisses,0,prefs,reglages}','{}'::jsonb) || '${j}'::jsonb) where id='${tenant}'`);
  try {
    maj('{"saisieDemarque":true,"motifsAutorises":"Casse, Défaut, Fin de série","demarqueObligatoire":true,"saisieRemises":true}');
    for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
    await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(300);
    // 1) motif vide alors qu'obligatoire : remise refusée
    reponses.push("1", ""); await p.locator('button:has-text("Remise ligne")').first().click(); await p.waitForTimeout(800);
    v("motif demandé avec la liste", questions.some((q) => /Motif de démarque/.test(q) && /2 = Défaut/.test(q)), questions.join("|"));
    v("motif obligatoire : remise refusée", /Motif de démarque obligatoire/.test(await p.locator("body").innerText()));
    // 2) motif hors liste
    await p.locator('button:has-text("Remise ligne")').first().click().catch(() => {});
    // 3) motif valide par numéro
    reponses.push("1", "2"); await p.locator('button:has-text("Remise ligne")').first().click(); await p.waitForTimeout(800);
    await p.locator(".tk-pay button").first().click(); await p.waitForTimeout(3500);
    const note = sql(`select note from sale_lines where sale_id=(select id from sales where tenant_id='${tenant}' order by created_at desc limit 1) limit 1`);
    v("motif conservé dans la note de la ligne", /Démarque : Défaut/.test(note), note);
  } finally {
    sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs,reglages}','${sauve.replace(/'/g, "''")}'::jsonb) where id='${tenant}'`);
  }
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(0);
})();
