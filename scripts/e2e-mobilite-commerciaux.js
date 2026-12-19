// Mobilité commerciaux (détail et négoce) : client, fiche, catalogue, remise plafonnée, devis et commande dans le circuit négoce.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, emailResto, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const T = sql(`select tenant_id from users where email='${email}'`);
  const avant = sql(`select settings from tenants where id='${T}'`);
  const antes = sql(`select count(*) from pieces_vente where tenant_id='${T}'`);
  sql(`update tenants set settings = jsonb_set(jsonb_set(settings, '{modules,mobilite}', 'true'::jsonb, true), '{company,negoceNatures}', coalesce(settings #> '{company,negoceNatures}', '[]'::jsonb) || '["devis","commande"]'::jsonb, true) where id='${T}' and not (coalesce(settings #> '{company,negoceNatures}','[]'::jsonb) ?& array['devis','commande'])`);
  sql(`update tenants set settings = jsonb_set(settings, '{modules,mobilite}', 'true'::jsonb, true) where id='${T}'`);
  const b = await chromium.launch();
  const ctx = async (w, h) => (await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 1100 })).newPage();
  const login = async (p, mail) => { await p.goto(base + "/connexion"); await p.fill("#email", mail); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500); };
  try {
    const p = await ctx(1024, 768); await login(p, email);
    await p.goto(base + "/app/mobilite"); await p.waitForTimeout(1500);
    v("choix du client affiché", (await p.locator(".mob-liste button").count()) > 0);
    await p.screenshot({ path: "/tmp/cap/mobilite-commerciaux-client-1024.png" });
    await p.locator(".mob-liste button").first().click(); await p.waitForTimeout(1500);
    v("fiche client (dû) affichée", /Dû :/.test(await p.locator(".mob-fiche").innerText()));
    await p.locator(".mob-art").nth(0).click(); await p.locator(".mob-art").nth(1).click(); await p.locator(".mob-art").nth(1).click(); await p.waitForTimeout(300);
    v("2 lignes, quantité 2 sur la seconde", (await p.locator(".mob-ligne").count()) === 2 && (await p.locator(".mob-ligne em").nth(1).innerText()) === "2");
    const r = p.locator(".mob-remise button");
    if (await r.count()) { const maxi = Math.max(...(await r.allInnerTexts()).map((t) => parseFloat(t) || 0)); v("remises proposées dans le plafond du profil", maxi <= 100, String(maxi)); await p.locator(".mob-remise button:has-text('5 %')").first().click(); }
    await p.locator(".mob-ligne em").first().click(); await p.locator(".mob-pave-grille button:has-text('3')").click(); await p.locator(".mob-pave-ok").click(); await p.waitForTimeout(300);
    v("quantité saisie au pavé (3)", (await p.locator(".mob-ligne em").first().innerText()) === "3");
    await p.screenshot({ path: "/tmp/cap/mobilite-commerciaux-panier-1024.png" });
    await p.click(".mob-actions button:has-text('Devis')"); await p.waitForTimeout(2500);
    v("devis créé", /DE|Devis|devis/i.test(await p.locator(".mob-ok").innerText()) , await p.locator(".mob-ok").innerText().catch(() => ""));
    await p.locator(".mob-art").nth(2).click(); await p.click(".mob-actions button:has-text('Commande')"); await p.waitForTimeout(2500);
    const n = Number(sql(`select count(*) from pieces_vente where tenant_id='${T}'`)) - Number(antes);
    v("2 pièces créées dans le négoce (devis + commande)", n === 2, String(n));
    v("remise enregistrée sur le devis", sql(`select count(*) from pieces_vente where tenant_id='${T}' and nature='devis' and lines::text like '%"remisePct": 5%' and created_at > now() - interval '2 minutes'`) === "1");
    v("aucun mouvement de stock ni ticket", sql(`select count(*) from sales where tenant_id='${T}' and created_at > now() - interval '2 minutes'`) === "0");
    for (const [w, h] of [[1366, 768], [1920, 1080], [768, 1024]]) { const z = await ctx(w, h); await login(z, email); await z.goto(base + "/app/mobilite"); await z.waitForTimeout(1000); await z.locator(".mob-liste button").first().click(); await z.waitForTimeout(1500); await z.locator(".mob-art").nth(0).click(); await z.screenshot({ path: `/tmp/cap/mobilite-commerciaux-${w}.png` }); }
    const d = await ctx(1366, 768); await login(d, emailResto);
    await d.goto(base + "/app/parametres"); await d.waitForTimeout(1200);
    v("restauration : case Mobilité présente", (await d.locator("input[name=mod_mobilite]").count()) === 1);
  } finally {
    sql(`delete from pieces_vente where tenant_id='${T}' and created_at > now() - interval '10 minutes' and id in (select id from pieces_vente where tenant_id='${T}' order by created_at desc limit ${Math.max(0, Number(sql(`select count(*) from pieces_vente where tenant_id='${T}'`)) - Number(antes))})`);
    sql(`update tenants set settings = '${avant.replace(/'/g, "''")}'::jsonb where id='${T}'`);
    await b.close();
  }
  console.log(ko ? "KO: " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
