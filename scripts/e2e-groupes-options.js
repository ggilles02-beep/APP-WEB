// Groupes d'options (restauration) : fenêtres successives cuisson > sauce > accompagnement, choix notés sur la ligne ; absents du détail. Compte de test.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  p.on("dialog", (d) => d.accept());
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  const pid = sql(`select id from products where tenant_id='${tenant}' and name='Burger maison' limit 1`);
  const avant = sql(`select coalesce(profile->>'groupesOptions','') from products where id='${pid}'`);
  const G = JSON.stringify([{ nom: "Cuisson", obligatoire: true, multiple: false, choix: ["Saignant", "À point", "Bien cuit"] }, { nom: "Sauce", obligatoire: false, multiple: false, choix: ["Poivre", "Roquefort"] }, { nom: "Accompagnement", obligatoire: true, multiple: true, choix: ["Frites", "Salade", "Légumes"] }]);
  sql(`update products set profile = coalesce(profile,'{}'::jsonb) || jsonb_build_object('groupesOptions','${G}'::text) where id='${pid}'`);
  try {
    for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
    await p.locator('button:has-text("Burger maison")').first().click(); await p.waitForTimeout(500);
    v("fenêtre Cuisson", await p.locator(".grp-fen h2:has-text('Cuisson')").count() === 1);
    await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/groupes-options-1-1366.png" });
    await p.locator(".grp-c:has-text('À point')").click(); await p.waitForTimeout(400);
    v("fenêtre Sauce ensuite", await p.locator(".grp-fen h2:has-text('Sauce')").count() === 1);
    await p.locator("button:has-text('Sans')").click(); await p.waitForTimeout(400);
    v("fenêtre Accompagnement", await p.locator(".grp-fen h2:has-text('Accompagnement')").count() === 1);
    v("Valider bloqué sans choix", await p.locator(".grp-pied button.primary").isDisabled());
    await p.locator(".grp-c:has-text('Frites')").click(); await p.locator(".grp-c:has-text('Salade')").click();
    await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/groupes-options-3-1366.png" });
    await p.locator(".grp-pied button.primary").click(); await p.waitForTimeout(600);
    v("fenêtres fermées", await p.locator(".grp-fen").count() === 0);
    await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/groupes-options-ligne-1366.png" });
    await p.locator('button:has-text("Espèces")').first().click(); await p.waitForTimeout(2500);
    const n = sql(`select string_agg(sl.note, ' | ') from sale_lines sl join sales s on s.id=sl.sale_id where s.tenant_id='${tenant}' and sl.product_id='${pid}' and s.created_at > now() - interval '2 minutes'`);
    v("choix notés sur la ligne vendue", /Cuisson : À point/.test(n) && /Accompagnement : Frites, Salade/.test(n) && !/Sauce/.test(n), n);
    await p.setViewportSize({ width: 1920, height: 1080 });
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(1800);
    await p.locator('button:has-text("Burger maison")').first().click(); await p.waitForTimeout(500);
    await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/groupes-options-1-1920.png" });
    await p.keyboard.press("Escape");
    await p.goto(base + `/app/articles/fiche?id=${pid}`); await p.waitForTimeout(1500);
    v("éditeur de groupes dans la fiche article", await p.locator(".grp-ed-l").count() === 3);
  } finally {
    sql(avant ? `update products set profile = profile || jsonb_build_object('groupesOptions','${avant.replace(/'/g, "''")}'::text) where id='${pid}'` : `update products set profile = profile - 'groupesOptions' where id='${pid}'`);
  }
  console.log(ko ? ko + " KO" : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
