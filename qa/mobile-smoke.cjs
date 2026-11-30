/* Automated browser smoke test for the 24/38 GitHub Pages source.
   Uses Chromium with touch and iPhone-like viewports. No production mutations. */
const {chromium}=require('playwright');
const fs=require('node:fs');
const pages=['index.html','services.html','shop.html','projects.html','video.html','contacts.html','privacy.html','admin/index.html'];
const viewports=[320,375,390,430,768,1024,1440];
const base='http://127.0.0.1:8765/';
const errors=[];
const ok=[];
function assert(condition,label){if(!condition){errors.push(label);console.log('FAIL',label)}else{ok.push(label);console.log('PASS',label)}}
(async()=>{
const browser=await chromium.launch({headless:true,channel:'chrome',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
fs.mkdirSync('qa-results',{recursive:true});
for(const width of viewports){
  const height=width<=430?844:(width<=768?1024:900);
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:width<=430?2:1,isMobile:width<=430,hasTouch:width<=430,ignoreHTTPSErrors:true});
  const p=await context.newPage();
  const jsErrors=[];
  p.on('pageerror',e=>jsErrors.push(e.message));
  for(const path of pages){
    let response;
    try {response=await p.goto(base+path,{waitUntil:'domcontentloaded',timeout:20000})}
    catch(e){errors.push(width+' '+path+' navigation '+e.message);continue}
    assert(response?.status()===200,width+' '+path+' HTTP 200');
    const metrics=await p.evaluate(()=>{
      const d=document.documentElement;
      const seen=document.querySelector('main')?.getBoundingClientRect();
      return {viewport:innerWidth,scroll:d.scrollWidth,mainVisible:!!seen&&seen.width>0,
       btns:[...document.querySelectorAll('main .btn')].filter(x=>x.getBoundingClientRect().width>0).length}
    });
    assert(metrics.scroll<=width+2,width+' '+path+' no horizontal overflow '+metrics.scroll+'/'+width);
    assert(metrics.mainVisible,width+' '+path+' main visible');
    if(path==='index.html'){
      await p.locator('.hero-photo-layer img').evaluate(img=>img.decode()).catch(()=>{});
      const heroPhoto=await p.evaluate(()=>{
        const hero=document.querySelector('.hero'),picture=document.querySelector('.hero-photo-layer img');
        const frame=picture?.getBoundingClientRect(),container=hero?.getBoundingClientRect();
        return {fit:picture?getComputedStyle(picture).objectFit:null,photoWidth:Math.round(frame?.width||0),heroWidth:Math.round(container?.width||0),loaded:!!picture?.naturalWidth,videoCount:document.querySelectorAll('video').length};
      });
      assert(heroPhoto.fit==='cover',width+' photo hero object-fit cover '+heroPhoto.fit);
      assert(Math.abs(heroPhoto.photoWidth-heroPhoto.heroWidth)<=2,width+' photo spans whole frame '+heroPhoto.photoWidth+'/'+heroPhoto.heroWidth);
      assert(heroPhoto.loaded,width+' hero photograph loads');
      assert(heroPhoto.videoCount===0,width+' no video element loads');
      if(width===390||width===1440){
        await p.locator('[data-contact]').first().click();
        assert(await p.locator('#contact-modal').isVisible(),width+' contact modal opens');
        await p.keyboard.press('Escape');
        assert(await p.locator('#contact-modal').isHidden(),width+' contact modal Escape close');
      }
      if(width===390||width===1440)await p.screenshot({path:'qa-results/home-'+width+'.png',fullPage:false});
      if(width<=430){
       await p.locator('.menu-toggle').click();
       assert(await p.locator('#primary-nav').evaluate(n=>getComputedStyle(n).display!=='none'),width+' mobile menu opens');
       await p.locator('.menu-toggle').click();
      }
    }
    if(path==='admin/index.html'){
      assert(await p.locator('#login').count()===1,width+' admin login present');
      assert(await p.locator('#editor').isHidden(),width+' admin editor hidden without Github auth');
      assert(await p.locator('input#token[type="password"]').count()===1,width+' admin credential field masked');
    }
    if(path==='services.html')assert(await p.locator('.service-item').count()===14,width+' services 14 items');
    if(path==='projects.html'){
      await p.locator('.works-album').first().waitFor({timeout:12000});
      const manifest=JSON.parse(fs.readFileSync('assets/works/manifest.json','utf8'));
      const categories=new Set(manifest.items.map(item=>item.category));
      const albumCount=await p.locator('.works-album').count();
      assert(albumCount===categories.size,width+' albums match populated categories '+albumCount+'/'+categories.size);
      assert(await p.locator('.works-card-info h3').count()===categories.size,width+' one title per category');
      await p.evaluate(()=>document.querySelectorAll('.works-album img').forEach(i=>i.loading='eager'));
      const images=await p.locator('.works-album img').evaluateAll(async list=>{
        await Promise.all(list.map(i=>i.decode().catch(()=>{})));
        return list.map(i=>({src:i.getAttribute('src'),ok:i.naturalWidth>0}));
      });
      assert(images.every(i=>i.ok),width+' album cover images load '+images.filter(i=>!i.ok).length+' missing');
      assert(await p.locator('#album-wheels h3').textContent()==='Окраска колёсных дисков',width+' wheel painting album exists');
      assert(await p.locator('#album-restoration').count()===1,width+' undecided LKP category retained');
      assert(await p.locator('#album-soundproof').count()===0,width+' removed soundproof album hidden');
      assert(await p.locator('[data-work-filter="studio"]').count()===0,width+' studio filter removed');
      await p.locator('.works-album-open').first().click();
      assert(await p.locator('.works-collection').isVisible(),width+' category gallery opens');
      assert(await p.locator('.works-collection-photo').count()>=1,width+' gallery contains photographs');
      await p.locator('.works-collection-photo').first().click();
      assert(await p.locator('.works-lightbox').isVisible(),width+' full photo opens');
      await p.keyboard.press('Escape');
      assert(await p.locator('.works-lightbox').isHidden(),width+' full photo closes');
      await p.keyboard.press('Escape');
      assert(await p.locator('.works-collection').isHidden(),width+' category gallery closes');
      if(width===390||width===1440)await p.screenshot({path:'qa-results/portfolio-'+width+'.png',fullPage:false});
    }
    if(path==='shop.html'){
      assert(await p.locator('#shop-grid .film').count()===12,width+' shop 12 cards');
      const search=p.locator('#shop-search');
      await search.fill('НЕСУЩЕСТВУЮЩИЙ');
      assert(await p.locator('#shop-grid .film:visible').count()===0,width+' search empty state');
      await search.fill('');
      assert(await p.locator('#shop-grid .film:visible').count()===12,width+' search restore 12');
    }
    if(path==='contacts.html'){
      const tabs=p.locator('[data-map-location]');
      assert(await tabs.count()===2,width+' map 2 branches');
      const firstPhone=await p.locator('[data-map-phone]').getAttribute('href');
      assert(firstPhone==='tel:+79130302224',width+' default branch 1 is Alexeeva');
      await tabs.nth(1).click();
      const phone=await p.locator('[data-map-phone]').getAttribute('href');
      assert(phone==='tel:+79135597770',width+' map switches phone to branch 2');
    }
    assert(jsErrors.length===0,width+' '+path+' no JS errors '+jsErrors.join(' | '));
    jsErrors.length=0;
  }
  await context.close();
}
await browser.close();
const report={ok:ok.length,failed:errors.length,errors,generatedAt:new Date().toISOString()};
fs.writeFileSync('qa-results/report.json',JSON.stringify(report,null,2));
console.log('QA_SUMMARY '+JSON.stringify(report));
if(errors.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
