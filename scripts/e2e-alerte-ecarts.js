// Alerte d'accueil « écarts de prix hors connexion » : espace jetable (copie du compte démo).
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const src = sql("select tenant_id from users where email='" + email + "'");
  const T = sql("select gen_random_uuid()"), U = sql("select gen_random_uuid()"), mail = `ecart-${Date.now()}@caisse.test`;
  sql(`create temp table t as select * from tenants where id='${src}'; update t set id='${T}', name='Test écarts'; insert into tenants select * from t; create temp table u as select * from users where email='${email}'; update u set id='${U}', tenant_id='${T}', email='${mail}'; insert into users select * from u;`);
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  try {
    const login = async () => { await p.goto(base + "/connexion"); await p.fill("#email", mail); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500); };
    await login(); await p.goto(base + "/app"); await p.waitForTimeout(1200);
    v("aucune alerte sans ticket", !/écart de prix/.test(await p.locator("body").innerText()));
    const id = sql("select gen_random_uuid()");
    sql(`insert into sales (id, tenant_id, number, total_cents, vat_cents, hash, created_at, extra) values ('${id}','${T}',1,1000,167,'h1',now(),'{"horsLigne":"true","ecartPrix":"1"}')`);
    await p.goto(base + "/app"); await p.waitForTimeout(1200);
    const t = await p.locator("body").innerText();
    v("alerte affichée", /1 ticket\(s\) vendu\(s\) hors connexion avec un écart de prix/.test(t));
    await p.screenshot({ path: "/tmp/cap/alerte-ecarts-1366.png" });
    v("pas de débordement", !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  } finally { await b.close(); sql(`delete from tenants where id='${T}'`); }
  console.log(ko ? "ÉCHECS: " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
