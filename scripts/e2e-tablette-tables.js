// Gestion des tables sur tablette (Mobilité) : réservations du jour, arrivée, transfert et fusion depuis le plan, addition imprimable.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
const CAP = "/mnt/project-files/caisse-web/captures/";
(async () => {
  const T = sql(`select tenant_id from users where email='${email}'`);
  const jour = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  const clean = () => sql(`delete from table_tickets where tenant_id='${T}' and table_code in ('1','2','7'); delete from reservations_tables where tenant_id='${T}' and nom='Test Resa'; delete from mobilite_bons where tenant_id='${T}'`);
  clean();
  sql(`insert into reservations_tables (tenant_id, table_code, day, heure, covers, nom, telephone) values ('${T}','2','${jour}','23:30',4,'Test Resa','0690000000')`);
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true }); const p = await ctx.newPage();
  const tuile = (c) => p.locator(".mob-table", { has: p.locator("b", { hasText: new RegExp("^" + c + "$") }) });
  try {
    await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
    await p.goto(base + "/app/mobilite"); await p.waitForTimeout(1500);
    v("plan : boutons Transférer et Réservations", await p.locator(".mob-bar button:has-text('Transférer')").count() === 1 && await p.locator(".mob-bar button:has-text('Réservations')").count() === 1);
    v("la table réservée porte l'heure et le nom", /23:30/.test(await tuile("2").innerText()), await tuile("2").innerText());
    await p.screenshot({ path: CAP + "tablette-plan-resa-1024.png" });
    await p.locator(".mob-bar button:has-text('Réservations')").click(); await p.waitForTimeout(500);
    v("liste des réservations du jour", /Test Resa/.test(await p.locator(".mob-resas").innerText()));
    await p.screenshot({ path: CAP + "tablette-reservations-1024.png" });
    await p.locator(".mob-resa-l button:has-text('Arrivée')").first().click(); await p.waitForTimeout(2500);
    v("arrivée : la table 2 s'ouvre avec 4 couverts sur la tablette", /mobilite\/table\?code=2/.test(p.url()) && sql(`select covers from table_tickets where tenant_id='${T}' and table_code='2'`) === "4", p.url());
    v("table : lien « Voir l'addition »", await p.locator("a", { hasText: /Voir l.addition/ }).count() === 1);
    await p.goto(base + "/app/mobilite"); await p.waitForTimeout(1500);
    // transfert 2 -> 7
    await p.locator(".mob-bar button:has-text('Transférer')").click(); await tuile("2").click(); await p.waitForTimeout(300);
    v("mode transfert : consigne affichée", /table d'arrivée/.test(await p.locator(".mob-mode").innerText()));
    await p.screenshot({ path: CAP + "tablette-transfert-1024.png" });
    await tuile("7").click(); await p.waitForTimeout(1800);
    v("transfert depuis le plan : 2 vers 7", sql(`select string_agg(table_code, ',') from table_tickets where tenant_id='${T}' and table_code in ('2','7')`) === "7");
    // fusion 1 -> 7 : ouvrir 1 puis fusionner
    await tuile("1").click(); await p.locator(".mob-couverts button", { hasText: /^2$/ }).click(); await p.waitForTimeout(2000);
    await p.goto(base + "/app/mobilite"); await p.waitForTimeout(1200);
    await p.locator(".mob-bar button:has-text('Transférer')").click(); await tuile("1").click(); await tuile("7").click(); await p.waitForTimeout(1800);
    v("fusion depuis le plan : 1 fusionnée sur 7", sql(`select string_agg(table_code, ',') from table_tickets where tenant_id='${T}' and table_code in ('1','7')`) === "7");
    await p.goto(base + "/app/mobilite"); await p.waitForTimeout(1200);
    await p.setViewportSize({ width: 1366, height: 768 }); await p.waitForTimeout(400); await p.screenshot({ path: CAP + "tablette-plan-1366.png" });
    await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(400); await p.screenshot({ path: CAP + "tablette-plan-1920.png" });
  } finally { await b.close(); clean(); }
  console.log(ko ? "KO: " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
