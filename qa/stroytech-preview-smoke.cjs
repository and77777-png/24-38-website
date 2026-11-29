/* Isolated STROYTECH preview smoke test; no production mutations. */
const {chromium}=require('playwright');
const pages=['index.html','services.html','projects.html','about.html','contacts.html','privacy.html'];
const widths=[375,768,1440];
const root='http://127.0.0.1:8765/stroytech-preview/';
let failures=[],passed=[];
const check=(condition,label)=>{(condition?passed:failures).push(label);console.log(condition?'PASS':'FAIL',label)};
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
for(const width of widths){
 const page=await browser.newPage({viewport:{width,height:900},deviceScaleFactor:1});
 const runtime=[];page.on('pageerror',e=>runtime.push(String(e)));
 for(const name of pages){
  const response=await page.goto(root+name,{waitUntil:'domcontentloaded'});
  check(response.status()===200,width+' '+name+' serves 200');
  check(await page.locator('h1').count()>=1,width+' '+name+' main heading');
  check(await page.locator('link[rel=stylesheet]').count()===1,width+' '+name+' CSS linked');
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3),width+' '+name+' no horizontal overflow');
  check(await page.locator('meta[name=robots][content="noindex,nofollow"]').count()===1,width+' '+name+' demo noindex');
 }
 await page.goto(root+'index.html',{waitUntil:'domcontentloaded'});
 check((await page.locator('#calc-result').innerText()).includes('2,5–6'),width+' initial calculator');
 await page.locator('#calc-type').selectOption('garage');
 await page.locator('#calc-area').fill('40');
 check((await page.locator('#calc-result').innerText()).includes('0,6–1,4'),width+' recalculated estimate');
 if(width<760){await page.locator('.menu').click();check(await page.locator('.nav').isVisible(),width+' mobile navigation toggles');}
 await page.goto(root+'contacts.html',{waitUntil:'domcontentloaded'});
 check(await page.locator('.lead-disabled button[disabled]').count()===1,width+' demo lead form disabled');
 check(runtime.length===0,width+' JavaScript runtime errors: '+runtime.join('; '));
 await page.close();
}
await browser.close();
console.log('STROYTECH_PREVIEW_SUMMARY',JSON.stringify({passed:passed.length,failed:failures}));
if(failures.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});