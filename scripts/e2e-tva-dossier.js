// TVA du dossier : cases à cocher des taux, taux du dossier appliqué à tous les articles sauf taux propre. Espace jetable.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const src = sql("select tenant_id from users where email='" + email + "'");
  const T = sql("select gen_random_uuid()"), U = sql("select gen_random_uuid()"), mail = `tva-${Date.now()}@caisse.test`;
  sql(`create temp table t as select * from tenants where id='${src}'; update t set id='${T}', name='Test TVA', settings = jsonb_set(jsonb_set(settings,'{vatRates}','[2000,1000,550]'),'{vatDefault}','2000'); insert into tenants select * from t; create temp table u as select * from users where email='${email}'; update u set id='${U}', tenant_id='${T}', email='${mail}'; insert into users select * from u;`);
  sql(`insert into products (tenant_id, name, price_cents, vat_rate, type) values ('${T}','A suit',1000,2000,'produit'),('${T}','B propre',1000,1000,'produit'),('${T}','C suit',1000,2000,'produit')`);
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  try {
    await p.goto(base + "/connexion"); await p.fill("#email", mail); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
    await p.goto(base + "/app/parametres/societe/preferences"); await p.waitForTimeout(1500);
    v("cases à cocher des taux", (await p.locator("input[name^=vr_]").count()) >= 7);
    v("plus de saisie séparée par des espaces", (await p.locator("input[name=vatRates]").count()) === 0);
    await p.check("input[name=vr_850]"); await p.check("input[name=vatDefault][value='850']");
    await p.locator("form:has(input[name=vatDefault]) button:has-text('Enregistrer la TVA')").first().click(); await p.waitForTimeout(2500);
    const taux = (n) => sql(`select vat_rate from products where tenant_id='${T}' and name='${n}'`);
    v("article sans taux propre suit le dossier (8,5 %)", taux("A suit") === "850" && taux("C suit") === "850", taux("A suit"));
    v("article au taux propre garde le sien (10 %)", taux("B propre") === "1000");
    v("dossier enregistré", sql(`select settings->>'vatDefault' from tenants where id='${T}'`) === "850");
    await p.goto(base + "/app/parametres/societe/preferences"); await p.waitForTimeout(1500);
    await p.locator(".tva-dossier").scrollIntoViewIfNeeded(); await p.screenshot({ path: "/tmp/cap/tva-dossier-1366.png" }); await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(500); await p.locator(".tva-dossier").scrollIntoViewIfNeeded(); await p.screenshot({ path: "/tmp/cap/tva-dossier-1920.png" }); await p.setViewportSize({ width: 1366, height: 768 });
    v("pas de débordement", !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    v("compteur affiché", /2 article\(s\) suivent la TVA du dossier ; 1 article\(s\) ont un taux propre/.test(await p.locator("body").innerText()));
  } finally { await b.close(); sql(`delete from tenants where id='${T}'`); }
  console.log(ko ? "ÉCHECS: " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
