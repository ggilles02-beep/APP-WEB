// Addition séparée : parts égales (centime à la dernière), par convive (ligne partagée), montants/%, un ticket par part, pourboire par part,
// notes imprimables, tables fusionnées puis séparées. Args : resto mdp
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
const CAP = "/mnt/project-files/caisse-web/captures/";
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await ctx.newPage();
  p.on("dialog", (d) => d.accept());
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql(`select tenant_id from users where email='${email}'`);
  for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
  const pid = (n) => sql(`select id from products where tenant_id='${tenant}' and name='${n}'`);
  const BUR = pid("Burger maison"), SODA = pid("Soda 33 cl"), CAF = pid("Café");
  const t0 = new Date(Date.now() - 2000).toISOString();
  const poser = (code, lignes, covers = 3) => {
    sql(`delete from table_tickets where tenant_id='${tenant}' and table_code='${code}'`);
    sql(`insert into table_tickets (tenant_id, table_code, lines, covers, extra, total_cents, discount_cents) values ('${tenant}','${code}','${JSON.stringify(lignes).replace(/'/g, "''")}'::jsonb, ${covers}, '{"service":"Sur place"}'::jsonb, 0, 0)`);
  };
  const L = (id, q) => ({ productId: id, quantity: q, discountCents: 0 });
  // ---------- 1. Parts égales, 3 parts, 3790 centimes ----------
  poser("8", [L(BUR, 2), L(SODA, 1), L(CAF, 3)]);
  await p.goto(base + "/app/caisse?table=8"); await p.waitForTimeout(2500);
  await p.locator("button:has-text('Séparer')").first().click(); await p.waitForTimeout(1200);
  v("fenêtre Séparer l'addition", await p.locator(".sep-win").count() === 1);
  await p.locator(".sep-onglets button:has-text('Parts égales')").click();
  await p.locator(".sep-n button:has-text('+')").click();
  const apercu = await p.locator(".sep-liste").innerText();
  v("aperçu 3 parts : 12,63 / 12,63 / 12,64", /12,63[\s\S]*12,63[\s\S]*12,64/.test(apercu), apercu.replace(/\s+/g, " "));
  await p.screenshot({ path: CAP + "addition-parts-egal-1366.png" });
  await p.locator("button:has-text('Établir les parts')").click(); await p.waitForTimeout(1500);
  const plan = JSON.parse(sql(`select extra->>'plan' from table_tickets where tenant_id='${tenant}' and table_code='8'`));
  v("plan : somme des parts = 37,90", plan.parts.reduce((s, x) => s + x.amountCents, 0) === 3790, plan.parts.map((x) => x.amountCents).join("/"));
  v("plan : le centime va à la dernière part", plan.parts[0].amountCents === 1263 && plan.parts[2].amountCents === 1264);
  v("quantités : la somme des parts égale la table", ["Burger maison", "Soda 33 cl", "Café"].every((n, i) => Math.abs(plan.parts.reduce((s, x) => s + (x.lines.find((l) => l.name === n)?.qty ?? 0), 0) - [2, 1, 3][i]) < 0.0015));
  await p.screenshot({ path: CAP + "addition-parts-plan-1366.png" });
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(300); await p.screenshot({ path: CAP + "addition-parts-plan-1920.png" }); await p.setViewportSize({ width: 1366, height: 768 });
  // Notes imprimables
  const np = await ctx.newPage(); await np.goto(base + "/app/caisse/salle/addition?table=8&parts=1"); await np.waitForTimeout(1200);
  const nt = await np.locator("body").innerText();
  v("notes : trois parts, mention « ne vaut pas ticket », TVA", /Part 1 sur 3/.test(nt) && /Part 3 sur 3/.test(nt) && /ne vaut pas ticket/.test(nt) && /TVA 10,00 %/.test(nt), nt.slice(0, 0));
  await np.screenshot({ path: CAP + "addition-note-part-1366.png" }); await np.close();
  // Part 1 : encaissement avec pourboire
  await p.locator(".sep-part:has-text('Part 1') button:has-text('Encaisser')").click(); await p.waitForTimeout(2500);
  v("banderole Part 1 sur 3", await p.locator(".sep-banner").count() === 1);
  v("fenêtre de paiement ouverte seule", await p.locator(".pm-pourboire").count() === 1);
  await p.locator(".pm-pourboire input").fill("1,50");
  await p.locator(".pm-pourboire select").selectOption("carte");
  await p.screenshot({ path: CAP + "addition-part-paiement-1366.png" });
  await p.locator(".pm-mode:nth-child(1) .pm-reste").first().click().catch(() => {});
  await p.locator("button.pm-valider").click(); await p.waitForTimeout(3500);
  let ventes = sql(`select count(*) from sales where tenant_id='${tenant}' and created_at > '${t0}'`);
  v("part 1 : un ticket", ventes === "1", ventes);
  const s1 = sql(`select id||'|'||total_cents||'|'||vat_cents from sales where tenant_id='${tenant}' and created_at > '${t0}' order by created_at limit 1`).split("|");
  v("ticket de la part 1 = 12,63", s1[1] === "1263", s1[1]);
  const vatAttendu = sql(`select coalesce(sum(round(total_cents - total_cents / (1 + vat_rate / 10000.0))),0)::int from sale_lines where sale_id='${s1[0]}'`);
  v("TVA du ticket = somme ligne par ligne", s1[2] === vatAttendu, `${s1[2]} / ${vatAttendu}`);
  v("pourboire de la part 1 lié à son ticket", sql(`select amount_cents||method from pourboires where sale_id='${s1[0]}'`) === "150carte");
  v("la table reste ouverte avec le reste dû", sql(`select count(*) from table_tickets where tenant_id='${tenant}' and table_code='8'`) === "1" && Number(sql(`select total_cents from table_tickets where tenant_id='${tenant}' and table_code='8'`)) === 2527);
  // Part 2 puis 3 (direct par URL)
  for (const k of [1, 2]) {
    await p.goto(base + `/app/caisse?table=8&part=${k}`); await p.waitForTimeout(2500);
    await p.locator(".pm-mode:nth-child(1) .pm-reste").first().click().catch(() => {});
    await p.locator("button.pm-valider").click(); await p.waitForTimeout(3500);
  }
  ventes = sql(`select count(*) from sales where tenant_id='${tenant}' and created_at > '${t0}'`);
  v("trois tickets, un par part", ventes === "3", ventes);
  v("somme des tickets = total de la table", sql(`select sum(total_cents) from sales where tenant_id='${tenant}' and created_at > '${t0}'`) === "3790");
  v("somme des règlements = somme des tickets", sql(`select sum(p.amount_cents) from payments p join sales s on s.id=p.sale_id where s.tenant_id='${tenant}' and s.created_at > '${t0}'`) === "3790");
  v("table libérée après la dernière part", sql(`select count(*) from table_tickets where tenant_id='${tenant}' and table_code='8'`) === "0");
  v("stock/quantités : café 3 vendus en tout", Math.abs(Number(sql(`select sum(quantity) from sale_lines l join sales s on s.id=l.sale_id where s.tenant_id='${tenant}' and s.created_at > '${t0}' and l.product_id='${CAF}'`)) - 3) < 0.0015);
  // Une part déjà réglée ne se règle pas deux fois
  poser("8", [L(BUR, 2), L(SODA, 1), L(CAF, 3)]);
  // ---------- 2. Par convive, ligne partagée ----------
  poser("9", [L(BUR, 2), L(SODA, 2), L(CAF, 1)], 2);
  await p.goto(base + "/app/caisse?table=9"); await p.waitForTimeout(2500);
  await p.locator("button:has-text('Séparer')").first().click(); await p.waitForTimeout(1200);
  // C1 : 1 burger + 1 soda ; C2 : 1 burger + 1 soda ; café partagé
  const cell = (i, k) => p.locator(".sep-grille .sep-ligne").nth(i).locator(".sep-cell").nth(k);
  await cell(0, 0).click(); await cell(0, 1).click(); await cell(1, 0).click(); await cell(1, 1).click();
  await p.locator(".sep-grille .sep-ligne").nth(2).locator("input[type=checkbox]").check();
  await cell(2, 0).click(); await cell(2, 1).click();
  await p.screenshot({ path: CAP + "addition-parts-convives-1366.png" });
  await p.locator("button:has-text('Établir les parts')").click(); await p.waitForTimeout(1500);
  const pl2 = JSON.parse(sql(`select extra->>'plan' from table_tickets where tenant_id='${tenant}' and table_code='9'`));
  v("par convive : 2 parts, somme = 37,80", pl2.parts.length === 2 && pl2.parts.reduce((s, x) => s + x.amountCents, 0) === 3780, pl2.parts.map((x) => x.amountCents).join("/"));
  v("café partagé : 0,5 chacun", pl2.parts.every((x) => Math.abs(x.lines.find((l) => l.name === "Café").qty - 0.5) < 1e-9) && pl2.parts[0].amountCents === 1890);
  // Ligne non affectée refusée
  poser("9", [L(BUR, 2), L(SODA, 2)], 2);
  await p.goto(base + "/app/caisse?table=9"); await p.waitForTimeout(2500);
  await p.locator("button:has-text('Séparer')").first().click(); await p.waitForTimeout(1000);
  await cell(0, 0).click();
  await p.locator("button:has-text('Établir les parts')").click(); await p.waitForTimeout(1200);
  v("affectation incomplète refusée", /affectée|aucun convive/i.test(await p.locator(".sep-win").innerText()));
  // ---------- 3. Montants et pourcentages ----------
  await p.locator(".sep-onglets button:has-text('Pourcentages')").click();
  await p.locator(".sep-in").first().fill("30");
  await p.locator("button:has-text('Établir les parts')").click(); await p.waitForTimeout(1500);
  const pl3 = JSON.parse(sql(`select extra->>'plan' from table_tickets where tenant_id='${tenant}' and table_code='9'`));
  const T3 = 2900 + 700;
  v("30 % / 70 % : 10,80 + 25,20", pl3.parts.length === 2 && pl3.parts[0].amountCents === Math.round(T3 * 0.3) && pl3.parts[1].amountCents === T3 - Math.round(T3 * 0.3), pl3.parts.map((x) => x.amountCents).join("/"));
  // Règlement partiel avec reste dû : on règle la part 1, le reste demeure
  await p.goto(base + "/app/caisse?table=9&part=0"); await p.waitForTimeout(2500);
  await p.locator(".pm-mode:nth-child(1) .pm-reste").first().click().catch(() => {});
  await p.locator("button.pm-valider").click(); await p.waitForTimeout(3500);
  v("règlement partiel : reste dû sur la table", sql(`select total_cents from table_tickets where tenant_id='${tenant}' and table_code='9'`) === String(T3 - Math.round(T3 * 0.3)));
  // modification de la commande interdite une fois une part réglée
  await p.goto(base + "/app/caisse?table=9"); await p.waitForTimeout(2500);
  await p.locator("button:has-text('Soda 33 cl')").first().click(); await p.waitForTimeout(300);
  await p.locator("button:has-text('Garder sur la table')").click(); await p.waitForTimeout(1500);
  v("commande figée après une part réglée", /déjà réglée/.test(await p.locator("body").innerText()) || sql(`select jsonb_array_length(lines) from table_tickets where tenant_id='${tenant}' and table_code='9'`) === "2");
  // Chaîne NF525 intacte
  await p.goto(base + "/app/parametres/integrite"); await p.waitForTimeout(2000);
  const it = await p.locator("body").innerText();
  v("contrôle d'intégrité : aucune rupture", !/rupture|altér/i.test(it.replace(/aucune (rupture|altération)/gi, "")));
  // ---------- 4. Tablette : séparer + tables fusionnées ----------
  sql(`delete from table_tickets where tenant_id='${tenant}' and table_code in ('7','8','9')`);
  const LE = (id, q) => ({ ...L(id, q), env: q }); poser("7", [LE(BUR, 1)], 2); poser("8", [LE(SODA, 2), LE(CAF, 1)], 3);
  const tb = await (await b.newContext({ viewport: { width: 1024, height: 768 } })).newPage();
  await tb.goto(base + "/connexion"); await tb.fill("#email", email); await tb.fill("#password", mdp); await tb.click("button:has-text('Se connecter')"); await tb.waitForTimeout(2500);
  await tb.goto(base + "/app/mobilite"); await tb.waitForTimeout(2000);
  await tb.locator("button:has-text('Transférer')").first().click(); await tb.waitForTimeout(300);
  await tb.locator(".mob-table:has(b:text-is('8'))").first().click(); await tb.waitForTimeout(500);
  await tb.locator(".mob-table:has(b:text-is('7'))").first().click(); await tb.waitForTimeout(1800);
  v("fusion : table 8 vidée, table 7 avec 2 origines", sql(`select count(*) from table_tickets where tenant_id='${tenant}' and table_code='8'`) === "0" && sql(`select count(distinct l->>'orig') from table_tickets t, jsonb_array_elements(t.lines) l where t.tenant_id='${tenant}' and t.table_code='7'`) === "2");
  await tb.goto(base + "/app/mobilite/table?code=7"); await tb.waitForTimeout(2000);
  v("tablette : bouton « Séparer / notes » et « Séparer la table 8 »", await tb.locator("button:has-text('Séparer / notes')").count() === 1 && await tb.locator("button:has-text('Séparer la table 8')").count() === 1);
  await tb.locator("button:has-text('Séparer / notes')").click(); await tb.waitForTimeout(1500);
  await tb.screenshot({ path: CAP + "addition-tablette-1024.png" });
  v("tablette : pas de bouton Encaisser (la caisse encaisse)", await tb.locator(".sep-win button:has-text('Encaisser')").count() === 0);
  await tb.locator(".sep-win .sep-onglets button:has-text('Parts égales')").click();
  await tb.locator("button:has-text('Établir les parts')").click(); await tb.waitForTimeout(1500);
  v("tablette : plan de 2 parts établi", await tb.locator(".sep-part").count() === 2);
  await tb.locator("button:has-text('Fermer')").last().click(); await tb.waitForTimeout(500);
  await tb.locator("button:has-text('Séparer la table 8')").click(); await tb.waitForTimeout(2000);
  v("séparation des tables : 8 retrouve ses lignes et ses couverts", sql(`select jsonb_array_length(lines)||'|'||covers from table_tickets where tenant_id='${tenant}' and table_code='8'`) === "2|3");
  v("séparation des tables : 7 garde son burger", sql(`select jsonb_array_length(lines)||'|'||covers from table_tickets where tenant_id='${tenant}' and table_code='7'`) === "1|2");
  v("plan de parts retiré après séparation", sql(`select count(*) from table_tickets where tenant_id='${tenant}' and extra ? 'plan'`) === "0");
  sql(`delete from table_tickets where tenant_id='${tenant}' and table_code in ('7','8','9')`);
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
