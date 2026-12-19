// Clôtures mensuelles : espace jetable (copie du compte démo) avec des tickets de septembre et d'octobre ; supprimé en fin de test.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const src = sql("select tenant_id from users where email='" + email + "'");
  const T = sql("select gen_random_uuid()"), U = sql("select gen_random_uuid()"), mail = `clot-${Date.now()}@caisse.test`;
  sql(`create temp table t as select * from tenants where id='${src}'; update t set id='${T}', name='Test clôtures'; insert into tenants select * from t; create temp table u as select * from users where email='${email}'; update u set id='${U}', tenant_id='${T}', email='${mail}'; insert into users select * from u;`);
  const vente = (n, date, total, vat) => { const id = sql("select gen_random_uuid()"); sql(`insert into sales (id, tenant_id, number, total_cents, vat_cents, hash, created_at) values ('${id}','${T}',${n},${total},${vat},'h${n}','${date}'); insert into sale_lines (sale_id,label,quantity,unit_price_cents,vat_rate,total_cents) values ('${id}','Article',1,${total},2000,${total}); insert into payments (sale_id,method,amount_cents) values ('${id}','especes',${total})`); };
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  try {
    vente(1, "2026-09-15T10:00:00Z", 10000, 1667); vente(2, "2026-09-20T10:00:00Z", -2000, -333); vente(3, "2026-10-10T10:00:00Z", 5000, 833);
    await p.goto(base + "/connexion"); await p.fill("#email", mail); await p.fill("#password", mdp);
    await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
    await p.goto(base + "/app/parametres/clotures-periodiques"); await p.waitForTimeout(1500);
    let t = await p.locator("body").innerText();
    v("septembre à clôturer, octobre bloqué", /septembre 2026[\s\S]*À clôturer/.test(t) && /Clôturer d'abord 2026-09/.test(t));
    await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/clotures-periodiques-1366.png" });
    await p.locator("tr:has-text('septembre 2026') button:has-text('Clôturer')").click(); await p.waitForTimeout(2000);
    t = await p.locator("body").innerText();
    v("septembre clôturé : total net 80,00 €, grand total 80,00 €", /septembre 2026\s+2\s+80,00[^\n]*80,00/.test(t), t.match(/septembre 2026[^\n]*/)?.[0]);
    const rep = await p.request.get(base + "/app/archive-fiscale?type=mois&periode=2026-09");
    const j = await rep.json(); const { manifeste, ...corps } = j;
    const sha = require("crypto").createHash("sha256").update(JSON.stringify(corps)).digest("hex");
    v("archive septembre : 2 tickets, 2 règlements, empreinte SHA-256 du manifeste exacte", rep.status() === 200 && corps.tickets.length === 2 && corps.reglements.length === 2 && manifeste.sha256 === sha, `${rep.status()} ${corps.tickets.length} ${manifeste.statut}`);
    v("archive : grand total 80,00 € repris de la clôture", corps.cloture.grandTotalCents === 8000);
    const refus = await p.request.get(base + "/app/archive-fiscale?type=mois&periode=2026-10");
    v("archive d'une période non clôturée refusée (409)", refus.status() === 409);
    await p.locator("tr:has-text('octobre 2026') button:has-text('Clôturer')").click(); await p.waitForTimeout(2000);
    t = await p.locator("body").innerText();
    v("octobre : grand total perpétuel 130,00 €", /octobre 2026\s+1\s+50,00[^\n]*130,00/.test(t), t.match(/octobre 2026[^\n]*/)?.[0]);
    const h = sql(`select string_agg(periode||':'||prev_hash||':'||hash, ' ' order by periode) from clotures_periodiques where tenant_id='${T}' and type='mois'`).split(" ").map((x) => x.split(":"));
    v("chaînage : octobre.prev = septembre.hash, septembre.prev vide", h.length === 2 && h[0][1] === "" && h[1][1] === h[0][2], JSON.stringify(h.map((x) => x[0])));
    v("TVA septembre : TTC 80,00 dont TVA 13,34", sql(`select totals->'byVat'->'2000'->>'ttc' || ':' || (totals->'byVat'->'2000'->>'tva') from clotures_periodiques where tenant_id='${T}' and periode='2026-09'`) === "8000:1334");
    v("une période clôturée n'a plus de bouton", (await p.locator("tr:has-text('septembre 2026') button").count()) === 0);
  } finally {
    sql(`delete from tenants where id='${T}'`);
  }
  console.log(ko ? ko + " KO" : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
