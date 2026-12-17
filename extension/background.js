browser.runtime.onMessage.addListener((message,sender)=>{
  if(sender.id===browser.runtime.id && message.action==='workbook') return gisReport.excel(message.rows);
});
