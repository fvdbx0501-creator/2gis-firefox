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
      const content=excel?await browser.runtime.sendMessage({action:'workbook',rows:snapshot}):gisContacts.csv(gisReport.sort(snapshot));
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
      pending={url,seen:new Set(),sites:0,empty:0,errors:0,page:1};
    }
    let {url,seen,sites,empty,errors,page}=pending;
    active=new AbortController();
    const {signal}=active;
    let consecutive=0, nextStart=0, interval=275;
    // Serialize starts, but allow up to three responses to be in flight.
    // Recheck the clock when Firefox wakes a throttled background tab.
    async function waitForSlot(signal){
      while(nextStart>performance.now()){
        await delay(Math.ceil(nextStart-performance.now()),signal);
      }
      signal.throwIfAborted();
      nextStart=performance.now()+interval;
    }
    const show=status=>{
      title.textContent=status;
      info.textContent=label+' · стр. '+page+' · проверено '+seen.size+'\nВ файле '+rows.length+' · с сайтом '+sites+'\nБез контактов '+empty+' · ошибок '+errors;
      mini.textContent='Без сайта · '+rows.length;
      refresh();
    };
    show('Загружаю выдачу…');
    try {
      while (url) {
        signal.throwIfAborted();
        const live=!continuing && url.href===location.href && document.querySelector('a[href*="/firm/"]') && document.querySelector('h1');
        const res=gisContacts.results(live?document:await load(url,signal),url);
        page=res.page;
        const batch=[...res.firms].filter(([id])=>!seen.has(id));
        if (!res.firms.size) throw Error('Не удалось прочитать выдачу');
        const stop=new AbortController();
        const combined=AbortSignal.any([signal,stop.signal]);
        let cursor=0;
        async function worker(){
          while(cursor<batch.length){
            const [id,href]=batch[cursor++];
            await waitForSlot(combined);
            combined.throwIfAborted();
            try {
              const item=gisContacts.card(await load(href,combined));
              if (item.site) sites++;
              else if (item.empty) empty++;
              else rows.push([...item.row,href]);
              consecutive=0;
            } catch(e) {
              if (combined.aborted || e.message.startsWith('2ГИС')) throw e;
              errors++;consecutive++;
              interval=550;
              nextStart=Math.max(nextStart,performance.now()+interval);
            }
            seen.add(id);
            show('Собираю контакты…');
            if(consecutive>=3) throw Error('Три ошибки подряд. Сбор остановлен');
          }
        }
        show('Собираю контакты…');
        const workers=Array.from({length:Math.min(3,batch.length)},worker);
        try {await Promise.all(workers);}
        catch(error){
          stop.abort();
          await Promise.allSettled(workers);
          throw error;
        }
        url=res.next;
      }
      pending=null;
      show('Готово');
    } catch(e) {
      pending={url,seen,sites,empty,errors,page};
      show(signal.aborted?'Сбор остановлен':e.name==='TimeoutError'?'Истекло время ожидания':e.message);
    } finally {active=null;refresh();}
  };
  refresh();
  setInterval(refresh,1000);
})();
