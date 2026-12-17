const gisContacts = (() => {
  const clean = s => (s || '').replace(/[\u200b-\u200f\ufeff]/g,'').replace(/\s+/g,' ').trim();
  const all = (root,sel) => Array.from(root.querySelectorAll(sel));
  function link(a) {
    try {
      let u = new URL(a.getAttribute('href'),location.origin);
      if (/^link\.2gis\.(ru|com)$/.test(u.hostname)) {
        if (/^\?https?:\/\//i.test(u.search)) return new URL(u.search.slice(1)+u.hash);
        const payload = decodeURIComponent(u.pathname.split('/').slice(3).join('/')).replace(/-/g,'+').replace(/_/g,'/');
        const data = Uint8Array.from(atob(payload), c=>c.charCodeAt(0));
        u = new URL(new TextDecoder().decode(data).split('\n')[0].trim());
      }
      return u;
    } catch { return null; }
  }
  function card(d) {
    const name = clean(d.querySelector('h1')?.textContent);
    const tab = all(d,'a[href*="/firm/"]').find(a=>clean(a.textContent)==='Контакты');
    const rack = tab && all(d,'[data-rack]').find(el=>tab.compareDocumentPosition(el)&4);
    if (!name || !rack || !rack.querySelector('[data-divider]')) throw Error('Не распознаны контакты');
    const addr = clean(rack.querySelector('a[href*="/geo/"]')?.textContent);
    const fields = [new Set(),new Set(),new Set(),new Set()];
    let unknown = false;
    for (const a of all(rack,'a[href]')) {
      const u = link(a);
      if (!u) { unknown=true; continue; }
      if (u.protocol==='tel:') {
        const number = decodeURIComponent(u.pathname).split(';')[0].replace(/[^\d+]/g,'');
        if (/^\+?\d{5,15}$/.test(number)) fields[0].add(number);
        continue;
      }
      if (u.protocol==='mailto:') continue;
      const is = (...domains)=>domains.some(h=>u.hostname===h || u.hostname.endsWith('.'+h));
      if (is('2gis.ru','2gis.com','2gis.app','2gis.link')) continue;
      let index;
      if (is('vk.com','vk.ru','vk.me','vk.cc','vkontakte.ru')) index=1;
      else if (is('t.me','telegram.me','telegram.dog','telesco.pe') || u.protocol==='tg:') index=2;
      else if (is('wa.me','whatsapp.com','whatsapp.net','wa.link','wapp.click') || u.protocol==='whatsapp:') index=3;
      else if (is('ok.ru','instagram.com','facebook.com','youtube.com','youtu.be','rutube.ru','max.ru','viber.com','dzen.ru','tiktok.com','tenchat.ru','avito.ru','ozon.ru','wildberries.ru','yandex.ru','taplink.cc','taplink.ru') || u.protocol==='viber:') continue;
      else if (/^https?:$/.test(u.protocol)) return {site:true};
      else {unknown=true; continue;}
      if (!/^(https?|tg|whatsapp):$/.test(u.protocol)) {unknown=true; continue;}
      if (index===3) u.searchParams.delete("text");
      fields[index].add(u.href);
    }
    if (unknown) throw Error('Неизвестная ссылка');
    if (!fields.some(f=>f.size)) return {empty:true};
    return {row:[name,addr,...fields.map(f=>[...f].join(' | '))]};
  }
  function results(d,base) {
    const firms = new Map();
    const page = Number(base.pathname.match(/\/page\/(\d+)/)?.[1] || 1);
    let next;
    for (const a of all(d,'a[href*="/firm/"],a[href*="/page/"]')) {
      const u = new URL(a.getAttribute('href'),base);
      if (u.origin!==base.origin) continue;
      const match = u.pathname.match(/^\/([^/]+)\/firm\/(\d+)\/?$/);
      if (match) firms.set(match[2],u.origin+u.pathname);
      if (u.pathname.includes('/search/') && Number(u.pathname.match(/\/page\/(\d+)/)?.[1])===page+1) {
        for(const [k,v] of base.searchParams) if (!u.searchParams.has(k)) u.searchParams.set(k,v);
        next=u;
      }
    }
    return {firms,next,page};
  }
  function csv(rows) {
    const quote = value => '"' + (/^[=+@-]/.test(value) ? "'" : '') + value.replace(/"/g,'""') + '"';
    return '\ufeff'+[['Название','Адрес','Телефон','ВКонтакте','Telegram','WhatsApp','Карточка 2ГИС'],...rows]
      .map(row=>row.map(quote).join(';')).join('\r\n');
  }
  return {card,results,csv};
})();
