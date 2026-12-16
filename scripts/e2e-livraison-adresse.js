// Vente à livrer : adresse demandée, notée sur le ticket ; enregistrée chez le client si le réglage livrerAdresse est coché. Compte de test.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  let rep = "12 rue du Test, 97100 Basse-Terre"; p.on("dialog", (d) => d.accept(rep));
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  sql(`delete from tiers where tenant_id='${tenant}' and code='CLIV'`);
  const cli = sql(`insert into tiers (tenant_id, type, name, code, profile) values ('${tenant}','client','Client Test Livraison','CLIV','{}') returning id`).split("\n")[0];
  const avant = sql(`select coalesce(settings->'caisses'->0->'sale'->>'defaultCustomerId','') from tenants where id='${tenant}'`);
  sql(`update tenants set settings = jsonb_set(settings, '{caisses,0,sale,defaultCustomerId}', to_jsonb('${cli}'::text)) where id='${tenant}'`);
  try {
    for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
    await p.locator('button:has-text("Livraison")').first().click();
    await p.locator('button:has-text("Burger maison")').first().click(); await p.waitForTimeout(700);
    await p.locator('button:has-text("Espèces")').first().click(); await p.waitForTimeout(2500);
    const id = sql(`select id from sales where tenant_id='${tenant}' and customer_id='${cli}' order by created_at desc limit 1`);
    v("vente à livrer enregistrée", !!id);
    v("adresse de livraison dans le ticket", /Basse-Terre/.test(sql(`select extra::text from sales where id='${id}'`)));
    const prof = sql(`select profile->>'address1' from tiers where id='${cli}'`);
    v("adresse enregistrée chez le client (réglage coché par défaut)", /Basse-Terre/.test(prof), prof);
  } finally {
    sql(`update tenants set settings = jsonb_set(settings, '{caisses,0,sale,defaultCustomerId}', to_jsonb('${avant}'::text)) where id='${tenant}'`);
  }
  console.log(ko ? ko + " KO" : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
