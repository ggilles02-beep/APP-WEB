// Arrondi des espèces (fiche caisse > Remises) : part espèces arrondie, total du ticket exact, écart enregistré à part, carte non arrondie. Compte de test.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  p.on("dialog", (d) => d.accept());
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  const pid = sql(`select id from products where tenant_id='${tenant}' and name like 'Article auto%' order by name limit 1`);
  const nom = sql(`select name from products where id='${pid}'`);
  const prix0 = sql(`select string_agg(id || ':' || price_cents, ',') from products where tenant_id='${tenant}' and name = '${nom}'`);
  const t0 = new Date(Date.now() - 2000).toISOString();
  const avant = sql(`select coalesce(settings->'caisses'->0->'prefs'->'reglages'->>'arrondi','') from tenants where id='${tenant}'`);
  const avantAct = sql(`select coalesce(settings->'caisses'->0->'prefs'->'reglages'->>'arrondiActif','') from tenants where id='${tenant}'`);
  const setPas = (val) => sql(`update tenants set settings = jsonb_set(settings, '{caisses,0,prefs,reglages}', coalesce(settings->'caisses'->0->'prefs'->'reglages','{}'::jsonb) || '{"arrondi":"${val === "off" ? "5" : val}","arrondiActif":${val === "off" ? "false" : "true"}}'::jsonb) where id='${tenant}'`);
  const setPrix = (c) => sql(`update products set price_cents=${c} where tenant_id='${tenant}' and name='${nom}'`);
  const vendre = async (mode) => {
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
    await p.locator(`button:has-text("${nom}")`).first().click(); await p.waitForTimeout(500);
    await p.locator(`button:has-text("${mode}")`).first().click(); await p.waitForTimeout(2500);
    const id = sql(`select s.id from sales s join sale_lines sl on sl.sale_id=s.id where s.tenant_id='${tenant}' and s.created_at > '${t0}' order by s.created_at desc limit 1`);
    return { id, total: Number(sql(`select total_cents from sales where id='${id}'`)), extra: sql(`select coalesce(extra->>'arrondi','') from sales where id='${id}'`), pay: sql(`select string_agg(method || ':' || amount_cents, ',') from payments where sale_id='${id}'`) };
  };
  try {
    for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
    setPrix(997);
    setPas("5");
    let r = await vendre("Espèces");
    v("9,97 € en espèces arrondi à 9,95 : total exact, écart −2, espèces reçues 995", r.total === 997 && r.extra === "-2" && /especes:995/.test(r.pay), JSON.stringify(r));
    await p.goto(base + `/app/ticket/${r.id}`); await p.waitForTimeout(1500);
    const tk = await p.locator("body").innerText();
    v("ticket : ligne « Arrondi espèces −0,02 »", /Arrondi espèces/.test(tk) && /TOTAL TTC/.test(tk), "");
    await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/arrondi-ticket-1366.png" });
    r = await vendre("Carte bancaire");
    v("carte : jamais arrondie", r.total === 997 && r.extra === "" && /:997/.test(r.pay), JSON.stringify(r));
    setPrix(998);
    r = await vendre("Espèces");
    v("9,98 € arrondi à 10,00 : écart +2, espèces 1000", r.total === 998 && r.extra === "2" && /especes:1000/.test(r.pay), JSON.stringify(r));
    setPas("off");
    r = await vendre("Espèces");
    v("interrupteur désactivé : rien ne change", r.total === 998 && r.extra === "" && /especes:998/.test(r.pay), JSON.stringify(r));
  } finally {
    sql(avantAct ? `update tenants set settings = jsonb_set(settings, '{caisses,0,prefs,reglages,arrondiActif}', '${avantAct}'::jsonb) where id='${tenant}'` : `update tenants set settings = settings #- '{caisses,0,prefs,reglages,arrondiActif}' where id='${tenant}'`);
    for (const e of prix0.split(',')) { const [i, c] = e.split(':'); sql(`update products set price_cents=${c} where id='${i}'`); }
    sql(avant ? `update tenants set settings = jsonb_set(settings, '{caisses,0,prefs,reglages,arrondi}', to_jsonb('${avant}'::text)) where id='${tenant}'` : `update tenants set settings = settings #- '{caisses,0,prefs,reglages,arrondi}' where id='${tenant}'`);
  }
  console.log(ko ? ko + " KO" : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
