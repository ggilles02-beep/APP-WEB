// Temps de service à la carte : temps par défaut de l'article, changement en un geste, envoi par service, bons et écran cuisine.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [emailResto, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const T = sql(`select tenant_id from users where email='${emailResto}'`);
  const code = "1";
  const orig = sql(`select json_agg(json_build_object('n', name, 'a', attributes)) from products where tenant_id='${T}' and name in ('Salade César','Burger maison','Tiramisu','Soda 33 cl')`);
  const clean = () => sql(`delete from table_tickets where tenant_id='${T}' and table_code='${code}'; delete from mobilite_bons where tenant_id='${T}'`);
  clean();
  const setT = (n, t) => sql(`update products set attributes = (attributes - 'temps') ${t ? `|| '{"temps":"${t}"}'::jsonb` : ""} where tenant_id='${T}' and name='${n}'`);
  setT("Salade César", "Entrée"); setT("Burger maison", "Plat"); setT("Tiramisu", "Dessert"); setT("Soda 33 cl", "");
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true })).newPage();
  const ligne = (nom) => p.locator(".mob-ligne", { hasText: nom });
  const btns = async () => (await p.locator(".mob-services button, .mob-actions .btn.primary").allInnerTexts()).join(" | ");
  try {
    await p.goto(base + "/connexion"); await p.fill("#email", emailResto); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
    await p.goto(base + "/app/mobilite"); await p.waitForTimeout(1200);
    await p.locator(".mob-table").first().click(); await p.locator(".mob-couverts button", { hasText: /^2$/ }).click(); await p.waitForTimeout(2500);
    for (const n of ["Tiramisu", "Soda 33 cl", "Salade César", "Burger maison"]) { await p.locator(".mob-art", { hasText: n }).first().click(); await p.waitForTimeout(350); if (await p.locator(".mob-fenetre footer button").count()) { while (await p.locator(".mob-fenetre footer button").count()) { const c = p.locator(".mob-choix button").first(); if (await c.count()) await c.click(); await p.locator(".mob-fenetre footer button").click(); await p.waitForTimeout(250); } } }
    v("temps par défaut repris de la fiche", /Dessert/.test(await ligne("Tiramisu").innerText()) && /Entrée/.test(await ligne("Salade").innerText()) && /Plat/.test(await ligne("Burger").innerText()) && /Avec la commande/.test(await ligne("Soda").innerText()));
    const b0 = await btns(); v("boutons : Envoyer (2), plat (1), dessert (1)", /Envoyer : plat \(1\)/.test(b0) && /Envoyer : dessert \(1\)/.test(b0) && /Envoyer \(2\)/.test(b0), b0);
    await p.screenshot({ path: "/tmp/cap/mobilite-carte-temps-1024.png" });
    // geste : Dessert → Temps 4 → Avec la commande
    await ligne("Tiramisu").locator(".mob-temps-b").click();
    v("un geste : dessert devient temps 4", /Envoyer : temps 4 \(1\)/.test(await btns()) && !/dessert/.test(await btns()), await btns());
    await ligne("Tiramisu").locator(".mob-temps-b").click();
    v("encore un geste : avec la commande, part au premier envoi", /Envoyer \(3\)/.test(await btns()), await btns());
    for (let i = 0; i < 3; i++) await ligne("Tiramisu").locator(".mob-temps-b").click();
    v("trois gestes : retour au dessert", /Envoyer : dessert \(1\)/.test(await btns()), await btns());
    await p.click(".mob-actions .btn.primary"); await p.waitForTimeout(2500);
    let bons = sql(`select poste||'|'||(lines->0->>'label')||'|'||coalesce(lines->0->>'temps','-') from mobilite_bons where tenant_id='${T}' order by poste`).split("\n");
    v("premier envoi : salade (Entrée) en cuisine, soda sans temps au bar, rien d'autre", bons.length === 2 && bons[0] === "Bar|Soda 33 cl|-" && bons[1] === "Cuisine|Salade César|Entrée", bons.join(" ; "));
    await p.click(".mob-services button:has-text('plat')"); await p.waitForTimeout(2500);
    bons = sql(`select poste||'|'||(lines->0->>'label')||'|'||coalesce(lines->0->>'temps','-') from mobilite_bons where tenant_id='${T}' order by sent_at`).split("\n");
    v("envoyer le plat : le burger part avec le temps Plat", bons.length === 3 && bons[2] === "Cuisine|Burger maison|Plat", bons.join(" ; "));
    v("il ne reste que le dessert", /dessert/.test(await btns()) && !/plat/.test(await btns()), await btns());
    await p.screenshot({ path: "/tmp/cap/mobilite-carte-service-1024.png" });
    await p.click(".mob-services button:has-text('dessert')"); await p.waitForTimeout(2500);
    v("dessert envoyé : plus de bouton de service", (await p.locator(".mob-services button").count()) === 0);
    v("ticket : toutes les lignes envoyées", sql(`select count(*) from table_tickets t, jsonb_array_elements(t.lines::jsonb) l where t.tenant_id='${T}' and t.table_code='${code}' and (l->>'env')::int = (l->>'quantity')::int`) === "4");
    // écran cuisine
    await p.goto(base + "/app/mobilite/cuisine"); await p.waitForTimeout(1500);
    const txt = await p.locator("body").innerText();
    v("écran cuisine : temps Entrée, Plat, Dessert affichés", /ENTRÉE/i.test(txt) && /PLAT/i.test(txt) && /DESSERT/i.test(txt));
    await p.setViewportSize({ width: 1366, height: 768 }); await p.waitForTimeout(500); await p.screenshot({ path: "/tmp/cap/mobilite-carte-cuisine-1366.png" });
  } finally {
    await b.close(); clean();
    for (const o of JSON.parse(orig || "[]")) sql(`update products set attributes='${JSON.stringify(o.a).replace(/'/g, "''")}'::jsonb where tenant_id='${T}' and name='${o.n.replace(/'/g, "''")}'`);
  }
  console.log(ko ? "KO: " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
