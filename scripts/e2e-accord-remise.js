const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1366,height:768}});
let prompts=[];p.on('dialog',async d=>{const v=prompts.shift()??'';await d.accept(v)});
const login=async(e,pw)=>{await p.goto('http://localhost:3000/connexion');await p.fill('#email',e);await p.fill('#password',pw);await p.click("button:has-text('Se connecter')");await p.waitForTimeout(2500)};
await login('demo-detail@caisse.test','demo1234');
for(let i=0;i<3;i++){await p.goto('http://localhost:3000/app/journee/ouverture');const bt=await p.$("button:has-text('Ouvrir la journée')");if(!bt)break;await bt.click();await p.waitForTimeout(1500)}
await p.context().clearCookies();
await login('vend1796677750583@caisse.test','test1234');
await p.goto('http://localhost:3000/app/caisse');await p.waitForTimeout(2500);
console.log('url',p.url());
const tile=p.locator('.pos-grid button, .tiles button, .products button').first();
console.log('tiles',await p.locator('button:has-text("€")').count());
await p.screenshot({path:'/tmp/e2e/acc-0.png'});await p.locator('button:has-text("Article auto")').first().click();await p.waitForTimeout(800);await p.screenshot({path:'/tmp/e2e/acc-1.png'});
const rl=p.locator('button[title="Remise sur la ligne"]').first();console.log('remise ligne',await rl.count());
// sélectionner la ligne puis remise 20 %
prompts=['20%'];await rl.click();await p.waitForTimeout(800);
console.log('modal',await p.locator('text=Accord de remise').count());
await p.screenshot({path:'/mnt/project-files/caisse-web/captures/accord-remise-1366.png'});
await p.fill('#acc-email','demo-detail@caisse.test');await p.fill('#acc-pw','mauvais');await p.click('button:has-text("Valider")');await p.waitForTimeout(1200);
console.log('err',await p.locator('.modal .error').allTextContents());
await p.fill('#acc-pw','demo1234');await p.click('button:has-text("Valider")');await p.waitForTimeout(1500);
console.log('modal apres',await p.locator('text=Accord de remise').count(),(await p.locator('.flash, .toast').allTextContents()).join('|'));
await p.click('button:has-text("Espèces")');await p.waitForTimeout(2500);
console.log('vente',(await p.locator('.modal').allTextContents()).join('|').slice(0,200));
process.exit(0)})();
