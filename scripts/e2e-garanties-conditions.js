// Conditions de garantie en pied : ticket + facture A4, masquage, texte propre à l'article. Compte de test.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
const CAP = "/mnt/project-files/caisse-web/captures/";
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await ctx.newPage();
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  const prods = sql(`select id||'|'||coalesce(profile::text,'{}') from products where tenant_id='${tenant}' and name='Article auto' and parent_id is null`).split("\n");
  const sauveSoc = sql(`select coalesce(settings->'company'->'articles','{}') from tenants where id='${tenant}'`);
  const restaure = () => { for (const l of prods) { const [id, pr] = [l.slice(0, l.indexOf("|")), l.slice(l.indexOf("|") + 1)]; sql(`update products set profile='${pr.replace(/'/g, "''")}'::jsonb where id='${id}'`); } };
  try {
    sql(`update products set profile = coalesce(profile,'{}'::jsonb) || '{"garantie":"24"}'::jsonb where tenant_id='${tenant}' and name='Article auto' and parent_id is null`);
    for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
    await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(400);
    await p.locator(".tk-pay button").first().click(); await p.waitForTimeout(4000);
    const sid = sql(`select id from sales where tenant_id='${tenant}' order by created_at desc limit 1`);
    const cli = sql(`insert into tiers (tenant_id, type, name, code, profile) values ('${tenant}','client','Client Test Garantie','CTG','{"address1":"3 rue du Test","zip":"97100","city":"Basse-Terre"}') returning id`).split("\n")[0];
    sql(`set caisse.restauration='on'; update sales set customer_id='${cli}' where id='${sid}'`);
    v("ligne vendue avec fin de garantie", sql(`select count(*) from sale_lines where sale_id='${sid}' and garantie_mois=24 and garantie_fin is not null`) !== "0");
    await p.goto(base + `/app/ticket/${sid}?apercu=1`); await p.waitForTimeout(1500);
    let t = await p.locator("body").innerText();
    v("ticket : ligne « Garantie 24 mois, jusqu'au »", /Garantie 24 mois, jusqu'au \d\d\/\d\d\/\d{4}/.test(t));
    v("ticket : conditions en pied", /garantie l[ée]gale/i.test(t), t.slice(-300).replace(/\n/g, " | "));
    await p.screenshot({ path: CAP + "garantie-ticket-1366.png" });
    await p.goto(base + `/app/ticket/${sid}/facture?apercu=1`); await p.waitForTimeout(1500);
    t = await p.locator("body").innerText();
    v("facture A4 : désignation avec garantie", /Garantie 24 mois/.test(t));
    v("facture A4 : bloc conditions", /garantie l[ée]gale/i.test(await p.locator(".dr-pied .dr-mentions").first().innerText().catch(() => "")));
    await p.screenshot({ path: CAP + "garantie-facture-1366.png" });
    await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(500); await p.screenshot({ path: CAP + "garantie-facture-1920.png" });
    await p.goto(base + `/app/ticket/${sid}?apercu=1`); await p.waitForTimeout(800); await p.screenshot({ path: CAP + "garantie-ticket-1920.png" });
    await p.setViewportSize({ width: 1366, height: 768 });
    // texte propre à l'article
    sql(`update products set profile = profile || '{"garantieTexte":"Texte article XYZ retour atelier"}'::jsonb where tenant_id='${tenant}' and name='Article auto' and parent_id is null`);
    // la garantie vendue est fixée à la vente : on relit les conditions avec la nouvelle fiche
    await p.goto(base + `/app/ticket/${sid}?apercu=1`); await p.waitForTimeout(1200);
    v("texte propre à l'article prioritaire", /Texte article XYZ/.test(await p.locator("body").innerText()));
    // masquer
    sql(`update tenants set settings = jsonb_set(settings,'{company,articles,garantieMasquer}','true'::jsonb,true) where id='${tenant}'`);
    await p.goto(base + `/app/ticket/${sid}?apercu=1`); await p.waitForTimeout(1200);
    t = await p.locator("body").innerText();
    v("masquage : conditions absentes, dates conservées", !/Texte article XYZ/.test(t) && /Garantie 24 mois/.test(t));
  } finally {
    restaure();
    sql(`update tenants set settings = jsonb_set(settings,'{company,articles}','${sauveSoc.replace(/'/g, "''")}'::jsonb,true) where id='${tenant}'`);
    sql(`set caisse.restauration='on'; update sales set customer_id=null where customer_id in (select id from tiers where tenant_id='${tenant}' and name='Client Test Garantie'); delete from tiers where tenant_id='${tenant}' and name='Client Test Garantie'`);
  }
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(0);
})();
