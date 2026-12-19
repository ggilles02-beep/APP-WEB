// Code serveur (Mobilité) : défini par le gérant, changement de serveur sur tablette connectée, blocage après 5 échecs, jamais pour un gérant.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const bcrypt = require("bcryptjs");
const [emailResto, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const src = sql(`select tenant_id from users where email='${emailResto}'`);
  const T = sql("select gen_random_uuid()"), U = sql("select gen_random_uuid()"), S = sql("select gen_random_uuid()"), S2 = sql("select gen_random_uuid()");
  const gm = `cs-g-${Math.random().toString(36).slice(2, 8)}@caisse.test`, sm = `cs-s-${Math.random().toString(36).slice(2, 8)}@caisse.test`;
  const hash = bcrypt.hashSync(mdp, 4), hash2 = bcrypt.hashSync('7391', 4), sm2 = `cs-t-${Math.random().toString(36).slice(2, 8)}@caisse.test`;
  sql(`create temp table t as select * from tenants where id='${src}'; update t set id='${T}', name='Test code serveur'; insert into tenants select * from t; create temp table u as select * from users where email='${emailResto}'; update u set id='${U}', tenant_id='${T}', email='${gm}'; insert into users select * from u; insert into users (id, tenant_id, email, name, password_hash, role, active) values ('${S}','${T}','${sm}','Serveuse Test','${hash}','vendeur',true);insert into users (id, tenant_id, email, name, password_hash, role, active, pin_hash) values ('${S2}','${T}','${sm2}','Autre Serveur','${hash}','vendeur',true,'${hash2}');`);
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true })).newPage();
  const login = async (mail) => { await p.goto(base + "/connexion"); await p.fill("#email", mail); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500); };
  const saisir = async (pin) => { for (const c of pin) await p.locator(".mob-pave-grille button", { hasText: new RegExp("^" + c + "$") }).click(); await p.locator(".mob-pave-ok").click(); await p.waitForTimeout(1500); };
  try {
    await login(gm);
    // 1) le gérant définit le code
    await p.goto(base + "/app/parametres/societe/utilisateur?id=" + S); await p.waitForTimeout(1000);
    await p.fill("input[name=pin]", "1111"); await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(2000);
    v("code trivial 1111 refusé", /err=pin/.test(p.url()) || /4 à 6 chiffres/.test(await p.locator("body").innerText()));
    await p.goto(base + "/app/parametres/societe/utilisateur?id=" + S); await p.waitForTimeout(800);
    await p.fill("input[name=pin]", "4826"); await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(2000);
    v("code enregistré en empreinte (pas en clair)", sql(`select pin_hash from users where id='${S}'`).startsWith("$2") && !sql(`select pin_hash from users where id='${S}'`).includes("4826"));
    // 2) tablette connectée (gérant) : changement de serveur
    await p.goto(base + "/app/mobilite/serveur"); await p.waitForTimeout(1200);
    v("les serveurs avec code sont proposés, pas le gérant", (await p.locator(".mob-liste button").count()) === 2 && /Serveuse Test/.test(await p.locator(".mob-liste").innerText()));
    await p.screenshot({ path: "/tmp/cap/mobilite-serveur-1024.png" });
    await p.locator(".mob-liste button", { hasText: "Serveuse Test" }).click(); await p.waitForTimeout(400);
    await saisir("1357");
    v("mauvais code refusé", /Code incorrect/.test(await p.locator(".mob-fenetre").innerText()));
    await p.screenshot({ path: "/tmp/cap/mobilite-serveur-code-1024.png" });
    for (let i = 0; i < 4; i++) await saisir("1357");
    await saisir("4826");
    v("après 5 échecs, même le bon code est bloqué 15 min", /Trop d'essais/.test(await p.locator(".mob-fenetre").innerText()));
    await p.keyboard.press("Escape"); await p.goto(base + "/app/mobilite/serveur"); await p.waitForTimeout(1000);
    await p.locator(".mob-liste button", { hasText: "Autre Serveur" }).click(); await p.waitForTimeout(400);
    await saisir("7391"); await p.waitForTimeout(1500);
    v("bon code d'un autre serveur : sa session s'ouvre", /Autre Serveur/.test(await p.locator(".mob-titre").innerText()), p.url());
    v("journal : connexion par code serveur", Number(sql(`select count(*) from events where user_id='${S2}' and message like 'Connexion par code serveur%'`)) === 1);
    // 3) un gérant ne peut pas être pris par code
    const r = await p.evaluate(async (id) => { try { return await fetch("/app/mobilite/serveur").then((x) => x.status); } catch { return 0; } }, U);
    v("page de choix accessible", r === 200);
    sql(`update users set pin_hash='${hash}' where id='${U}'`);
    await p.goto(base + "/app/mobilite/serveur"); await p.waitForTimeout(1000);
    v("un gérant n'apparaît jamais dans la liste", !(await p.locator(".mob-liste").innerText()).includes("Démo"));
  } finally { await b.close(); sql(`delete from tenants where id='${T}'`); }
  console.log(ko ? "KO: " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
