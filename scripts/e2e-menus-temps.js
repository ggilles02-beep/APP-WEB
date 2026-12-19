// Menus en plusieurs temps : formule à prix unique, choix par temps, envoi par service (entrée, plat, dessert), bons cuisine par temps.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [emailResto, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const T = sql(`select tenant_id from users where email='${emailResto}'`);
  const code = "1";
  const groupes = JSON.stringify([
    { nom: "Entrée", choix: [{ nom: "Salade", supp: 0 }, { nom: "Soupe", supp: 0 }], min: 1, max: 1, temps: 1 },
    { nom: "Plat", choix: [{ nom: "Steak", supp: 0 }, { nom: "Poisson", supp: 200 }], min: 1, max: 1, temps: 2 },
    { nom: "Dessert", choix: [{ nom: "Tarte", supp: 0 }, { nom: "Glace", supp: 0 }], min: 1, max: 1, temps: 3 },
    { nom: "Boisson", choix: [{ nom: "Eau", supp: 0 }], min: 1, max: 1, poste: "Bar" },
  ]).replace(/'/g, "''");
  const clean = () => { sql(`delete from table_tickets where tenant_id='${T}' and table_code='${code}'; delete from mobilite_bons where tenant_id='${T}'; delete from products where tenant_id='${T}' and sku='ZZ-FORMULE'`); };
  clean();
  sql(`insert into products (tenant_id, sku, name, price_cents, vat_rate, type, profile) values ('${T}','ZZ-FORMULE','Formule Midi',2200,1000,'formule', jsonb_build_object('groupesOptions','${groupes}'::jsonb))`);
  const b = await chromium.launch(); const ctx = async (w, h) => (await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 1100 })).newPage();
  const p = await ctx(1024, 768);
  try {
    await p.goto(base + "/connexion"); await p.fill("#email", emailResto); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
    await p.goto(base + "/app/mobilite"); await p.waitForTimeout(1200);
    await p.locator(".mob-table").first().click(); await p.locator(".mob-couverts button", { hasText: /^2$/ }).click(); await p.waitForTimeout(2500);
    await p.locator(".mob-art", { hasText: "Formule Midi" }).click(); await p.waitForTimeout(400);
    for (const choix of ["Soupe", "Poisson", "Glace", "Eau"]) { await p.locator(".mob-choix button", { hasText: choix }).click(); await p.locator(".mob-fenetre footer button").click(); await p.waitForTimeout(300); }
    const l0 = p.locator(".mob-ligne").first();
    v("formule : une ligne à 24,00 € (22 € + 2 € de supplément)", /24[,.]00/.test((await l0.innerText()).replace(/\s/g,' ')), (await l0.innerText()).replace(/\n/g,' / '));
    v("trois temps affichés sur la ligne", (await l0.locator(".mob-temps span").count()) === 3);
    await p.screenshot({ path: "/tmp/cap/mobilite-formule-1024.png" });
    await p.click(".mob-actions .btn.primary"); await p.waitForTimeout(2500);
    let bons = sql(`select poste||'|'||(lines->0->>'temps')||'|'||(lines->0->>'label') from mobilite_bons where tenant_id='${T}' order by poste`).split("\n");
    v("premier envoi : entrée en cuisine, boisson au bar", bons.length === 2 && bons[0].startsWith("Bar|") && /Cuisine\|Entrée/.test(bons[1]), bons.join(" ; "));
    v("ticket : temps 1 envoyé, formule pas terminée", sql(`select (lines->0->'tenv')::text ||'|'|| coalesce(lines->0->>'env','-') from table_tickets where tenant_id='${T}' and table_code='${code}'`) === "[1]|-");
    v("bouton « Envoyer : plat » proposé", (await p.locator(".mob-services .btn", { hasText: /plat/i }).count()) === 1 && (await p.locator(".mob-services .btn", { hasText: /dessert/i }).count()) === 1);
    await p.screenshot({ path: "/tmp/cap/mobilite-formule-service-1024.png" });
    await p.locator(".mob-services .btn", { hasText: /plat/i }).click(); await p.waitForTimeout(2500);
    bons = sql(`select poste||'|'||(lines->0->>'temps')||'|'||(lines->0->'opts')::text from mobilite_bons where tenant_id='${T}' and lines->0->>'temps'='Plat'`).split("\n");
    v("« envoyer le plat » : un bon Plat avec le choix Poisson, rien d'autre", bons.length === 1 && /Poisson/.test(bons[0]) && !/Soupe/.test(bons[0]), bons.join(";"));
    v("le plat ne repart pas deux fois", Number(sql(`select count(*) from mobilite_bons where tenant_id='${T}' and lines->0->>'temps'='Plat'`)) === 1);
    await p.locator(".mob-services .btn", { hasText: /dessert/i }).click(); await p.waitForTimeout(2500);
    v("dessert envoyé : formule complète (env = quantité)", sql(`select (lines->0->'tenv')::text ||'|'|| (lines->0->>'env') from table_tickets where tenant_id='${T}' and table_code='${code}'`) === "[1, 2, 3]|1");
    v("plus de bouton de service", (await p.locator(".mob-services .btn").count()) === 0);
    // une formule de plus = nouvelle ligne (la première est en service)
    await p.locator(".mob-ligne-a button").nth(1).click(); await p.waitForTimeout(300);
    v("+ sur une formule servie crée une nouvelle ligne", (await p.locator(".mob-ligne").count()) === 2);
    // addition refusée tant qu'il reste du neuf
    v("addition bloquée avec une formule neuve", await p.locator("button:has-text('Addition')").isDisabled());
    const q = await ctx(1366, 768); await q.goto(base + "/connexion"); await q.fill("#email", emailResto); await q.fill("#password", mdp); await q.click("button:has-text('Se connecter')"); await q.waitForTimeout(2500);
    await q.goto(base + "/app/mobilite/cuisine"); await q.waitForTimeout(1500);
    const tx = await q.locator(".mob-bons").innerText();
    v("écran cuisine : badges Entrée, Plat, Dessert", /ENTRÉE/i.test(tx) && /PLAT/i.test(tx) && /DESSERT/i.test(tx));
    await q.screenshot({ path: "/tmp/cap/mobilite-formule-cuisine-1366.png" });
    for (const [w, h] of [[768, 1024], [1366, 768], [1920, 1080]]) { const z = await ctx(w, h); await z.goto(base + "/connexion"); await z.fill("#email", emailResto); await z.fill("#password", mdp); await z.click("button:has-text('Se connecter')"); await z.waitForTimeout(2500); await z.goto(base + "/app/mobilite/table?code=" + code); await z.waitForTimeout(1200); await z.screenshot({ path: `/tmp/cap/mobilite-formule-${w}.png` }); }
  } finally { clean(); await b.close(); }
  console.log(ko ? "KO: " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
