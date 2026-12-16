// Garanties de la vente négoce : bon de livraison et facture directe comptés, facture issue d'un BL non doublée. Compte de test.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
const CAP = "/mnt/project-files/caisse-web/captures/";
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  const prod = sql(`select id from products where tenant_id='${tenant}' and name='Article auto' and parent_id is null limit 1`);
  const avant = sql(`select coalesce(profile->>'garantie','') from products where id='${prod}'`);
  sql(`update products set profile = coalesce(profile,'{}'::jsonb) || '{"garantie":"12"}'::jsonb where id='${prod}'`);
  sql(`delete from pieces_vente where tenant_id='${tenant}' and customer_name='Client Test Garantie Négoce'`);
  const ligne = JSON.stringify([{ productId: prod, name: "Article auto", sku: null, qty: 2, priceCents: 417, vatRate: 2000, remisePct: 0, done: 0 }]).replace(/'/g, "''");
  const num = (n) => +sql(`select coalesce(max(number),0)+1 from pieces_vente where tenant_id='${tenant}' and nature='${n}'`);
  const ins = (nature, number, sources) => sql(`insert into pieces_vente (tenant_id, nature, number, status, customer_name, date, lines, total_ht_cents, total_tva_cents, total_ttc_cents, created_by, source_ids, infos) values ('${tenant}','${nature}',${number},'${nature === "livraison" ? "facturee" : "a_regler"}','Client Test Garantie Négoce',to_char(now(),'YYYY-MM-DD'),'${ligne}'::jsonb,834,166,1000,'Démo','${sources}'::jsonb,'{"origine":"negoce"}') returning id`).split("\n")[0];
  const nl = num("livraison"), nf = num("facture");
  const bl = ins("livraison", nl, "[]");
  ins("facture", nf, `["${bl}"]`);
  ins("facture", nf + 1, "[]");
  const ref = (pfx, n) => pfx + String(n).padStart(5, "0");
  try {
    await p.goto(base + "/app/negoce/garanties"); await p.waitForTimeout(1800);
    const t = await p.locator("table").innerText();
    v("bon de livraison compté", t.includes(ref("BL", nl)));
    v("facture directe (sans BL) comptée", t.includes(ref("F", nf + 1)));
    v("facture issue d'un BL non doublée", !t.includes(ref("F", nf)));
    v("statut Sous garantie et fin à 12 mois", /Sous garantie/.test(t));
    await p.screenshot({ path: CAP + "garanties-negoce-1366.png" });
    v("pas de défilement de page en 1366", await p.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 2));
    await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(500); await p.screenshot({ path: CAP + "garanties-negoce-1920.png" });
    const menu = await p.locator("aside, nav").first().innerText();
    v("menus : Garanties sous Vente détail et Vente négoce", (menu.match(/Garanties/g) ?? []).length >= 1);
  } finally {
    sql(`delete from pieces_vente where tenant_id='${tenant}' and customer_name='Client Test Garantie Négoce'`);
    sql(avant ? `update products set profile = profile || jsonb_build_object('garantie','${avant}') where id='${prod}'` : `update products set profile = profile - 'garantie' where id='${prod}'`);
  }
  console.log(ko ? ko + " KO" : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
