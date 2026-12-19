// Vérifie que des réglages des onglets de la fiche caisse AGISSENT réellement à la caisse (compte de TEST ; valeurs rétablies).
// Usage : NODE_PATH="$(npm root -g):$PWD/node_modules" node scripts/e2e-effets-caisse.js <email gérant> <mot de passe> [url]
const { chromium } = require("playwright");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
let ko = 0;
const verdict = (nom, ok, detail = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", nom, detail); };
(async () => {
  // Remise à zéro des tickets en attente du compte de test (une exécution interrompue en laisse, et leur fenêtre masque la caisse).
  require("child_process").execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-c", `delete from preferences where cle='caisse_attente' and tenant_id=(select tenant_id from users where email='${email}')`], { env: { ...process.env, PGPASSWORD: "caisse" } });
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  let reponse = ""; p.on("dialog", (d) => d.accept(reponse));
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
  await p.goto(base + "/app/parametres/caisses"); await p.waitForTimeout(600);
  const code = new URL(await p.locator('a[href*="caisses/fiche?code="]').first().getAttribute("href"), base).searchParams.get("code");
  const fiche = (o) => `${base}/app/parametres/caisses/fiche?code=${code}&onglet=${o}`;
  const regler = async (onglet, faire) => { await p.goto(fiche(onglet)); await p.waitForTimeout(500); await faire(); await p.click('form button:has-text("Enregistrer")'); await p.waitForTimeout(1500); };
  const caisse = async () => { await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000); };
  const ajouter = async () => { await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(700); };

  // 1. Ticket en attente (Préférences)
  await regler("preferences", () => p.locator('input[name=rg_attenteActive]').uncheck());
  await caisse(); verdict("Ticket en attente décoché : boutons Attente/Reprise retirés", (await p.locator('button:has-text("Attente"), button:has-text("Reprise")').count()) === 0);
  await regler("preferences", () => p.locator('input[name=rg_attenteActive]').check());
  await caisse(); verdict("Ticket en attente coché : bouton Attente présent", (await p.locator('button:has-text("Attente")').count()) > 0);

  // 2. Remises (Remise)
  await regler("gestion", () => p.locator('input[name=rg_saisieRemises]').uncheck());
  await caisse(); await ajouter();
  verdict("Saisie des remises décochée : plus de bouton Remise", (await p.locator('button:has-text("Remise ligne"), button:has-text("Remise ticket")').count()) === 0);
  await regler("gestion", async () => { await p.locator('input[name=rg_saisieRemises]').check(); await p.locator('input[name=rg_remisePied]').uncheck(); });
  await caisse(); await ajouter();
  const g = p.locator('button:has-text("Remise ticket")');
  reponse = "10%";
  await g.click().catch(() => {}); await p.waitForTimeout(800); const t = await p.locator("body").innerText(); reponse = "";
  verdict("Remise pied décochée : remise sur le ticket refusée", /pas le droit|limitée à 0/.test(t));
  await regler("gestion", () => p.locator('input[name=rg_remisePied]').check());

  // 3. Afficher le stock (Gestion)
  await regler("gestion", () => p.locator('input[name=afficherStock]').uncheck());
  await caisse(); verdict("Stock masqué sur les touches", (await p.locator('button:has-text("Stock")').count()) === 0 || !(await p.locator('button:has-text("Article auto")').first().innerText()).includes("Stock"));
  await regler("gestion", () => p.locator('input[name=afficherStock]').check());
  await caisse(); verdict("Stock affiché sur les touches", (await p.locator('button:has-text("Article auto")').first().innerText()).includes("Stock"));

  // 4. Ticket de caisse : en-tête propre et exemplaires, vus sur un vrai ticket
  await regler("ticket", async () => { await p.locator('input[name=ownTicket]').check(); await p.fill("#t_header", "ENTETE TEST CAISSE"); await p.fill("#copies", "2"); });
  await caisse(); await ajouter(); await p.locator('button:has-text("Espèces")').first().click(); await p.waitForTimeout(2500);
  const ap = await p.locator("body").innerText();
  // Le libellé « (2 ex.) » n'existe que si une imprimante est configurée sur la caisse (TicketPreview : imp défini) ; sans imprimante, on contrôle que le réglage est enregistré et que le bouton Imprimer est là.
  const avecImprimante = /Imprimer \(2 ex\.\)/.test(ap);
  await p.goto(fiche("ticket")); await p.waitForTimeout(500);
  verdict("Exemplaires du ticket (2) : réglage conservé et bouton Imprimer présent", (await p.inputValue("#copies")) === "2" && (avecImprimante || /Imprimer/.test(ap)), avecImprimante ? "libellé (2 ex.) affiché" : "sans imprimante configurée");
  const id = require("child_process").execSync(`PGPASSWORD=caisse psql -h localhost -U caisse caisse -At -c "select id from sales order by created_at desc limit 1"`).toString().trim();
  await p.goto(base + "/app/ticket/" + id); await p.waitForTimeout(1200);
  verdict("En-tête propre à la caisse sur le ticket", (await p.locator("body").innerText()).includes("ENTETE TEST CAISSE"));
  await regler("ticket", () => p.fill("#copies", "1"));

  // 5. Mise en forme : article affiché par sa référence
  await regler("miseenforme", () => p.selectOption('select[name=rg_ligneArticle]', "reference"));
  await caisse(); await ajouter();
  const n = await p.locator("b", { hasText: /^Article auto$/ }).count();
  verdict("Ligne d'article affichée par la référence (plus le libellé seul)", n === 0, `(${n} ligne(s) avec le libellé seul)`);
  await regler("miseenforme", () => p.selectOption('select[name=rg_ligneArticle]', "libelle"));

  console.log(ko ? `${ko} effet(s) non constaté(s)` : "tous les effets constatés");
  await b.close(); process.exit(ko ? 1 : 0);
})();
