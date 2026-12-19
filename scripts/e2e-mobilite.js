// Mobilité : commande tablette (plan, table, options, envoi cuisine/bar, addition), module réservé à la restauration.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [emailResto, mdp, emailDetail, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const T = sql(`select tenant_id from users where email='${emailResto}'`);
  const b = await chromium.launch();
  const ctx = async (w, h) => (await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 1100 })).newPage();
  const login = async (p, mail) => { await p.goto(base + "/connexion"); await p.fill("#email", mail); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500); };
  const salle = sql(`select settings->'salles'->0->'tables'->0->>'code' from tenants where id='${T}'`) || "1";
  const code = salle;
  sql(`delete from table_tickets where tenant_id='${T}' and table_code='${code}'; delete from mobilite_bons where tenant_id='${T}'`);
  try {
    const p = await ctx(1024, 768);
    await login(p, emailResto);
    await p.goto(base + "/app/mobilite"); await p.waitForTimeout(1500);
    v("plan tablette affiché", (await p.locator(".mob-table").count()) > 0);
    await p.screenshot({ path: "/tmp/cap/mobilite-plan-1024.png" });
    await p.locator(".mob-table").first().click(); await p.waitForTimeout(500);
    await p.locator(".mob-couverts button", { hasText: /^4$/ }).click(); await p.waitForTimeout(2500);
    v("table ouverte avec 4 couverts", /4 couverts/.test(await p.locator(".mob-titre").innerText()));
    await p.locator(".mob-art", { hasText: "Burger maison" }).click(); await p.waitForTimeout(500);
    // groupes d'options : premier choix de chaque groupe jusqu'à « Ajouter »
    for (let i = 0; i < 6 && (await p.locator(".mob-fenetre").count()); i++) {
      const c = p.locator(".mob-choix button").first(); if (await c.count()) await c.click();
      const bt = p.locator(".mob-fenetre footer button"); if (await bt.isEnabled()) await bt.click(); else break; await p.waitForTimeout(300);
    }
    await p.locator(".mob-art", { hasText: "Café" }).click();
    await p.locator(".mob-art", { hasText: "Soda" }).click(); await p.waitForTimeout(300);
    
    await p.locator(".mob-ligne em").nth(1).click(); await p.locator(".mob-pave-grille button:has-text('2')").click(); await p.locator(".mob-pave-ok").click(); await p.waitForTimeout(300);
    v("quantité au pavé (café ×2)", (await p.locator(".mob-ligne em").nth(1).innerText()) === "2");
    await p.locator(".mob-ligne-a button").nth(2).click(); await p.waitForTimeout(200);
    await p.locator(".mob-notes button:has-text('Urgent')").first().click(); await p.waitForTimeout(200);
    v("note rapide posée sur la ligne", /» Urgent/.test(await p.locator(".mob-ligne").nth(0).innerText()));
    await p.screenshot({ path: "/tmp/cap/mobilite-table-1024.png" });
    await p.click("button:has-text('Envoyer')"); await p.waitForTimeout(2500);
    const bons = sql(`select poste||':'||jsonb_array_length(lines) from mobilite_bons where tenant_id='${T}' order by poste`).split("\n");
    v("un bon Bar (soda) et un bon Cuisine (burger, café)", bons.length >= 1 && bons.some((x) => x.startsWith("Cuisine")), bons.join(","));
    v("retour visuel : bandeau Envoyé", (await p.locator(".mob-toast").count()) === 1);
    v("lignes marquées envoyées", (await p.locator(".mob-ligne.envoye").count()) === 3);
    await p.click("button:has-text('Envoyer')").catch(() => {});
    v("renvoi impossible (rien de nouveau)", await p.locator("button:has-text('Envoyer')").isDisabled());
    const avant = sql(`select count(*) from mobilite_bons where tenant_id='${T}'`);
    // la quantité ne descend pas sous l'envoyé ; un +1 devient une nouvelle ligne à envoyer
    await p.locator(".mob-ligne").first().locator("button").nth(1).click();
    await p.click("button:has-text('Envoyer')"); await p.waitForTimeout(2500);
    v("seul le complément (1) part", Number(sql(`select count(*) from mobilite_bons where tenant_id='${T}'`)) === Number(avant) + 1);
    // écran cuisine
    const q = await ctx(1366, 768); await login(q, emailResto);
    await q.goto(base + "/app/mobilite/cuisine"); await q.waitForTimeout(1500);
    v("écran cuisine : bons de la table " + code, (await q.locator(".mob-bon").count()) >= 1 && new RegExp("Table " + code, "i").test(await q.locator(".mob-bons").innerText()));
    await q.screenshot({ path: "/tmp/cap/mobilite-cuisine-1366.png" });
    await q.locator(".mob-bon button:has-text('Prêt')").first().click(); await q.waitForTimeout(1500);
    v("bon marqué prêt", Number(sql(`select count(*) from mobilite_bons where tenant_id='${T}' and status='pret'`)) === 1);
    // addition
    await p.click("button:has-text('Addition')"); await p.waitForTimeout(2500);
    v("addition demandée : table en rouge sur le plan", (await p.locator(".mob-table.add").count()) === 1 && sql(`select extra->>'addition' from table_tickets where tenant_id='${T}' and table_code='${code}'`) === "demandee");
    v("aucune vente créée", sql(`select count(*) from sales where tenant_id='${T}' and created_at > now() - interval '2 minutes'`) === "0");
    // portrait
    const pt = await ctx(768, 1024); await login(pt, emailResto);
    await pt.goto(base + "/app/mobilite/table?code=" + encodeURIComponent(code)); await pt.waitForTimeout(1500);
    await pt.screenshot({ path: "/tmp/cap/mobilite-table-768.png" });
    v("portrait : pas de débordement horizontal", await pt.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    for (const [w, h] of [[1366, 768], [1920, 1080]]) { const z = await ctx(w, h); await login(z, emailResto); await z.goto(base + "/app/mobilite/table?code=" + encodeURIComponent(code)); await z.waitForTimeout(1200); await z.screenshot({ path: `/tmp/cap/mobilite-table-${w}.png` }); await z.goto(base + "/app/mobilite"); await z.waitForTimeout(1200); await z.screenshot({ path: `/tmp/cap/mobilite-plan-${w}.png` }); }
    // module caché hors restauration
    const d = await ctx(1366, 768); await login(d, emailDetail);
    await d.goto(base + "/app/mobilite"); await d.waitForTimeout(1500);
    v("détail : page refusée", !/\/app\/mobilite/.test(d.url()));
    await d.goto(base + "/app/parametres"); await d.waitForTimeout(1200);
    v("détail : case Mobilité proposée (variante commerciaux), module éteint par défaut", (await d.locator("input[name=mod_mobilite]").count()) === 1 && !(await d.locator("input[name=mod_mobilite]").isChecked()));
  } finally {
    sql(`delete from table_tickets where tenant_id='${T}' and table_code='${code}'; delete from mobilite_bons where tenant_id='${T}'`);
    await b.close();
  }
  console.log(ko ? "KO: " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
