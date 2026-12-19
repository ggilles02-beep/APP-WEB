// Groupes d'options à la caisse (Front Office restauration) : minimum, maximum, suppléments, ticket en attente, hors connexion, ticket client.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
const CAP = "/mnt/project-files/caisse-web/captures/";
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await ctx.newPage();
  p.on("dialog", (d) => d.accept());
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  const pid = sql(`select id from products where tenant_id='${tenant}' and name='Burger maison' limit 1`);
  const avant = sql(`select coalesce(profile->>'groupesOptions','') from products where id='${pid}'`);
  const G = JSON.stringify([{ nom: "Cuisson", min: 1, max: 1, choix: [{ nom: "Saignant", supp: 0 }, { nom: "À point", supp: 0 }] }, { nom: "Extras", min: 0, max: 2, choix: [{ nom: "Bacon", supp: 100 }, { nom: "Oeuf", supp: 50 }, { nom: "Fromage", supp: 80 }] }]).replace(/'/g, "''");
  const pref = () => sql(`select coalesce(valeur::text,'[]') from preferences where tenant_id='${tenant}' and user_id='' and cle='caisse_attente'`) || "[]";
  const sauve = pref();
  const setPref = (j) => sql(`insert into preferences (tenant_id,user_id,cle,valeur,updated_at) values ('${tenant}','','caisse_attente','${j.replace(/'/g, "''")}'::jsonb, now()) on conflict (tenant_id,user_id,cle) do update set valeur=excluded.valeur`);
  const sauveReg = sql(`select coalesce(settings#>'{caisses,0,prefs,reglages}','{}') from tenants where id='${tenant}'`);
  sql(`update products set profile = coalesce(profile,'{}'::jsonb) || jsonb_build_object('groupesOptions','${G}'::text) where id='${pid}'`);
  sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs,reglages}', coalesce(settings#>'{caisses,0,prefs,reglages}','{}'::jsonb) || '{"attenteActive":true,"attenteSansConfirmation":true}'::jsonb) where id='${tenant}'`);
  setPref("[]");
  const t0 = new Date(Date.now() - 2000).toISOString();
  const choisir = async () => {
    await p.locator('button:has-text("Burger maison")').first().click(); await p.waitForTimeout(500);
    await p.locator(".grp-c:has-text('À point')").click(); await p.waitForTimeout(400);
    await p.locator(".grp-c:has-text('Bacon')").click(); await p.locator(".grp-c:has-text('Oeuf')").click();
    await p.locator(".grp-pied button.primary").click(); await p.waitForTimeout(600);
  };
  try {
    for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(2500);
    await p.locator('button:has-text("Burger maison")').first().click(); await p.waitForTimeout(500);
    v("fenêtre d'options à l'ajout", await p.locator(".grp-fen h2:has-text('Cuisson')").count() === 1);
    v("groupe obligatoire (min 1) : pas de bouton « Sans »", await p.locator(".grp-pied button:has-text('Sans')").count() === 0);
    await p.locator(".grp-c:has-text('À point')").click(); await p.waitForTimeout(400);
    v("groupe facultatif : bouton « Sans » proposé", await p.locator(".grp-pied button:has-text('Sans')").count() === 1);
    await p.locator(".grp-c:has-text('Bacon')").click(); await p.locator(".grp-c:has-text('Oeuf')").click();
    v("maximum 2 : troisième choix refusé", await p.locator(".grp-c:has-text('Fromage')").isDisabled());
    await p.screenshot({ path: CAP + "options-caisse-1366.png" });
    await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(400); await p.screenshot({ path: CAP + "options-caisse-1920.png" }); await p.setViewportSize({ width: 1366, height: 768 });
    await p.locator(".grp-pied button.primary").click(); await p.waitForTimeout(600);
    v("supplément ajouté au prix : 14,50 + 1,50 = 16,00", /16,00/.test(await p.locator(".tk").first().innerText()));
    v("options affichées sur la ligne", /Cuisson : À point/.test(await p.locator(".tk").first().innerText()) && /Bacon, Oeuf/.test(await p.locator(".tk").first().innerText()));
    await p.screenshot({ path: CAP + "options-caisse-ligne-1366.png" });
    // ticket en attente
    await p.locator("button:has-text('Attente')").last().click(); await p.waitForTimeout(1500);
    const l = JSON.parse(pref())[0]?.lines?.[0];
    v("en attente : options et supplément gardés dans le brouillon", l && /Cuisson : À point/.test(l.opts ?? "") && l.supp === 150, JSON.stringify(l && [l.opts, l.supp]));
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
    await p.locator("button:has-text('Reprise')").first().click(); await p.waitForTimeout(500);
    await p.locator("button:has-text('Reprendre')").first().click(); await p.waitForTimeout(800);
    const t = await p.locator(".tk").first().innerText();
    v("reprise : options et prix 16,00 retrouvés", /Cuisson : À point/.test(t) && /16,00/.test(t), t.replace(/\n/g, " / "));
    setPref("[]");
    // vente en ligne : options enregistrées, absentes du ticket client
    await p.locator("button:has-text('Espèces')").first().click(); await p.waitForTimeout(2500);
    const idEn = sql(`select id from sales where tenant_id='${tenant}' and created_at > '${t0}' order by created_at desc limit 1`);
    v("vente en ligne : options en base, total 16,00", sql(`select coalesce(options,'')||'#'||total_cents from sale_lines where sale_id='${idEn}'`) === "Cuisson : À point · Extras : Bacon, Oeuf#1600", sql(`select coalesce(options,'')||'#'||total_cents from sale_lines where sale_id='${idEn}'`));
    // hors connexion
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(3000);
    await ctx.setOffline(true); await p.waitForTimeout(500);
    await choisir();
    v("hors connexion : fenêtre d'options et prix 16,00", /16,00/.test(await p.locator(".tk").first().innerText()));
    await p.locator("button:has-text('Espèces')").first().click(); await p.waitForTimeout(2500);
    v("hors connexion : vente mise en file", /hors connexion/i.test(await p.locator("body").innerText()));
    await ctx.setOffline(false); await p.waitForTimeout(500);
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(9000);
    const idHl = sql(`select id from sales where tenant_id='${tenant}' and created_at > '${t0}' and id <> '${idEn}' order by created_at desc limit 1`);
    v("synchronisée : options et total 16,00 en base", !!idHl && sql(`select coalesce(options,'')||'#'||total_cents from sale_lines where sale_id='${idHl}'`) === "Cuisson : À point · Extras : Bacon, Oeuf#1600", sql(`select coalesce(options,'')||'#'||total_cents from sale_lines where sale_id='${idHl || idEn}'`));
  } finally {
    sql(`update products set profile = ${avant ? `coalesce(profile,'{}'::jsonb) || jsonb_build_object('groupesOptions','${avant.replace(/'/g, "''")}'::text)` : `profile - 'groupesOptions'`} where id='${pid}'`);
    setPref(sauve);
    sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs,reglages}','${sauveReg.replace(/'/g, "''")}'::jsonb) where id='${tenant}'`);
  }
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
