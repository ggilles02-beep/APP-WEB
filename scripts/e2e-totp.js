// Double authentification TOTP : activation, connexion avec code, refus sans code, désactivation. Utilisateur jetable (copie du compte démo).
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const crypto = require("crypto");
const base = process.argv[4] || "http://localhost:3000";
const sql = (q) => execSync(`PGPASSWORD=caisse psql -h localhost -U caisse caisse -At -c "${q.replace(/"/g, '\\"')}"`).toString().trim();
const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const dec = (s) => { let b = 0, v = 0; const o = []; for (const c of s) { v = (v << 5) | ALPHA.indexOf(c); b += 5; if (b >= 8) { o.push((v >>> (b - 8)) & 255); b -= 8; } } return Buffer.from(o); };
const code = (sec, at = Date.now()) => { const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(Math.floor(at / 30000))); const h = crypto.createHmac("sha1", dec(sec)).update(c).digest(); const o = h[h.length - 1] & 15; return String((((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000).padStart(6, "0"); };
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const mail = "totp-" + Date.now() + "@caisse.test";
  // Espace jetable : les évènements du test (journal chaîné) partent avec lui, le journal du compte démo n'est pas touché.
  const T = sql("select gen_random_uuid()");
  sql(`create temp table t as select * from tenants where id=(select tenant_id from users where email='${process.argv[2]}'); update t set id='${T}', name='Test 2FA'; insert into tenants select * from t; create temp table u as select * from users where email='${process.argv[2]}'; update u set id=gen_random_uuid(), tenant_id='${T}', email='${mail}'; insert into users select * from u;`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const login = async (page, c) => { await page.goto(base + "/connexion"); await page.fill("#email", mail); await page.fill("#password", process.argv[3]); if (c) await page.fill("#code", c); await page.click("button:has-text('Se connecter')"); await page.waitForTimeout(2500); };
    await login(p); v("connexion sans 2FA", /\/app/.test(p.url()), p.url());
    await p.goto(base + "/app/parametres/securite"); v("statut désactivée", /désactivée/.test(await p.locator("[data-testid=totp-statut]").innerText()));
    await p.click("button:has-text('Activer')"); await p.waitForTimeout(1500);
    const sec = await p.locator("[data-testid=totp-secret]").innerText();
    await p.fill("input[name=code]", "000000"); await p.click("button:has-text('Valider')"); await p.waitForTimeout(1500);
    v("code faux refusé à l'activation", /Code incorrect/.test(await p.locator("body").innerText()));
    await p.fill("input[name=code]", code(sec)); await p.click("button:has-text('Valider')"); await p.waitForTimeout(1500);
    v("activée", /activée/.test(await p.locator("[data-testid=totp-statut]").innerText()) && !/désactivée/.test(await p.locator("[data-testid=totp-statut]").innerText()));
    await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/securite-compte-1366.png" }).catch(() => {});
    const p2 = await (await b.newContext()).newPage();
    await login(p2); v("connexion sans code refusée", /connexion/.test(p2.url()) && /code/i.test(await p2.locator("body").innerText()));
    await login(p2, "123456"); v("connexion avec faux code refusée", /incorrect/i.test(await p2.locator("body").innerText()));
    await login(p2, code(sec)); v("connexion avec bon code", /\/app/.test(p2.url()), p2.url());
    await p.goto(base + "/app/parametres/securite");
    await p.fill("input[name=mdp]", "faux"); await p.fill("input[name=code]", code(sec)); await p.click("button:has-text('Désactiver')"); await p.waitForTimeout(2500);
    v("désactivation refusée si mot de passe faux", /Mot de passe incorrect/.test(await p.locator("body").innerText()));
    await p.fill("input[name=mdp]", process.argv[3]); await p.fill("input[name=code]", code(sec)); await p.click("button:has-text('Désactiver')"); await p.waitForTimeout(2000);
    v("désactivée", /désactivée/.test(await p.locator("[data-testid=totp-statut]").innerText()));
  } finally {
    await b.close();
    sql(`delete from tenants where id='${T}'`);
  }
  console.log(ko ? ko + " KO" : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
