const gisReport = (() => {
  const labels=['Название','Адрес','Телефон','ВКонтакте','Telegram','WhatsApp','2ГИС'];
  const widths=[31,36,23,21,21,22,17];
  const compare=new Intl.Collator('ru',{numeric:true,sensitivity:'base'});
  const sort=rows=>rows.slice().sort((a,b)=>compare.compare(a[0],b[0])||compare.compare(a[1],b[1])||compare.compare(a[6],b[6]));
  const phone=s=>s.replace(/^(?:\+?7|8)(\d{3})(\d{3})(\d{2})(\d{2})$/,'+7 ($1) $2-$3-$4');
  function caption(value,i){
    if(i===6) return 'Открыть ↗';
    const u=new URL(value);
    const id=u.pathname.split('/').filter(Boolean)[0];
    if(i===5){
      const digits=(u.searchParams.get('phone')||id||'').replace(/^\+/,'');
      return /^\d{7,15}$/.test(digits)?phone('+'+digits):'WhatsApp ↗';
    }
    if(!id || id.length>20 || ['joinchat','share','resolve','s'].includes(id)) return labels[i]+' ↗';
    return (i===4 && !id.startsWith('+')?'@':'')+id;
  }
  async function excel(rows){
    const book=new ExcelJS.Workbook();
    const sheet=book.addWorksheet('Контакты',{views:[{state:'frozen',xSplit:1,ySplit:1,showGridLines:false}]});
    // Extra numbers and profiles get their own columns so each link remains usable.
    const cols=[];
    for(let i=0;i<7;i++){
      const count=rows.reduce((n,r)=>Math.max(n,i>=2 && i<=5?r[i].split(' | ').length:1),1);
      for(let j=0;j<count;j++) cols.push({i,j,title:labels[i]+(j?' '+(j+1):'')});
    }
    const fill=argb=>({type:'pattern',pattern:'solid',fgColor:{argb}});
    const head=sheet.addRow(cols.map(c=>c.title));
    head.height=31;
    head.eachCell((cell,n)=>{
      sheet.getColumn(n).width=widths[cols[n-1].i];
      cell.fill=fill('FF075449');
      cell.font={name:'Calibri',size:11,bold:true,color:{argb:'FFFFFFFF'}};
      cell.alignment={vertical:'middle',horizontal:'left',indent:1};
    });
    for(const [idx,data] of sort(rows).entries()){
      const row=sheet.getRow(idx+2);
      let lines=1;
      cols.forEach(({i,j},k)=>{
        const cell=row.getCell(k+1);
        const raw=i>=2 && i<=5?data[i].split(' | ')[j]||'':data[i];
        const link=i>=3 && !!raw;
        const text=link?caption(raw,i):i===2?phone(raw):raw;
        cell.value=link?{text,hyperlink:raw}:text;
        cell.font={name:'Calibri',size:11,bold:i===0,underline:link,color:{argb:link?'FF0066A6':i===0?'FF123D39':'FF314454'}};
        cell.fill=fill(idx%2?'FFEDF6F4':'FFFFFFFF');
        cell.alignment={vertical:'middle',horizontal:'left',wrapText:true,indent:1};
        if(i===2)cell.numFmt='@';
        lines=Math.max(lines,Math.ceil(text.length/(widths[i]-5)));
      });
      row.height=Math.min(405,14+lines*17);
    }
    sheet.autoFilter={from:{row:1,column:1},to:{row:rows.length+1,column:cols.length}};
    return book.xlsx.writeBuffer();
  }
  return {excel,sort};
})();
