// Offline integration check. Run with an unpacked Chrome package and playwright-core.
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const extension = path.resolve(process.argv[2]);
const out = process.argv[3];
const origin = 'https://2gis.ru';
const base = '/test/search/example';
const firm = id => '/test/firm/' + id;
function listing(page) {
  const links = Array.from({length:12},(_,i) => 12*(page-1)+i+1);
  if (page>1) links.unshift(links[0]-1); // duplicate across pages
  return '<h1>Тест</h1>'+links.map(i=>'<a href="'+firm(i)+'">Точка</a>').join('')+
    (page<4?'<a href="'+base+'/page/'+(page+1)+'">Далее</a>':'');
}
function card(i) {
  const website = i%3===0?'<a href="https://cafe.example">Сайт</a>':'';
  const extra = i===4?'<a href="https://t.me/second">TG</a><a href="tel:+78000000001">Телефон</a>':'';
  return '<h1>Кафе '+i+'</h1><a href="'+firm(i)+'">Контакты</a><div data-rack><div data-divider>'+
    '<a href="/test/geo/123">Ленина, '+i+'</a><a href="tel:+79000000000">Телефон</a>'+
    '<a href="https://t.me/first">TG</a><a href="https://vk.ru/first">VK</a>'+
    '<a href="https://wa.me/79999999999">WA</a>'+website+extra+'</div></div>';
}

(async () => {
  const ctx=await chromium.launchPersistentContext('', {
    channel:'chromium',executablePath:process.env.CHROMIUM_PATH,headless:true,acceptDownloads:true,
    args:['--disable-extensions-except='+extension,'--load-extension='+extension]
  });
  const errors=[];
  try {
    console.log('Chromium',ctx.browser().version());
    const page=ctx.pages()[0];
    page.setDefaultTimeout(20000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',d=>d.accept());
    let active=0, peak=0, scenario='normal', requests=0;
    await ctx.route('**/*',async route=>{
      const u=new URL(route.request().url());
      if (u.origin!==origin) return route.abort();
      const p=u.pathname;
      const id=Number(p.match(/\/firm\/(\d+)$/)?.[1]);
      const next=p.match(/\/page\/(\d+)$/);
      if (!id && p!==base && !next) return route.abort();
      active++;
      peak=Math.max(peak,active);
      try {
        let status=200;
        let body=id?card(id):listing(Number(next?.[1]||1));
        if (id) {
          requests++;
          await sleep(scenario==='normal'?350:60);
          if (scenario==='limit' && id===2) status=429;
          if (scenario==='challenge' && id===2) body='<title>Captcha</title>';
          if (scenario==='broken') body='<h1>Нет данных</h1>';
        }
        if (scenario==='page-limit' && next?.[1]==='2') status=403;
        await route.fulfill({status,contentType:'text/html; charset=utf-8',body});
      } finally { active--; }
    });
    await page.goto(origin+base);
    const panel=page.locator('#gis-local-export');
    const click=name=>panel.getByRole('button',{name,exact:true}).click();
    const waitFor=text=>panel.getByText(text,{exact:true}).waitFor();
    const complete=async ()=>{
      await waitFor('Готово');
      const info=await panel.locator('p').innerText();
      assert.match(info,/проверено 48\nВ файле 32 · с сайтом 16\nБез контактов 0 · ошибок 0/);
    };
    const download=async (button,suffix)=>{
      const [d]=await Promise.all([page.waitForEvent('download',{timeout:8000}),click(button)]);
      assert.ok(d.suggestedFilename().endsWith(suffix));
      const data=await fs.readFile(await d.path());
      if(out) await fs.writeFile(out+suffix,data);
      return data;
    };
    await waitFor('Собрать контакты');
    // Timestamp inside the page so Playwright's polling interval isn't counted.
    const measure=async button=>{
      await panel.evaluate(host=>{
        const root=host.shadowRoot;
        const title=root.querySelector('b');
        root.addEventListener('click',()=>{
          const start=performance.now();
          const obs=new MutationObserver(()=>{
            if(title.textContent==='Готово'){
              host.dataset.elapsed=String(Math.round(performance.now()-start));
              obs.disconnect();
            }
          });
          obs.observe(title,{childList:true});
        },{once:true,capture:true});
      });
      await click(button);
      await complete();
      return Number(await panel.getAttribute('data-elapsed'));
    };
    console.log('cold ms',await measure('Собрать контакты'),'peak',peak,'cards',requests);
    assert.equal(requests,48);
    assert.ok(peak<=4);
    const csv=await download('Скачать CSV','.csv');
    const lines=csv.toString().trim().split('\r\n');
    assert.equal(lines.length,33);
    assert.deepEqual(lines.slice(1).map(l=>+l.match(/firm\/(\d+)"/)[1]),
      Array.from({length:48},(_,i)=>i+1).filter(i=>i%3!==0));
    const xlsx=await download('Скачать Excel','.xlsx');
    assert.equal(xlsx.subarray(0,2).toString(),'PK');
    console.log('downloads ok',csv.length,xlsx.length);
    const repeat=await measure('Новый сбор');
    assert.equal(requests,48);
    console.log('cached ms',repeat,'no additional card requests');
    assert.deepEqual(errors,[]);
    if (process.argv.includes('--bench')) return;
    await panel.getByRole('checkbox').uncheck();
    await click('Новый сбор');
    await page.waitForTimeout(740);
    await click('Остановить');
    await waitFor('Сбор остановлен');
    await page.waitForTimeout(400);
    const paused=requests;
    await page.waitForTimeout(250);
    assert.equal(requests,paused);
    scenario='resume';
    await click('Продолжить');
    await complete();
    assert.deepEqual(await download('Скачать CSV','.csv'),csv);
    console.log('stop/resume ok');
    for (const [mode,message] of [
      ['limit','2ГИС ограничил доступ. Повторите позже.'],
      ['challenge','2ГИС запросил проверку. Повторите позже.'],
      ['broken','Три ошибки подряд. Сбор остановлен'],
      ['page-limit','2ГИС ограничил доступ. Повторите позже.']
    ]) {
      scenario=mode;
      await click('Новый сбор');
      await waitFor(message);
      await waitFor('Продолжить');
      console.log(mode,'stopped');
    }
    scenario='resume';
    await click('Продолжить');
    await complete();
    assert.deepEqual(await download('Скачать CSV','.csv'),csv);
    assert.deepEqual(errors,[]);
    console.log('resume after page limit ok');
  } finally { await ctx.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
