const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();
for (const [w,h] of [[1366,768],[1920,1080]]) {
 const p=await b.newPage({viewport:{width:w,height:h}});
 await p.goto('http://localhost:3000/connexion');await p.fill('#email','demo-detail@caisse.test');await p.fill('#password','demo1234');await p.click("button:has-text('Se connecter')");await p.waitForTimeout(2500);
 await p.goto('http://localhost:3000/app/stock/inventaires/nouveau');await p.waitForTimeout(2000);
 const op=()=>p.locator('details.choix-etab[open]').count();
 const S=p.locator('details.choix-etab > summary');
 await S.nth(0).click();await p.waitForTimeout(200);
 await p.locator('details.choix-etab[open] input[type=checkbox]').nth(1).check();
 console.log(w,'ouvertes',await op());
 await p.screenshot({path:`/mnt/project-files/caisse-web/captures/liste-ouverte-${w}.png`});
 await S.nth(1).click();await p.waitForTimeout(200);console.log('apres 2e',await op());
 await p.mouse.click(w-60,h-30);await p.waitForTimeout(200);console.log('clic dehors',await op());
 console.log('selection', await S.nth(0).innerText());
 await S.nth(2).click();await p.keyboard.press('Escape');console.log('echap',await op());
 await p.screenshot({path:`/mnt/project-files/caisse-web/captures/liste-fermee-${w}.png`});
}
process.exit(0)})();
