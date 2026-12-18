// Vente hors connexion avec arrondi des espèces et majoration, puis synchro : le ticket de la caisse fait foi. Compte de test.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await ctx.newPage();
  p.on("dialog", (d) => d.type() === "prompt" ? d.accept("1") : d.accept());
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  const nom = sql(`select name from products where tenant_id='${tenant}' and name like 'Article auto%' order by name limit 1`);
  const prix0 = sql(`select string_agg(id || ':' || price_cents, ',') from products where tenant_id='${tenant}' and name = '${nom}'`);
  const R = `settings->'caisses'->0->'prefs'->'reglages'`;
  const avant = sql(`select coalesce(${R}, '{}'::jsonb)::text from tenants where id='${tenant}'`);
  const t0 = new Date(Date.now() - 2000).toISOString();
  try {
    for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
    sql(`update products set price_cents=997 where tenant_id='${tenant}' and name='${nom}'`);
    sql(`update tenants set settings = jsonb_set(settings, '{caisses,0,prefs,reglages}', coalesce(${R},'{}'::jsonb) || '{"arrondiActif":true,"arrondi":"5","majoration":true}'::jsonb) where id='${tenant}'`);
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(3000);
    await ctx.setOffline(true); await p.waitForTimeout(500);
    await p.locator(`button:has-text("${nom}")`).first().click(); await p.waitForTimeout(400);
    await p.locator(".tk-actions button:has-text('Majoration')").first().click(); await p.waitForTimeout(400);
    await p.locator("button:has-text('Espèces')").first().click(); await p.waitForTimeout(2500);
    const txt = await p.locator("body").innerText();
    v("vente enregistrée hors connexion (message)", /hors connexion/i.test(txt), txt.slice(0, 0));
    await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/hors-ligne-majoration-1366.png" });
    await ctx.setOffline(false); await p.waitForTimeout(500);
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(8000);
    const id = sql(`select id from sales where tenant_id='${tenant}' and created_at > '${t0}' order by created_at desc limit 1`);
    v("synchronisée : une vente en base", !!id);
    if (id) {
      await p.goto(base + "/app/ventes"); await p.waitForTimeout(1500);
      v("consultation des tickets : repère « Hors connexion · écart de prix »", (await p.locator("text=Hors connexion · écart de prix").count()) > 0);
      await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/ventes-hors-connexion-1366.png" });
      v("total 10,97 (9,97 + 1,00), ticket fait foi", sql(`select total_cents from sales where id='${id}'`) === "1097", sql(`select total_cents from sales where id='${id}'`));
      v("arrondi espèces −2 et reçu 10,95", sql(`select coalesce(extra->>'arrondi','') from sales where id='${id}'`) === "-2" && /especes:1095/.test(sql(`select string_agg(method||':'||amount_cents,',') from payments where sale_id='${id}'`)), sql(`select coalesce(extra->>'arrondi','') || ' ' || coalesce(string_agg(method||':'||amount_cents,','),'') from sales s left join payments p on p.sale_id=s.id where s.id='${id}' group by s.id`));
    }
  } finally {
    for (const e of prix0.split(',')) { const [i, c] = e.split(':'); sql(`update products set price_cents=${c} where id='${i}'`); }
    sql(`update tenants set settings = jsonb_set(settings, '{caisses,0,prefs,reglages}', '${avant}'::jsonb) where id='${tenant}'`);
  }
  console.log(ko ? ko + " KO" : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
