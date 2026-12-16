// Duplicata du dernier ticket uniquement + options d'impression (réf. article). Compte de test.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await ctx.newPage();
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  const sauve = sql(`select coalesce(settings#>'{caisses,0,prefs,reglages}','{}') from tenants where id='${tenant}'`);
  const maj = (j) => sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs,reglages}', coalesce(settings#>'{caisses,0,prefs,reglages}','{}'::jsonb) || '${j}'::jsonb) where id='${tenant}'`);
  try {
    for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
    for (let k = 0; k < 2; k++) {
      await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
      await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(300);
      await p.locator(".tk-pay button").first().click(); await p.waitForTimeout(3500);
    }
    const ids = sql(`select id from sales where tenant_id='${tenant}' and caisse='001' order by created_at desc limit 2`).split("\n");
    maj('{"ticketDuplicata":false,"optCodeArticle":true}');
    await p.goto(base + `/app/ticket/${ids[1]}`); await p.waitForTimeout(1200);
    let t = await p.locator("body").innerText();
    v("duplicata off : impression possible", /Imprimer/i.test(t) && !/Réimpression réservée/.test(t));
    v("réf. article imprimée", /AR\d{4} Article auto/.test(t));
    maj('{"ticketDuplicata":true,"optCodeArticle":false}');
    await p.goto(base + `/app/ticket/${ids[1]}`); await p.waitForTimeout(1200);
    t = await p.locator("body").innerText();
    v("ancien ticket : réimpression refusée", /Réimpression réservée/.test(t));
    v("réf. masquée si option autre", !/AR\d{4} Article auto/.test(t));
    await p.goto(base + `/app/ticket/${ids[0]}`); await p.waitForTimeout(1200);
    t = await p.locator("body").innerText();
    v("dernier ticket : impression possible", !/Réimpression réservée/.test(t));
  } finally { sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs,reglages}','${sauve.replace(/'/g, "''")}'::jsonb) where id='${tenant}'`); }
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(0);
})();
