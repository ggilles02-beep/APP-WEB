// « Modifier une vente » = annulation puis nouveau ticket : règlement et client corrigés, ticket d'origine intact, chaîne intacte, tiroir juste.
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
  const pid = sql(`select id from products where tenant_id='${tenant}' and name like 'Article auto%' order by name limit 1`);
  const nom = sql(`select name from products where id='${pid}'`);
  const t0 = new Date(Date.now() - 2000).toISOString();
  for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
  await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
  await p.locator(`button:has-text("${nom}")`).first().click(); await p.waitForTimeout(500);
  await p.locator("button:has-text('Espèces')").first().click(); await p.waitForTimeout(2500);
  const o = sql(`select id||'|'||number||'|'||hash||'|'||total_cents||'|'||coalesce(customer_id::text,'') from sales where tenant_id='${tenant}' and created_at > '${t0}' order by created_at desc limit 1`).split("|");
  const [id, num, hash, total] = o;
  v("vente de départ enregistrée", !!id, `ticket ${num}`);
  const stock0 = sql(`select coalesce(stock,0) from products where id='${pid}'`);
  const ops = () => sql(`select coalesce(sum(case when pm.method='especes' then pm.amount_cents else 0 end),0) from payments pm join sales s on s.id=pm.sale_id where s.tenant_id='${tenant}' and s.day_id=(select day_id from sales where id='${id}')`);
  const esp0 = ops();
  // 1) Règlement : espèces -> carte
  const mode = sql(`select settings->'paymentMethods'->>1 from tenants where id='${tenant}'`);
  await p.goto(base + `/app/ventes/modifier?action=reglement&ticket=${num}`); await p.waitForTimeout(1500);
  await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/remplacement-ticket-1366.png" });
  await p.selectOption("select[name^=m_]", mode); await p.click("button:has-text('Annuler et refaire le ticket')"); await p.waitForTimeout(2500);
  const rep = await p.locator("body").innerText();
  v("message : annulé et remplacé", /annulé par le ticket N° \d+, remplacé par le ticket N° \d+/.test(rep), rep.match(/Ticket N° [^\n]*remplacé[^\n]*/)?.[0]);
  const orig = sql(`select hash||'|'||total_cents from sales where id='${id}'`);
  v("ticket d'origine intact (empreinte et total)", orig === `${hash}|${total}`);
  const ann = sql(`select number||'|'||total_cents from sales where cancels_sale_id='${id}'`).split("|");
  v("ticket d'annulation créé (total négatif)", Number(ann[1]) === -Number(total), ann.join(" "));
  const nouv = sql(`select s.id||'|'||s.number||'|'||s.total_cents||'|'||(s.extra->>'remplace') from sales s where s.tenant_id='${tenant}' and s.extra->>'remplace' = 'Ticket N° ${num}'`).split("|");
  v("nouveau ticket : même total, renvoie au ticket remplacé", Number(nouv[2]) === Number(total) && nouv[3] === `Ticket N° ${num}`, nouv.join(" "));
  v("nouveau ticket réglé en " + mode, sql(`select string_agg(method,',') from payments where sale_id='${nouv[0]}'`) === mode);
  v("stock inchangé (remis puis ressorti)", sql(`select coalesce(stock,0) from products where id='${pid}'`) === stock0);
  v("espèces de la journée : le ticket d'origine n'y compte plus", Number(ops()) === Number(esp0) - Number(total), `${esp0} -> ${ops()}`);
  // 2) Client : rattacher un client au nouveau ticket
  const cli = sql(`select id from tiers where tenant_id='${tenant}' and type='client' order by name limit 1`);
  if (cli) {
    await p.goto(base + `/app/ventes/modifier?action=client&ticket=${nouv[1]}`); await p.waitForTimeout(1500);
    await p.selectOption("select[name=customerId]", cli); await p.click("button:has-text('Annuler et refaire le ticket')"); await p.waitForTimeout(2500);
    const n2 = sql(`select s.customer_id::text from sales s where s.tenant_id='${tenant}' and s.extra->>'remplace' = 'Ticket N° ${nouv[1]}'`);
    v("client rattaché par un nouveau ticket", n2 === cli);
  }
  // 3) Un ticket déjà annulé ne peut pas être remplacé de nouveau
  await p.goto(base + `/app/ventes/modifier?action=reglement&ticket=${num}`); await p.waitForTimeout(1500);
  v("ticket annulé : plus de correction", /ne peut pas être corrigé/.test(await p.locator("body").innerText()));
  // 4) Chaîne intacte, journal
  await p.goto(base + "/app/parametres/integrite"); await p.waitForTimeout(2500);
  const integ = await p.locator("body").innerText();
  v("contrôle d'intégrité : chaîne des tickets de la caisse intacte", /\n001\t\d+\t1\t\d+\tIntacte/.test(integ), integ.match(/\n001\t[^\n]*/)?.[0]);
  v("événement journalisé", Number(sql(`select count(*) from events where tenant_id='${tenant}' and message like 'Ticket N° ${num} remplacé%'`)) >= 1);
  console.log(ko ? ko + " KO" : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
