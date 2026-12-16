// Gérant sur un appareil lié à une caisse (front office) : bouton pour quitter le mode caisse et retrouver le back office. Compte de test.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  const avant = sql(`select coalesce(settings->'postes','[]'::jsonb)::text from tenants where id='${tenant}'`);
  try {
    await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
    await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
    await p.goto(base + "/app/articles"); await p.waitForTimeout(1000);
    v("appareil non lié : back office complet (articles)", /\/app\/articles/.test(p.url()) && !/refus/.test(p.url()), p.url());
    await p.goto(base + "/caisse"); await p.waitForTimeout(1200);
    await p.click("button:has-text('Ouvrir'), button[type=submit]"); await p.waitForTimeout(2500);
    await p.goto(base + "/app/articles"); await p.waitForTimeout(1000);
    v("appareil lié à une caisse : articles refusé (mode caisse)", /refus=fo/.test(p.url()), p.url());
    v("bouton « Quitter le mode caisse » présent", (await p.locator('button:has-text("Quitter le mode caisse")').count()) === 1);
    await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/quitter-poste-1366.png" });
    await p.click('button:has-text("Quitter le mode caisse")'); await p.waitForTimeout(1500);
    await p.goto(base + "/app/articles"); await p.waitForTimeout(1000);
    v("après avoir quitté : back office complet", /\/app\/articles/.test(p.url()) && !/refus/.test(p.url()), p.url());
  } finally {
    sql(`update tenants set settings = jsonb_set(settings,'{postes}', '${avant.replace(/'/g, "''")}'::jsonb) where id='${tenant}'`);
  }
  console.log(ko ? ko + " KO" : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
