(() => {
  const host=document.createElement('div');
  host.id='gis-local-export';
  host.style.cssText='all:initial;position:fixed;right:16px;bottom:54px;z-index:2147483646';
  const root=host.attachShadow({mode:'open'});
  const el=(tag,text,parent=root)=>{
    const node=document.createElement(tag);
    node.textContent=text;
    parent.append(node);
    return node;
  };
  el('style',`
    section{font:14px/1.45 system-ui,sans-serif;background:white;color:#142f30;padding:16px;width:min(288px,80vw);border-radius:18px;box-shadow:0 6px 30px #17343338}
    b{display:block;font-size:16px;margin-right:20px}
    p{margin:7px 0 12px;color:#516366;overflow-wrap:anywhere;white-space:pre-line}
    button{font:600 14px system-ui;cursor:pointer;border:none;border-radius:11px;background:#006853;color:white;padding:10px 14px}
    button:hover{filter:brightness(.92)}
    section button{width:100%}
    button+button{margin-top:7px}
    label{display:flex;align-items:center;gap:8px;cursor:pointer;margin:8px 0;color:#365052;font-size:13px}
    input{accent-color:#006853;margin:0}
    label + button{margin-top:5px}
    .secondary{background:#edf4f2;color:#19574b}
    .fold{float:right;width:24px;padding:0;background:white;color:#536760;font-size:19px}
    [hidden]{display:none}
  `);
  const mini=el('button','Без сайта · Excel');
  const box=el('section','');
  const fold=el('button','−',box);
  fold.className='fold';
  fold.title='Свернуть';
  const title=el('b','Контакты без сайта',box);
  const info=el('p','',box);
  const option=el('label','',box);
  const reuse=el('input','',option);
  reuse.type='checkbox';
  reuse.checked=true;
  el('span','Помнить карточки 10 минут в этой вкладке',option);
  const recent=new Map();
  const maxAge=10*60*1000;
  function cached(id){
    const value=recent.get(id);
    if (!value) return null;
    if (Date.now()-value.at>=maxAge) {recent.delete(id);return null;}
    return value.item;
  }
  function remember(id,item){
    if (!reuse.checked) return;
    if (recent.size>=1500) recent.delete(recent.keys().next().value);
    recent.set(id,{item,at:Date.now()});
  }
  reuse.onchange=()=>{if (!reuse.checked) recent.clear();};
  setInterval(()=>{for (const id of recent.keys()) cached(id);},60000);
  const save=el('button','Скачать Excel',box);
  const csv=el('button','Скачать CSV',box);
  csv.className='secondary';
  const resume=el('button','Продолжить',box);
  let pending=null;
  const start=el('button','Собрать контакты',box);
  let rows=[], active=null, key='', label='', folded=false;
  const refresh=()=>{
    const match=location.pathname.match(/\/search\/([^/]+)/);
    const current=match && location.pathname.split('/page/')[0].split('/firm/')[0];
    if (!pending && !active && !rows.length && !match) {host.remove();key='';return;}
    if (!host.isConnected) document.body.append(host);
    if (!pending && !active && current!==key && !rows.length && match) {
      key=current;
      folded=false;
      info.textContent='Телефон, ВК, Telegram и WhatsApp по всем доступным страницам поиска. Карточки с сайтом пропустим.';
    }
    reuse.disabled=!!active;
    mini.hidden=!folded;
    box.hidden=folded;
    csv.hidden=save.hidden=!rows.length;
    resume.hidden=active!==null || !pending;
    start.hidden=!active && !match;
    start.textContent=active?'Остановить':(pending || rows.length)?'Новый сбор':'Собрать контакты';
    start.className=active || pending || rows.length?'secondary':'';
  };
  fold.onclick=()=>{folded=true;refresh()};
  mini.onclick=()=>{folded=false;refresh()};
  save.onclick=()=>download(true);
  csv.onclick=()=>download(false);
  async function download(excel){
    const snapshot=rows.slice();
    const filename='2ГИС — '+label+' — без сайта';
    save.disabled=true;
    try {
      const runtime=globalThis.browser?.runtime ?? chrome.runtime;
      let content=excel?await runtime.sendMessage({action:'workbook',rows:snapshot}):gisContacts.csv(gisReport.sort(snapshot));
      if (excel && typeof content==='string') content=Uint8Array.fromBase64(content);
      if (!content) throw Error('Нет данных');
      const type=excel?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'text/csv;charset=utf-8';
      const a=el('a','');
      a.href=URL.createObjectURL(new Blob([content],{type}));
      a.download=filename+(excel?'.xlsx':'.csv');
      a.click();
      a.remove();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    } catch(e) {
      console.error(e);
      title.textContent='Не удалось создать файл. Попробуйте CSV';
    } finally {save.disabled=false;}
  }
  function delay(ms,signal){
    signal.throwIfAborted();
    if(ms<=0)return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const cancel=()=>{clearTimeout(timer);reject(signal.reason);};
      const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},ms);
      signal.addEventListener('abort',cancel,{once:true});
    });
  }
  async function load(url,signal) {
    const response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(25000)]),credentials:'same-origin'});
    if ([429,403,401].includes(response.status) || /captcha/i.test(response.url)) throw Error('2ГИС ограничил доступ. Повторите позже.');
    if (!response.ok) throw Error('Ошибка загрузки '+response.status);
    const html=await response.text();
    signal.throwIfAborted();
    const doc=new DOMParser().parseFromString(html,'text/html');
    if (/капч|captcha|вы не робот|проверка браузера/i.test(doc.title) || (!doc.querySelector('h1') && html.length<15000)) throw Error('2ГИС запросил проверку. Повторите позже.');
    return doc;
  }
  start.onclick=()=>collect(false);
  resume.onclick=()=>collect(true);
  async function collect(continuing){
    if (active) {active.abort();return;}
    if (!continuing && (pending || rows.length) && !confirm('Начать заново? Сначала скачайте предыдущий результат, если хотите его сохранить.')) return;
    if (!continuing) {
      let url=new URL(location.href);
      url.pathname=url.pathname.split('/firm/')[0].replace(/\/page\/\d+/,'');
      url.hash='';
      label=decodeURIComponent(url.pathname.split('/search/')[1].split('/')[0]).replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').slice(0,75);
      rows=[];
      pending={queue:[{url}],known:new Set(),sites:0,empty:0,errors:0,page:1,hits:0};
    }
    const state=pending;
    const controller=active=new AbortController();
    const {signal}=controller;
    const running=new Set();
    const maxInFlight=4, minInterval=100;
    let interval=150, nextStart=0, successes=0, consecutive=0;
    function slowDown(){
      successes=0;
      interval=Math.min(1600,Math.max(550,interval*2));
      nextStart=Math.max(nextStart,performance.now()+interval);
    }
    function recovered(){
      if(interval>minInterval && ++successes>=4){
        interval=Math.max(minInterval,Math.floor(interval*0.65));
        successes=0;
      }
    }
    const show=status=>{
      const {page,sites,empty,errors,hits}=state;
      const checked=rows.length+sites+empty+errors;
      title.textContent=status;
      info.textContent=label+' · стр. '+page+' · проверено '+checked+'\nВ файле '+rows.length+' · с сайтом '+sites+'\nБез контактов '+empty+' · ошибок '+errors+(hits?'\nИз памяти вкладки '+hits:'');
      mini.textContent='Без сайта · '+rows.length;
      refresh();
    };
    function record(href,item){
      if(item.site) state.sites++;
      else if(item.empty) state.empty++;
      else rows.push([...item.row,href]);
    }
    function enqueue(res){
      if(!res.firms.size) throw Error('Не удалось прочитать выдачу');
      state.page=res.page;
      const batch=[];
      for(const [id,href] of res.firms){
        // Reserve IDs on discovery, including cards still in flight on another page.
        if(state.known.has(id)) continue;
        state.known.add(id);
        const item=reuse.checked && cached(id);
        if(item){record(href,item);state.hits++;}
        else batch.push({id,href});
      }
      // A single upcoming page shares the card budget. Its cards join the same
      // queue, without waiting for the slowest card of the previous page.
      if(res.next) batch.splice(Math.max(1,batch.length-maxInFlight),0,{url:res.next});
      state.queue.push(...batch);
      show('Собираю контакты…');
    }
    async function run(task){
      if(task.url){
        const doc=await load(task.url,signal);
        signal.throwIfAborted();
        enqueue(gisContacts.results(doc,task.url));
        return;
      }
      let item;
      try {
        item=gisContacts.card(await load(task.href,signal));
      } catch(error) {
        if(signal.aborted || error.message.startsWith('2ГИС')) throw error;
        state.errors++;
        slowDown();
        show('Собираю контакты…');
        if(++consecutive>=3) controller.abort(Error('Три ошибки подряд. Сбор остановлен'));
        return;
      }
      signal.throwIfAborted();
      remember(task.id,item);
      record(task.href,item);
      consecutive=0;
      recovered();
      show('Собираю контакты…');
    }
    show('Загружаю выдачу…');
    try {
      const first=state.queue[0];
      if(!continuing && first?.url?.href===location.href &&
         document.querySelector('a[href*="/firm/"]') && document.querySelector('h1')){
        enqueue(gisContacts.results(document,first.url));
        state.queue.shift();
      }
      // Only the dispatcher starts requests. Wait again if a failure increased
      // the interval while the timer was pending, even in a background tab.
      while(state.queue.length || running.size){
        signal.throwIfAborted();
        if(!state.queue.length || running.size>=maxInFlight){
          await Promise.race(running);
          continue;
        }
        const wait=Math.ceil(nextStart-performance.now());
        if(wait>0){await delay(wait,signal);continue;}
        const task=state.queue.shift();
        nextStart=performance.now()+interval;
        const job=run(task).catch(error=>{
          // Resume exactly the interrupted requests. Finished work stays committed.
          state.queue.unshift(task);
          if(!signal.aborted) controller.abort(error);
        }).finally(()=>running.delete(job));
        running.add(job);
      }
      signal.throwIfAborted();
      pending=null;
      show('Готово');
    } catch(error) {
      controller.abort(error);
      await Promise.allSettled(running);
      const reason=signal.reason;
      if(!state.queue.length) pending=null;
      show(reason.name==='AbortError'?'Сбор остановлен':reason.name==='TimeoutError'?'Истекло время ожидания':reason.message);
    } finally {active=null;refresh();}
  }
  refresh();
  setInterval(refresh,1000);
})();
