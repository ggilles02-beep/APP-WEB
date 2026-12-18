// Fiche caisse > Remises : affichageRemises, puGrille, remisePiedSurRemisees. Compte de test.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  let rep = [];
  p.on("dialog", (d) => d.type() === "prompt" ? d.accept(rep.shift() ?? "") : d.accept());
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  const nom = sql(`select name from products where tenant_id='${tenant}' and name like 'Article auto%' order by name limit 1`);
  const prix0 = sql(`select string_agg(id || ':' || price_cents, ',') from products where tenant_id='${tenant}' and name = '${nom}'`);
  const R = `settings->'caisses'->0->'prefs'->'reglages'`;
  const avant = sql(`select coalesce(${R}, '{}'::jsonb)::text from tenants where id='${tenant}'`);
  const set = (o) => sql(`update tenants set settings = jsonb_set(settings, '{caisses,0,prefs,reglages}', coalesce(${R},'{}'::jsonb) || '${JSON.stringify(o)}'::jsonb) where id='${tenant}'`);
  const t0 = new Date(Date.now() - 2000).toISOString();
  const panier = async () => { await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000); await p.locator(`button:has-text("${nom}")`).first().click(); await p.waitForTimeout(500); };
  try {
    for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
    sql(`update products set price_cents=1000 where tenant_id='${tenant}' and name='${nom}'`);
    set({ affichageRemises: true, puGrille: "brut", remisePied: true, remisePiedSurRemisees: true, saisieRemises: true });
    await panier(); rep = ["1"]; await p.locator("button:has-text('Remise ligne')").first().click(); await p.waitForTimeout(500);
    let t = await p.locator(".cart-line").first().textContent();
    v("affichage actif : « remise 1,00 » visible, remise visible", /remise 1,00/i.test(t), t.replace(/\n/g, " | "));
    set({ affichageRemises: false, puGrille: "net" }); await panier(); rep = ["1"]; await p.locator("button:has-text('Remise ligne')").first().click(); await p.waitForTimeout(500);
    t = await p.locator(".cart-line").first().textContent();
    v("affichage coupé : plus de « remise », PU net 9,00", !/remise 1,00/i.test(t) && /9,00/.test(t), t.replace(/\n/g, " | "));
    await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/remises-reglages-1366.png" });
    // pied
    set({ affichageRemises: true, puGrille: "brut", remisePiedSurRemisees: true });
    await panier(); rep = ["1", "1"]; await p.locator("button:has-text('Remise ligne')").first().click(); await p.waitForTimeout(400);
    await p.locator("button:has-text('Remise ticket')").first().click(); await p.waitForTimeout(500);
    await p.locator("button:has-text('Espèces')").first().click(); await p.waitForTimeout(2500);
    let id = sql(`select id from sales where tenant_id='${tenant}' and created_at > '${t0}' order by created_at desc limit 1`);
    v("pied sur lignes remisées : total 8,00", sql(`select total_cents from sales where id='${id}'`) === "800");
    set({ remisePiedSurRemisees: false });
    await panier(); rep = ["1", "1"]; await p.locator("button:has-text('Remise ligne')").first().click(); await p.waitForTimeout(400);
    await p.locator("button:has-text('Remise ticket')").first().click(); await p.waitForTimeout(500);
    await p.locator("button:has-text('Espèces')").first().click(); await p.waitForTimeout(2500);
    id = sql(`select id from sales where tenant_id='${tenant}' and created_at > '${t0}' order by created_at desc limit 1`);
    v("pied exclu des lignes remisées : total 9,00", sql(`select total_cents from sales where id='${id}'`) === "900", sql(`select total_cents from sales where id='${id}'`));
  } finally {
    for (const e of prix0.split(',')) { const [i, c] = e.split(':'); sql(`update products set price_cents=${c} where id='${i}'`); }
    sql(`update tenants set settings = jsonb_set(settings, '{caisses,0,prefs,reglages}', '${avant}'::jsonb) where id='${tenant}'`);
  }
  console.log(ko ? ko + " KO" : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
