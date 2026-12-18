// Contrôle d'intégrité de la chaîne (lecture seule) : chaîne intacte, puis rupture détectée sur une COPIE modifiée le temps du test.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  await p.goto(base + "/app/parametres/integrite"); await p.waitForTimeout(1500);
  let t = await p.locator("body").innerText();
  v("page affichée", /Contrôle d'intégrité/.test(t));
  v("chaîne intacte", /Chaîne intacte/.test(t), t.match(/(Chaîne intacte[^\n]*|\d+ anomalie[^\n]*)/)?.[0]);
  await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/integrite-1366.png" });
  // altération simulée : total d'un ticket changé puis remis
  const s = sql(`select id from sales where tenant_id='${tenant}' and caisse_number is not null order by created_at desc limit 1`);
  const tot = sql(`select total_cents from sales where id='${s}'`);
  try {
    sql(`set caisse.restauration='on'; update sales set total_cents=total_cents+1 where id='${s}'`);
    await p.goto(base + "/app/parametres/integrite"); await p.waitForTimeout(1500);
    t = await p.locator("body").innerText();
    v("altération détectée", /anomalie/.test(t) && /ne correspond pas/.test(t));
  } finally { sql(`set caisse.restauration='on'; update sales set total_cents=${tot} where id='${s}'`); }
  await p.goto(base + "/app/parametres/integrite"); await p.waitForTimeout(1500);
  v("remise en état : chaîne intacte", /Chaîne intacte/.test(await p.locator("body").innerText()));
  // ticket en version 2 : règlement, client et arrondi dans l'empreinte
  for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
  await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
  await p.locator('button.pos-product:has-text("Article auto")').first().click(); await p.waitForTimeout(400);
  await p.locator("button:has-text('Espèces')").first().click(); await p.waitForTimeout(2500);
  const s2 = sql(`select id from sales where tenant_id='${tenant}' and hash_version=2 order by created_at desc limit 1`);
  v("nouveau ticket en version 2", !!s2);
  await p.goto(base + "/app/parametres/integrite"); await p.waitForTimeout(1500);
  v("chaîne intacte avec le ticket v2", /Chaîne intacte/.test(await p.locator("body").innerText()));
  const pay = sql(`select id||':'||amount_cents||':'||method from payments where sale_id='${s2}' limit 1`).split(":");
  try {
    sql(`set caisse.restauration='on'; update payments set method='cb' where id='${pay[0]}'`);
    await p.goto(base + "/app/parametres/integrite"); await p.waitForTimeout(1500);
    v("règlement modifié en base : rupture détectée", /anomalie/.test(await p.locator("body").innerText()));
  } finally { sql(`set caisse.restauration='on'; update payments set method='${pay[2]}' where id='${pay[0]}'`); }
  try {
    sql(`set caisse.restauration='on'; update sales set extra = extra || '{"arrondi":"-3"}'::jsonb where id='${s2}'`);
    await p.goto(base + "/app/parametres/integrite"); await p.waitForTimeout(1500);
    v("arrondi modifié en base : rupture détectée", /anomalie/.test(await p.locator("body").innerText()));
  } finally { sql(`set caisse.restauration='on'; update sales set extra = extra - 'arrondi' where id='${s2}'`); }
  await p.goto(base + "/app/parametres/integrite"); await p.waitForTimeout(1500);
  v("remis en état : chaîne intacte", /Chaîne intacte/.test(await p.locator("body").innerText()));
  // annulation d'un ticket v2 : le ticket d'annulation (règlements inversés) est chaîné et vérifiable
  const n2 = sql(`select number from sales where id='${s2}'`);
  await p.goto(base + `/app/ventes/modifier?action=annulation&ticket=${n2}`); await p.waitForTimeout(1500);
  await p.locator("button:has-text('Annuler le ticket')").click(); await p.waitForTimeout(2500);
  v("ticket d'annulation créé en version 2", sql(`select count(*) from sales where cancels_sale_id='${s2}' and hash_version=2`) === "1");
  await p.goto(base + "/app/parametres/integrite"); await p.waitForTimeout(1500);
  v("chaîne intacte avec l'annulation v2", /Chaîne intacte/.test(await p.locator("body").innerText()), (await p.locator("body").innerText()).match(/\d+ anomalie[^\n]*|Chaîne intacte[^\n]*/)?.[0]);
  // journal des évènements chaîné
  await p.goto(base + "/app/parametres/integrite"); await p.waitForTimeout(1500);
  v("journal chaîné intact", /Journal intact : \d+ évènement/.test(await p.locator("body").innerText()), (await p.locator("body").innerText()).match(/Journal[^\n]*/)?.[0]);
  const ev = sql(`select id from events where tenant_id='${tenant}' and seq is not null order by seq desc offset 1 limit 1`);
  const msg = sql(`select message from events where id='${ev}'`).replace(/'/g, "''");
  try {
    sql(`set caisse.restauration='on'; update events set message = message || ' (modifié)' where id='${ev}'`);
    await p.goto(base + "/app/parametres/integrite"); await p.waitForTimeout(1500);
    v("évènement modifié en base : rupture détectée", /Évènement modifié/.test(await p.locator("body").innerText()));
  } finally { sql(`set caisse.restauration='on'; update events set message='${msg}' where id='${ev}'`); }
  await p.goto(base + "/app/parametres/integrite"); await p.waitForTimeout(1500);
  v("journal remis en état", /Journal intact/.test(await p.locator("body").innerText()));
  await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/integrite-journal-1366.png" });
  console.log(ko ? ko + " KO" : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
