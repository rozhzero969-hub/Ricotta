// Exercise each localized lesson and practice path without real account data.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
(async()=>{
  const browser = await chromium.launch();
  try{
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e=>errors.push(e.message));
    await page.route('**/*',route=>{
      const file = new URL(route.request().url()).pathname.slice(1);
      if(file) return ['style.css','i18n.js','films.js','learn-foley.wav'].includes(file)
        ? route.fulfill({path:path.join(root,file)}) : route.abort();
      return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8">
        <link rel="stylesheet" href="style.css"><script src="i18n.js"></script>
        <script>let lang;const esc=String,t=k=>T[lang][k]??T.en[k]</script>
        <script src="films.js"></script><body></body>`});
    });
    await page.goto('http://localhost:9999/');
    for(const [locale,width,height] of [['en',1280,800],['ku',375,667],['ar',390,844]]){
      await page.setViewportSize({width,height});
      await page.evaluate(l=>{
        lang=l;
        document.documentElement.dir=l==='en'?'ltr':'rtl';
        document.documentElement.classList.toggle('dark',l==='ku');
        document.body.innerHTML=filmLibrary(l);
      },locale);
      assert.equal(await page.locator('[data-film]').count(),5);
      for(const id of ['order','receipt','move','rico','recipe']){
        await page.evaluate(id=>{ window.m=filmOpen(id,{lang}); },id);
        await page.waitForFunction(()=>filmSamples?.duration>2);
        const result=await page.evaluate(async()=>{
          const issues=[];
          const film=FILMS.find(f=>f.id===m.el.dataset.lesson);
          for(let i=0;i<film.steps.length;i++){
            m.go(i);
            const s={...film.steps[i][2]};
            const check=t=>{
              const x=m.el.querySelector('.fp [data-t="'+t+'"]');
              if(!x) issues.push([film.id,i,t,'missing']);
              else if(x.getBoundingClientRect().bottom>m.el.querySelector('.fp').getBoundingClientRect().bottom+1) issues.push([film.id,i,t,'clipped']);
            };
            const set=p=>{Object.assign(s,p);m.el.querySelector('.fp').innerHTML=filmScreens(FILM_TEXT[lang])[s.v](s)};
            await film.steps[i][3]({L:FILM_TEXT[lang],cam:t=>t&&check(t),tap:(t,p)=>{check(t);set(p)},swipe:(t,p)=>{check(t);set(p)},keys:v=>{for(const k of v)check('key-'+k)},look:check,set,sleep(){},type(){},sound(){},away(){}});
          }
          m.turn();
          return issues;
        });
        assert.deepEqual(result,[]);
        const attempts=await page.evaluate(()=>FILMS.find(f=>f.id===m.el.dataset.lesson)?.turn.go.length);
        for(let i=0;i<(attempts||8);i++){
          await page.evaluate(()=>new Promise(requestAnimationFrame));
          const hit=page.locator('.film:not(.out) .fp-glow');
          if(!await hit.count())break;
          await hit.click({timeout:3000});
        }
        await page.waitForFunction(()=>m.state().mode==='end',null,{timeout:3000});
        await page.evaluate(()=>m.close());
      }
    }
    assert.deepEqual(errors,[]);
    console.log('Five lessons and practice paths passed in English, Kurdish and Arabic.');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
