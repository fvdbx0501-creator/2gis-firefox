importScripts('exceljs.min.js', 'report.js');

// Chrome 140 uses JSON for extension messages. Preserve all bytes of the XLSX.
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || message?.action !== 'workbook') return;
  gisReport.excel(message.rows)
    .then(buffer => respond(new Uint8Array(buffer).toBase64()))
    .catch(error => {
      console.error('Ошибка экспорта Excel', error);
      respond(null);
    });
  return true;
});
