// Journal chaîné : 8 connexions simultanées ne doivent ni casser la chaîne ni perdre d'évènement.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
(async () => {
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  const avant = Number(sql(`select count(*) from events where tenant_id='${tenant}' and type='connexion' and seq is not null`));
  const b = await chromium.launch();
  await Promise.all(Array.from({ length: 8 }, async () => { const p = await (await b.newContext()).newPage(); await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(3500); }));
  const apres = Number(sql(`select count(*) from events where tenant_id='${tenant}' and type='connexion' and seq is not null`));
  const doublons = sql(`select count(*) from (select seq from events where tenant_id='${tenant}' and seq is not null group by seq having count(*)>1) x`);
  const p = await (await b.newContext()).newPage(); await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  await p.goto(base + "/app/parametres/integrite"); await p.waitForTimeout(1500);
  const t = await p.locator("body").innerText();
  const ok = apres - avant >= 8 && doublons === "0" && /Journal intact/.test(t);
  console.log(ok ? "ok" : "KO", `+${apres - avant} connexions chaînées, doublons de séquence ${doublons}`, t.match(/Journal[^\n]*/g)?.[1]);
  await b.close(); process.exit(ok ? 0 : 1);
})();
