// Seuil d'alerte de stock maxi : réglage (Administration > Stock), contrôle bas < maxi, surstock sur la liste et le tableau, fiche article. Espace jetable.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const src = sql("select tenant_id from users where email='" + email + "'");
  const T = sql("select gen_random_uuid()"), U = sql("select gen_random_uuid()"), mail = `maxi-${Date.now()}@caisse.test`;
  sql(`create temp table t as select * from tenants where id='${src}'; update t set id='${T}', name='Test maxi'; insert into tenants select * from t; create temp table u as select * from users where email='${email}'; update u set id='${U}', tenant_id='${T}', email='${mail}'; insert into users select * from u;`);
  sql(`insert into products (tenant_id, name, price_cents, vat_rate, type, stock) values ('${T}','Peu',1000,2000,'produit',3),('${T}','Normal',1000,2000,'produit',20),('${T}','Trop',1000,2000,'produit',80)`);
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  try {
    await p.goto(base + "/connexion"); await p.fill("#email", mail); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
    await p.goto(base + "/app/parametres/societe/stock"); await p.waitForTimeout(1200);
    v("champ seuil maxi présent", (await p.locator("input[name=seuilMaxi]").count()) === 1);
    await p.fill("input[name=seuilAlerte]", "5"); await p.fill("input[name=seuilMaxi]", "4"); await p.locator("form:has(input[name=seuilMaxi]) button.btn-primary").first().click(); await p.waitForTimeout(2000);
    v("maxi <= bas refusé", /supérieur au seuil bas/.test(await p.locator("body").innerText()));
    await p.fill("input[name=seuilAlerte]", "5"); await p.fill("input[name=seuilMaxi]", "50"); await p.locator("form:has(input[name=seuilMaxi]) button.btn-primary").first().click(); await p.waitForTimeout(2000);
    v("seuil maxi enregistré", sql(`select settings->'company'->'stock'->>'seuilMaxi' from tenants where id='${T}'`) === "50");
    await p.goto(base + "/app/stock?filtre=surstock"); await p.waitForTimeout(1500);
    const t = await p.locator("body").innerText();
    v("surstock : Trop affiché, Normal absent", /Trop/.test(t) && !/Normal/.test(t) && !/\bPeu\b/.test(t));
    await p.goto(base + "/app/stock/tableau"); await p.waitForTimeout(1500);
    v("tuile surstock = 1", /Surstock[\s\S]{0,40}\n?\s*1\b/.test(await p.locator(".stats").innerText()));
    sql(`update products set profile = coalesce(profile,'{}'::jsonb) || '{"seuilMaxi":10}' where tenant_id='${T}' and name='Normal'`);
    await p.goto(base + "/app/stock?filtre=surstock"); await p.waitForTimeout(1500);
    v("seuil propre à l'article pris en compte", /Normal/.test(await p.locator("body").innerText()));
    const id = sql(`select id from products where tenant_id='${T}' and name='Peu'`);
    await p.goto(base + "/app/articles/fiche?id=" + id); await p.waitForTimeout(2000);
    v("champ maxi sur la fiche article", (await p.locator("input[name=seuilMaxi]").count()) === 1);
    await p.screenshot({ path: "/tmp/cap/seuil-maxi-fiche-1366.png" });
    await p.goto(base + "/app/parametres/societe/stock"); await p.waitForTimeout(1200); await p.screenshot({ path: "/tmp/cap/seuil-maxi-1366.png" });
    v("pas de débordement", !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  } finally { await b.close(); sql(`delete from tenants where id='${T}'`); }
  console.log(ko ? "ÉCHECS: " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
