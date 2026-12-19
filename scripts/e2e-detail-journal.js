// Réglage « Détail de la pièce au journal » : les articles de chaque ticket sous sa ligne dans la consultation des tickets. Compte de test.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  const avant = sql(`select coalesce(settings->'caisses'->0->'prefs'->'reglages'->>'detailJournal','') from tenants where id='${tenant}'`);
  const set = (val) => sql(`update tenants set settings = jsonb_set(settings, '{caisses,0,prefs,reglages}', coalesce(settings->'caisses'->0->'prefs'->'reglages','{}'::jsonb) || '{"detailJournal":${val}}'::jsonb) where id='${tenant}'`);
  const url = base + "/app/ventes?du=2020-01-01&au=2030-12-31";
  try {
    set(false); await p.goto(url); await p.waitForTimeout(1500);
    v("réglage décoché : pas de détail", await p.locator("tr.tk-detail").count() === 0);
    set(true); await p.goto(url); await p.waitForTimeout(1500);
    const n = await p.locator("tr.tk-detail").count(); const lignes = await p.locator("table.list tbody tr:not(.tk-detail)").count();
    v("réglage coché : une ligne de détail par ticket", n > 0 && n === lignes, n + "/" + lignes);
    v("le détail liste des articles (« × »)", /×/.test(await p.locator("tr.tk-detail").first().innerText()));
    await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/detail-journal-1366.png" });
  } finally {
    sql(avant ? `update tenants set settings = jsonb_set(settings, '{caisses,0,prefs,reglages,detailJournal}', '${avant}'::jsonb) where id='${tenant}'` : `update tenants set settings = settings #- '{caisses,0,prefs,reglages,detailJournal}' where id='${tenant}'`);
  }
  console.log(ko ? ko + " KO" : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
