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
    sql(`update sales set total_cents=total_cents+1 where id='${s}'`);
    await p.goto(base + "/app/parametres/integrite"); await p.waitForTimeout(1500);
    t = await p.locator("body").innerText();
    v("altération détectée", /anomalie/.test(t) && /ne correspond pas/.test(t));
  } finally { sql(`update sales set total_cents=${tot} where id='${s}'`); }
  await p.goto(base + "/app/parametres/integrite"); await p.waitForTimeout(1500);
  v("remise en état : chaîne intacte", /Chaîne intacte/.test(await p.locator("body").innerText()));
  console.log(ko ? ko + " KO" : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
