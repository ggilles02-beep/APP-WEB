// Majoration de prix (fiche caisse > Remises) : bouton seulement si activé ; prix unitaire relevé, total/ligne cohérents. Compte de test.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  let reponse = "2";
  p.on("dialog", (d) => d.type() === "prompt" ? d.accept(reponse) : d.accept());
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  const pid = sql(`select id from products where tenant_id='${tenant}' and name like 'Article auto%' order by name limit 1`);
  const nom = sql(`select name from products where id='${pid}'`);
  const prix0 = sql(`select string_agg(id || ':' || price_cents, ',') from products where tenant_id='${tenant}' and name = '${nom}'`);
  const t0 = new Date(Date.now() - 2000).toISOString();
  const avant = sql(`select coalesce(settings->'caisses'->0->'prefs'->'reglages'->>'majoration','') from tenants where id='${tenant}'`);
  const set = (val) => sql(`update tenants set settings = jsonb_set(settings, '{caisses,0,prefs,reglages}', coalesce(settings->'caisses'->0->'prefs'->'reglages','{}'::jsonb) || '{"majoration":${val}}'::jsonb) where id='${tenant}'`);
  const setPrix = (c) => sql(`update products set price_cents=${c} where tenant_id='${tenant}' and name='${nom}'`);
  const ouvrir = async () => { await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000); await p.locator(`button:has-text("${nom}")`).first().click(); await p.waitForTimeout(500); };
  try {
    for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
    setPrix(1000);
    set("false"); await ouvrir();
    v("désactivée : pas de bouton Majoration", (await p.locator("button:has-text('Majoration')").count()) === 0);
    set("true"); await ouvrir();
    v("activée : bouton Majoration présent", (await p.locator("button:has-text('Majoration')").count()) > 0);
    await p.locator(".tk-actions button:has-text('Majoration')").first().click(); await p.waitForTimeout(500);
    await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/majoration-1366.png" });
    await p.locator("button:has-text('Espèces')").first().click(); await p.waitForTimeout(2500);
    const id = sql(`select s.id from sales s where s.tenant_id='${tenant}' and s.created_at > '${t0}' order by s.created_at desc limit 1`);
    v("vente 10,00 + 2,00 : total 12,00, prix unitaire 1200", sql(`select total_cents from sales where id='${id}'`) === "1200" && sql(`select string_agg(unit_price_cents::text, ',') from sale_lines where sale_id='${id}'`) === "1200", sql(`select total_cents from sales where id='${id}'`));
    v("prix de l'article en base inchangé", sql(`select price_cents from products where id='${pid}'`) === "1000");
    reponse = "10%"; await ouvrir();
    await p.locator(".tk-actions button:has-text('Majoration')").first().click(); await p.waitForTimeout(500);
    await p.locator("button:has-text('Espèces')").first().click(); await p.waitForTimeout(2500);
    const id2 = sql(`select s.id from sales s where s.tenant_id='${tenant}' and s.created_at > '${t0}' order by s.created_at desc limit 1`);
    v("+10 % : total 11,00", sql(`select total_cents from sales where id='${id2}'`) === "1100");
    reponse = "15"; await ouvrir();
    await p.locator(".tk-actions button:has-text('Majoration')").first().click(); await p.waitForTimeout(800);
    v("majoration > 100 % refusée (aucune ligne majorée)", (await p.locator("text=Majoré").count()) === 0);
  } finally {
    for (const e of prix0.split(',')) { const [i, c] = e.split(':'); sql(`update products set price_cents=${c} where id='${i}'`); }
    sql(avant ? `update tenants set settings = jsonb_set(settings, '{caisses,0,prefs,reglages,majoration}', '${avant}'::jsonb) where id='${tenant}'` : `update tenants set settings = settings #- '{caisses,0,prefs,reglages,majoration}' where id='${tenant}'`);
  }
  console.log(ko ? ko + " KO" : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
