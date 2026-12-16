// Ticket en attente = brouillon : ni vente, ni stock, ni numéro ; fermeture refusée tant qu'il en reste ; abandon journalisé ; anciens signalés ; bon provisoire ; prix relus à la reprise.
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
  const pref = () => sql(`select coalesce(valeur::text,'[]') from preferences where tenant_id='${tenant}' and user_id='' and cle='caisse_attente'`) || "[]";
  const sauve = pref();
  const setPref = (j) => sql(`insert into preferences (tenant_id,user_id,cle,valeur,updated_at) values ('${tenant}','','caisse_attente','${j.replace(/'/g, "''")}'::jsonb, now()) on conflict (tenant_id,user_id,cle) do update set valeur=excluded.valeur`);
  const sauveReg = sql(`select coalesce(settings#>'{caisses,0,prefs,reglages}','{}') from tenants where id='${tenant}'`);
  let pid = "", prix0 = "";
  try {
    setPref("[]");
    sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs,reglages}', coalesce(settings#>'{caisses,0,prefs,reglages}','{}'::jsonb) || '{"attenteActive":true,"attenteSansConfirmation":true}'::jsonb) where id='${tenant}'`);
    for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
    const ventes0 = sql(`select count(*) from sales where tenant_id='${tenant}'`);
    const maxNum0 = sql(`select coalesce(max(number),0) from sales where tenant_id='${tenant}'`);
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
    await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(300);
    await p.locator(".tk-reprise:has-text('Reprise'), button:has-text('Attente')").first().isVisible();
    await p.locator("button:has-text('Attente')").last().click(); await p.waitForTimeout(1500);
    let liste = JSON.parse(pref());
    v("mise en attente : 1 brouillon avec identifiant et caisse", liste.length === 1 && !!liste[0].id && !!liste[0].caisse, JSON.stringify([liste.length, liste[0] && liste[0].caisse]));
    v("brouillon : aucune vente, aucun numéro consommé", sql(`select count(*) from sales where tenant_id='${tenant}'`) === ventes0 && sql(`select coalesce(max(number),0) from sales where tenant_id='${tenant}'`) === maxNum0);
    // Bon provisoire
    await p.reload(); await p.waitForTimeout(1500);
    await p.locator("button:has-text('Reprise')").first().click(); await p.waitForTimeout(500);
    await p.evaluate(() => { HTMLIFrameElement.prototype.remove = function () {}; });
    await p.locator("button:has-text('Bon provisoire')").first().click(); await p.waitForTimeout(1200);
    const bon = await p.evaluate(() => [...document.querySelectorAll("iframe")].map((f) => f.srcdoc).find((x) => x.includes("NON VALIDÉ")) || "");
    v("bon provisoire : « NON VALIDÉ, ceci n'est pas un ticket », sans numéro", /NON VALIDÉ/.test(bon) && /ceci n'est pas un ticket/.test(bon) && !/Ticket N°/.test(bon) && /TOTAL À PAYER/.test(bon));
    // Fermeture refusée
    const jour = sql(`select id from days where tenant_id='${tenant}' and caisse_code='001' and status='open' limit 1`);
    await p.goto(base + `/app/journee/fermeture?id=${jour}`); await p.waitForTimeout(1000);
    const txt = await p.locator("body").innerText();
    v("fermeture : liste des tickets en attente", /1 ticket\(s\) en attente/.test(txt) && /Reprendre/.test(txt) && /Abandonner/.test(txt));
    v("fermeture : bouton désactivé", await p.locator("button:has-text('Fermer la journée')").isDisabled());
    await p.evaluate(() => { const bt = [...document.querySelectorAll("button")].find((x) => /Fermer la journée/.test(x.textContent)); bt.disabled = false; bt.click(); });
    await p.waitForTimeout(1500);
    v("fermeture forcée : refusée côté serveur, journée toujours ouverte", /err=attente/.test(p.url()) && Number(sql(`select count(*) from days where tenant_id='${tenant}' and status='open'`)) >= 1, p.url());
    await p.setViewportSize({ width: 1366, height: 768 }); await p.screenshot({ path: CAP + "attente-fermeture-1366.png" });
    await p.setViewportSize({ width: 1920, height: 1080 }); await p.screenshot({ path: CAP + "attente-fermeture-1920.png" });
    // Abandon journalisé
    await p.locator("button:has-text('Abandonner')").first().click(); await p.waitForTimeout(1500);
    v("abandon : brouillon retiré", JSON.parse(pref()).length === 0);
    v("abandon journalisé", Number(sql(`select count(*) from events where tenant_id='${tenant}' and type='attente' and message like 'Ticket en attente abandonné%' and created_at > now() - interval '5 minutes'`)) >= 1);
    // Brouillon d'un jour précédent : signalé, liste ouverte
    setPref(JSON.stringify([{ id: "vieux-1", at: "09:12", jour: "2020-01-02", caisse: "001", customerId: "", globalDiscount: 0, extra: {}, lines: [] }]));
    await p.setViewportSize({ width: 1366, height: 768 });
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
    const t2 = await p.locator("body").innerText();
    v("jour précédent : signalé à l'ouverture de la caisse", /en attente d'un jour précédent/.test(t2));
    await p.screenshot({ path: CAP + "attente-ancien-1366.png" });
    // Prix relus à la reprise
    setPref("[]");
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
    await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(300);
    await p.locator("button:has-text('Attente')").last().click(); await p.waitForTimeout(1500);
    const brut = JSON.parse(pref())[0].lines[0].product;
    pid = brut.id; prix0 = String(brut.priceCents);
    sql(`update products set price_cents=${brut.priceCents + 100} where id='${pid}'`);
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
    await p.locator("button:has-text('Reprise')").first().click(); await p.waitForTimeout(500);
    await p.locator("button:has-text('Reprendre')").first().click(); await p.waitForTimeout(800);
    const t3 = await p.locator("body").innerText();
    v("reprise : prix du jour relu et signalé", /Prix mis à jour à la reprise : 1 article/.test(t3) && t3.includes(((brut.priceCents + 100) / 100).toFixed(2).replace(".", ",")));
  } finally {
    if (pid) sql(`update products set price_cents=${prix0} where id='${pid}'`);
    setPref(sauve);
    sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs,reglages}','${sauveReg.replace(/'/g, "''")}'::jsonb) where id='${tenant}'`);
  }
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(0);
})();
