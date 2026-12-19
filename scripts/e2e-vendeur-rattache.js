// Utilisateurs et commerciaux : fichiers distincts, rattachement facultatif (un vendeur = au plus un utilisateur).
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const bcrypt = require("bcryptjs");
const [emailResto, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const src = sql(`select tenant_id from users where email='${emailResto}'`);
  const T = sql("select gen_random_uuid()"), U = sql("select gen_random_uuid()"), S = sql("select gen_random_uuid()"), S2 = sql("select gen_random_uuid()");
  const r = () => Math.random().toString(36).slice(2, 8);
  const gm = `vr-g-${r()}@caisse.test`, sm = `vr-s-${r()}@caisse.test`, sm2 = `vr-t-${r()}@caisse.test`;
  const hash = bcrypt.hashSync(mdp, 4);
  sql(`create temp table t as select * from tenants where id='${src}'; update t set id='${T}', name='Test vendeurs'; insert into tenants select * from t; create temp table u as select * from users where email='${emailResto}'; update u set id='${U}', tenant_id='${T}', email='${gm}'; insert into users select * from u; insert into users (id, tenant_id, email, name, password_hash, role, active) values ('${S}','${T}','${sm}','Serveuse Test','${hash}','vendeur',true),('${S2}','${T}','${sm2}','Second Test','${hash}','vendeur',true);`);
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  try {
    await p.goto(base + "/connexion"); await p.fill("#email", gm); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
    // 1) un commercial sans utilisateur
    await p.goto(base + "/app/data/commerciaux/fiche"); await p.waitForTimeout(800);
    await p.fill("input[name=name]", "Marc Terrain"); await p.fill("input[name=code]", "mt"); await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(1800);
    v("commercial sans utilisateur créé", sql(`select count(*) from vendeurs where tenant_id='${T}' and name='Marc Terrain' and user_id is null and code='MT'`) === "1");
    // 2) utilisateur : nouveau vendeur du même nom
    await p.goto(base + "/app/parametres/societe/utilisateur?id=" + S); await p.waitForTimeout(800);
    v("liste « Vendeur rattaché » propose Aucun, Nouveau, et le vendeur libre", /Aucun/.test(await p.locator("select[name=vendeurId]").innerText()) && /Marc Terrain/.test(await p.locator("select[name=vendeurId]").innerText()));
    await p.selectOption("select[name=vendeurId]", "nouveau"); await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(1800);
    v("utilisateur rattaché à un nouveau vendeur du même nom", sql(`select count(*) from vendeurs where tenant_id='${T}' and name='Serveuse Test' and user_id='${S}'`) === "1");
    // 3) rattacher Second Test à Marc Terrain depuis la fiche du commercial
    const mt = sql(`select id from vendeurs where tenant_id='${T}' and name='Marc Terrain'`);
    await p.goto(base + "/app/data/commerciaux/fiche?id=" + mt); await p.waitForTimeout(800);
    const opts = await p.locator("select[name=userId]").innerText();
    v("la fiche ne propose pas un utilisateur déjà rattaché", !/Serveuse Test/.test(opts) && /Second Test/.test(opts));
    await p.selectOption("select[name=userId]", S2); await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(1800);
    v("rattachement depuis la fiche du commercial", sql(`select user_id from vendeurs where id='${mt}'`) === S2);
    await p.goto(base + "/app/data/commerciaux"); await p.waitForTimeout(800);
    v("le fichier montre l'utilisateur rattaché", /Second Test/.test(await p.locator("table.list").innerText()));
    await p.screenshot({ path: "/tmp/cap/commerciaux-1366.png" });
    await p.goto(base + "/app/parametres/societe/utilisateur?id=" + S2); await p.waitForTimeout(800);
    v("la fiche utilisateur montre son vendeur", (await p.locator("select[name=vendeurId]").inputValue()) === mt);
    await p.screenshot({ path: "/tmp/cap/utilisateur-vendeur-1366.png" });
    // 4) retirer le rattachement : le vendeur reste
    await p.selectOption("select[name=vendeurId]", ""); await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(1800);
    v("sans rattachement : le vendeur reste, l'utilisateur aussi", sql(`select count(*) from vendeurs where id='${mt}' and user_id is null`) === "1" && sql(`select count(*) from users where id='${S2}' and active`) === "1");
    // 5) la fiche client propose les commerciaux du fichier
    await p.goto(base + "/app/clients/fiche"); await p.waitForTimeout(1200);
    v("fiche client : Commercial = fichier des commerciaux", (await p.locator("select", { has: p.locator("option", { hasText: "Marc Terrain" }) }).count()) >= 1);
    // 6) un vendeur ne peut avoir deux utilisateurs
    let refus = false; try { sql(`insert into vendeurs (tenant_id, name, user_id) values ('${T}','Double','${S}')`); } catch { refus = true; }
    v("un utilisateur ne peut avoir deux vendeurs (index unique)", refus);
  } finally { await b.close(); sql(`delete from tenants where id='${T}'`); }
  console.log(ko ? "KO: " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
