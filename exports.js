/* Ricotta Orders -- Excel and PDF files, in Ricotta's own look.
   - Excel (.xlsx): the ricotta mark, a title and a line about what the file holds, then a dark green
     header row (frozen, with filters), banded rows, a totals row where totals make sense, and
     right-to-left sheets for Kurdish and Arabic. Built here with no library (zipStore below).
   - PDF: each A4 page is drawn on a canvas, so Kurdish and Arabic text is shaped exactly as on the
     screen, and the pages are written into a small PDF file by hand. It opens the phone's share sheet
     (WhatsApp, Files, Print...) or downloads on a computer; nothing opens in a new window, so there is
     always a way back.
   Files: the items and the suppliers (Manage, Export), this month's orders (History, the report card)
   and one supplier's order sheet (Send to suppliers, PDF). Depends on (runtime only): state, t, esc, api,
   toast, showAlert, openKitchenSheet, formatIraqDateTime, erbilDate, supplierName, unitLabel, unitName,
   accountLabel, sortedByName, sortedSupplierItems, reminderDays, DAY_ORDER, deliverFile, zipStore,
   xmlText, XML_HEAD, SHEET_NS, isRtl, canDo, monthName, reportData, weekdayName. */

/* ---------- Excel ---------- */
/* Files: handing one to the person, and the zip and XML parts an Excel file is made of. */
const FILE_TIME = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Baghdad', hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
/* Hands a file to the person: the share sheet on a phone (Save to Files, WhatsApp...), a download on a computer. */
async function deliverFile(blob, name){
  const file = typeof File === 'function' ? new File([blob], name, {type:blob.type}) : null;
  if(file && matchMedia('(pointer: coarse)').matches && navigator.canShare?.({files:[file]})){
    try{ await navigator.share({files:[file], title:name}); return true; }
    catch(e){ if(e?.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 2000);
  return true;
}
const xmlText = v => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const SHEET_NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const CRC_TABLE = (()=>{ const table = new Uint32Array(256); for(let n = 0; n < 256; n++){ let c = n; for(let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; } return table; })();
function crc32(bytes){ let c = 0xFFFFFFFF; for(let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zipStore(files){
  const enc = new TextEncoder(), chunks = [], central = [];
  let offset = 0;
  const u16 = v => [v & 0xFF, (v >>> 8) & 0xFF], u32 = v => [v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF];
  const DATE = 0x21; // 1980-01-01, a fixed stamp keeps the bytes the same for the same rows
  for(const [name, content] of files){
    const nameBytes = enc.encode(name), data = typeof content === 'string' ? enc.encode(content) : content, crc = crc32(data);
    const local = [...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(DATE), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nameBytes.length), ...u16(0)];
    chunks.push(Uint8Array.from(local), nameBytes, data);
    central.push(Uint8Array.from([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(DATE), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nameBytes.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }
  const centralSize = central.reduce((n, c)=>n + c.length, 0);
  const end = Uint8Array.from([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(centralSize), ...u32(offset), ...u16(0)]);
  const all = [...chunks, ...central, end], out = new Uint8Array(all.reduce((n, c)=>n + c.length, 0));
  let at = 0;
  for(const c of all){ out.set(c, at); at += c.length; }
  return out;
}

const XL_COL = n=>{ let s = ''; n++; while(n){ const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
/* The styles, by index (s="n"):
   0 plain · 1 the mark · 2 title · 3 the line under it · 4 header · 5/6 text (white/banded)
   7/8 whole numbers 1,234 (white/banded) · 9 totals label · 10 totals whole number · 11 header, right
   12/13 decimals 1,234.5 (white/banded) · 14 totals decimal · 15 the "Prepared" line, small caps
   16 a group heading row (a supplier or a receipt), bold across the whole table.
   17/18/19 the top band in Ricotta's dark green: plain, the title (white, bold), the line under it (soft); centred.
   Every table cell is centred and has a thin border on all four sides (2026-12-02, her rules for every Excel). */
const XL_STYLES = XML_HEAD + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
  + '<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.0##"/></numFmts>'
  + '<fonts count="10"><font><sz val="11"/><color rgb="FF1C1C1E"/><name val="Calibri"/><family val="2"/></font>'
  + '<font><b/><sz val="22"/><color rgb="FF14382C"/><name val="Calibri"/><family val="2"/></font>'
  + '<font><b/><sz val="15"/><color rgb="FF1C1C1E"/><name val="Calibri"/><family val="2"/></font>'
  + '<font><sz val="10"/><color rgb="FF6E6E73"/><name val="Calibri"/><family val="2"/></font>'
  + '<font><b/><sz val="10.5"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>'
  + '<font><sz val="11"/><color rgb="FF1C1C1E"/><name val="Calibri"/><family val="2"/></font>'
  + '<font><b/><sz val="11"/><color rgb="FF14382C"/><name val="Calibri"/><family val="2"/></font>'
  + '<font><b/><sz val="8.5"/><color rgb="FF1F7A4D"/><name val="Calibri"/><family val="2"/></font>'
  + '<font><b/><sz val="16"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>'
  + '<font><sz val="10"/><color rgb="FFC9DDD1"/><name val="Calibri"/><family val="2"/></font></fonts>'
  + '<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
  + '<fill><patternFill patternType="solid"><fgColor rgb="FF14382C"/><bgColor indexed="64"/></patternFill></fill>'
  + '<fill><patternFill patternType="solid"><fgColor rgb="FFF4F8F5"/><bgColor indexed="64"/></patternFill></fill>'
  + '<fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/><bgColor indexed="64"/></patternFill></fill>'
  + '<fill><patternFill patternType="solid"><fgColor rgb="FFE3F1E8"/><bgColor indexed="64"/></patternFill></fill></fills>'
  + '<borders count="7"><border><left/><right/><top/><bottom/><diagonal/></border>'
  + '<border><left/><right/><top/><bottom style="thin"><color rgb="FFE1E9E3"/></bottom><diagonal/></border>'
  + '<border><left/><right/><top style="thin"><color rgb="FF14382C"/></top><bottom style="double"><color rgb="FF14382C"/></bottom><diagonal/></border>'
  + '<border><left/><right/><top/><bottom style="medium"><color rgb="FF1F7A4D"/></bottom><diagonal/></border>'
  + '<border><left style="thin"><color rgb="FFC5D5CA"/></left><right style="thin"><color rgb="FFC5D5CA"/></right><top style="thin"><color rgb="FFC5D5CA"/></top><bottom style="thin"><color rgb="FFC5D5CA"/></bottom><diagonal/></border>'
  + '<border><left style="thin"><color rgb="FF0E2A20"/></left><right style="thin"><color rgb="FF0E2A20"/></right><top style="thin"><color rgb="FF0E2A20"/></top><bottom style="thin"><color rgb="FF0E2A20"/></bottom><diagonal/></border>'
  + '<border><left style="thin"><color rgb="FF14382C"/></left><right style="thin"><color rgb="FF14382C"/></right><top style="thin"><color rgb="FF14382C"/></top><bottom style="double"><color rgb="FF14382C"/></bottom><diagonal/></border></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + '<cellXfs count="20"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
  + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
  + '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
  + '<xf numFmtId="0" fontId="3" fillId="0" borderId="3" xfId="0" applyFont="1" applyBorder="1"/>'
  + '<xf numFmtId="0" fontId="4" fillId="2" borderId="5" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'
  + '<xf numFmtId="0" fontId="5" fillId="4" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'
  + '<xf numFmtId="0" fontId="5" fillId="3" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'
  + '<xf numFmtId="3" fontId="5" fillId="4" borderId="4" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
  + '<xf numFmtId="3" fontId="5" fillId="3" borderId="4" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
  + '<xf numFmtId="0" fontId="6" fillId="5" borderId="6" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
  + '<xf numFmtId="3" fontId="6" fillId="5" borderId="6" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
  + '<xf numFmtId="0" fontId="4" fillId="2" borderId="5" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'
  + '<xf numFmtId="164" fontId="5" fillId="4" borderId="4" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
  + '<xf numFmtId="164" fontId="5" fillId="3" borderId="4" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
  + '<xf numFmtId="164" fontId="6" fillId="5" borderId="6" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
  + '<xf numFmtId="0" fontId="7" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
  + '<xf numFmtId="0" fontId="6" fillId="5" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'
  + '<xf numFmtId="0" fontId="0" fillId="2" borderId="0" xfId="0" applyFill="1"/>'
  + '<xf numFmtId="0" fontId="8" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
  + '<xf numFmtId="0" fontId="9" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf></cellXfs>'
  + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/><tableStyles count="0"/></styleSheet>';
/* One sheet, laid out like a company report: the mark and "Ricotta Restaurant", the title, a line about
   the file (ruled under), then the table from row 6: a dark header (frozen, with filters, repeated on
   every printed page), banded rows, numbers with thousands separators, and a totals row ruled above and
   double-ruled below. Printed: fitted to the page width, "Ricotta Restaurant", the title and page
   numbers in the header and footer. */
function brandedSheetXml(sheet, {title, subtitle, rtl, stamp, logo}){
  const cols = sheet.columns, last = XL_COL(cols.length - 1);
  const cell = (c, r, v, style) => typeof v === 'number' && Number.isFinite(v)
    ? `<c r="${XL_COL(c)}${r}" s="${style}"><v>${v}</v></c>`
    : `<c r="${XL_COL(c)}${r}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlText(v ?? '')}</t></is></c>`;
  const num = c=>cols[c].type === 'number';
  // Whole numbers as 1,234; anything with a fraction as 1,234.5 (up to three places).
  const nstyle = (v, whole, dec)=> typeof v === 'number' && !Number.isInteger(v) ? dec : whole;
  const rows = [
    // The top band, in Ricotta's dark green across the whole table: the "Ricotta Restaurant" logo (a
    // picture over A1, see xlLogo; the words stay as text when there is no picture), the title, the line
    // about the file, and a little room under it.
    `<row r="1" ht="48" customHeight="1">${cols.map((_, c)=>cell(c, 1, c === 0 && !logo ? 'Ricotta Restaurant' : '', c === 0 && !logo ? 18 : 17)).join('')}</row>`,
    `<row r="2" ht="26" customHeight="1">${cols.map((_, c)=>cell(c, 2, c === 0 ? title : '', c === 0 ? 18 : 17)).join('')}</row>`,
    `<row r="3" ht="20" customHeight="1">${cols.map((_, c)=>cell(c, 3, c === 0 ? subtitle : '', c === 0 ? 19 : 17)).join('')}</row>`,
    `<row r="4" ht="8" customHeight="1">${cols.map((_, c)=>cell(c, 4, '', 17)).join('')}</row>`,
    `<row r="5" ht="10" customHeight="1"></row>`,
    `<row r="6" ht="28" customHeight="1">${cols.map((col, c)=>cell(c, 6, col.label, num(c) ? 11 : 4)).join('')}</row>`,
  ];
  // A {group:'Corner Cake'} row is a bold heading across the whole table (merged); the bands restart under it.
  // The company line, title and the line under it run across the whole table width (never cut off).
  const merges = cols.length > 1 ? [`A1:${last}1`, `A2:${last}2`, `A3:${last}3`, `A4:${last}4`] : [];
  let n = 0;
  sheet.rows.forEach((line, i)=>{
    const r = i + 7;
    if(line && !Array.isArray(line) && line.group != null){
      rows.push(`<row r="${r}" ht="24" customHeight="1">${cols.map((_, c)=>cell(c, r, c === 0 ? line.group : '', 16)).join('')}</row>`);
      if(cols.length > 1) merges.push(`A${r}:${last}${r}`);
      n = 0; return;
    }
    const band = n++ % 2 === 1;
    rows.push(`<row r="${r}" ht="21" customHeight="1">${line.map((v, c)=>cell(c, r, v, num(c) ? (band ? nstyle(v, 8, 13) : nstyle(v, 7, 12)) : (band ? 6 : 5))).join('')}</row>`);
  });
  const end = sheet.rows.length + 6;
  if(sheet.totals) rows.push(`<row r="${end + 1}" ht="24" customHeight="1">${sheet.totals.map((v, c)=>cell(c, end + 1, v, num(c) ? nstyle(v, 10, 14) : 9)).join('')}</row>`);
  const lastRow = end + (sheet.totals ? 1 : 0);
  return XML_HEAD + `<worksheet ${SHEET_NS}><sheetPr><tabColor rgb="FF14382C"/><pageSetUpPr fitToPage="1"/></sheetPr>`
    + `<dimension ref="A1:${last}${lastRow}"/>`
    + `<sheetViews><sheetView workbookViewId="0" showGridLines="0" zoomScale="110"${rtl ? ' rightToLeft="1"' : ''}${sheet.first ? ' tabSelected="1"' : ''}><pane ySplit="6" topLeftCell="A7" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A7" sqref="A7"/></sheetView></sheetViews>`
    + '<sheetFormatPr defaultRowHeight="21"/>'
    + `<cols>${cols.map((col, i)=>`<col min="${i + 1}" max="${i + 1}" width="${col.width || 16}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData>${rows.join('')}</sheetData>`
    + (sheet.rows.length ? `<autoFilter ref="A6:${last}${end}"/>` : '')
    + (merges.length ? `<mergeCells count="${merges.length}">${merges.map(m=>`<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '')
    + '<pageMargins left="0.45" right="0.45" top="0.7" bottom="0.7" header="0.3" footer="0.3"/>'
    + `<pageSetup paperSize="9" orientation="${cols.length > 6 ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>`
    + `<headerFooter><oddHeader>${xmlText('&L&"-,Bold"&10Ricotta Restaurant&C&10' + title + '&R&9' + (stamp || ''))}</oddHeader><oddFooter>${xmlText('&L&8' + t('fileInternal') + '&C&8' + subtitle + '&R&8' + t('pdfPage')('&P', '&N'))}</oddFooter></headerFooter>`
    // Invoice numbers and dates are text on purpose: no green "number stored as text" corners.
    + `<ignoredErrors><ignoredError sqref="A1:${last}${Math.max(lastRow, 6)}" numberStoredAsText="1"/></ignoredErrors>`
    + (logo ? '<drawing r:id="rId1"/>' : '')
    + '</worksheet>';
}
/* The logo at the top of every sheet: "Ricotta Restaurant" in white Manrope with the bright green dot, on
   the dark green band, drawn once on a canvas at twice the size it shows (sharp on any screen). null where
   it can't be drawn. xlLogoSize: how big it shows, in pixels. */
let xlLogoBytes, xlLogoSize = {w:300, h:42};
function xlLogo(){
  if(xlLogoBytes !== undefined) return xlLogoBytes;
  xlLogoBytes = null;
  try{
    const word = 'Ricotta Restaurant', probe = document.createElement('canvas').getContext('2d');
    const font = `800 72px Manrope, ${PDF_FONT}`;
    probe.font = font; if('letterSpacing' in probe) probe.letterSpacing = '-2px';
    // The room around the words is part of the picture, so it sits right in any app (Excel, Numbers, Files).
    // The same room on every side (the words' tops and bottoms measured), so the logo sits in the middle.
    const m = probe.measureText(word), tw = Math.ceil(m.width), up = Math.ceil(m.actualBoundingBoxAscent || 54), down = Math.ceil(m.actualBoundingBoxDescent || 2);
    const pad = 16, W = pad + tw + 28 + pad, HH = pad + up + down + pad;
    const c = document.createElement('canvas'); c.width = W; c.height = HH;
    const g = c.getContext('2d');
    g.font = font; if('letterSpacing' in g) g.letterSpacing = '-2px';
    g.textBaseline = 'alphabetic'; g.fillStyle = '#FFFFFF';
    g.fillText(word, pad, pad + up);
    g.fillStyle = '#34C27A'; g.beginPath(); g.arc(pad + tw + 14, pad + up - 9, 9, 0, Math.PI * 2); g.fill();
    const b64 = c.toDataURL('image/png').split(',')[1];
    if(b64){ xlLogoBytes = Uint8Array.from(atob(b64), ch=>ch.charCodeAt(0)); xlLogoSize = {w:Math.round(W / 2), h:Math.round(HH / 2)}; }
  }catch(_){ xlLogoBytes = null; }
  return xlLogoBytes;
}
/* The drawing that puts the logo in the middle of the band's first row, across the table's width and up
   and down (EMU: 9525 to a pixel; a column of width n is n * 7 + 5 pixels; row 1 is 48 pt, 64 px). */
const XL_BAND_PX = 64;
const xlDrawing = (columns = [])=>{
  const scale = Math.min(1, (XL_BAND_PX - 6) / xlLogoSize.h), w = Math.round(xlLogoSize.w * scale), h = Math.round(xlLogoSize.h * scale);
  const widths = columns.map(c=>Math.round((c.width || 16) * 7 + 5)), total = widths.reduce((a, b)=>a + b, 0);
  let x = Math.max(0, Math.round((total - w) / 2)), col = 0;
  while(col < widths.length - 1 && x >= widths[col]){ x -= widths[col]; col++; }
  const y = Math.max(0, Math.round((XL_BAND_PX - h) / 2));
  const cx = w * 9525, cy = h * 9525;
  return XML_HEAD + '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + `<xdr:oneCellAnchor><xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>${x * 9525}</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>${y * 9525}</xdr:rowOff></xdr:from><xdr:ext cx="${cx}" cy="${cy}"/>`
    + '<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Ricotta Restaurant" descr="Ricotta Restaurant"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>'
    + '<xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>'
    + `<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`;
};
/* A workbook from sheets [{name, columns:[{label, width, type}], rows, totals}]. */
function brandedWorkbook({title, subtitle, sheets, at = new Date()}){
  const rtl = isRtl(), stamp = fileStamp(at), logo = xlLogo();
  sheets.forEach((s, i)=>{ s.first = i === 0; });
  const created = at.toISOString().replace(/\.\d+Z$/, 'Z');
  const sheetName = s=>xmlText(String(s.name).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
  const parts = [
    ['[Content_Types].xml', XML_HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + sheets.map((_, i)=>`<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
      + (logo ? '<Default Extension="png" ContentType="image/png"/>' + sheets.map((_, i)=>`<Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`).join('') : '')
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>'],
    ['_rels/.rels', XML_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'],
    ['docProps/core.xml', XML_HEAD + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlText(title)}</dc:title><dc:creator>Ricotta Restaurant</dc:creator><cp:keywords>${xmlText(fileRef(at))}</cp:keywords><dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created></cp:coreProperties>`],
    // Filters, and the header row repeated at the top of every printed page.
    ['xl/workbook.xml', XML_HEAD + `<workbook ${SHEET_NS}><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheets.map((s, i)=>`<sheet name="${sheetName(s)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>`
      + `<definedNames>${sheets.map((s, i)=>(s.rows.length ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${sheetName(s)}'!$A$6:$${XL_COL(s.columns.length - 1)}$${s.rows.length + 6}</definedName>` : '')
        + `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${sheetName(s)}'!$6:$6</definedName>`).join('')}</definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels', XML_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + sheets.map((_, i)=>`<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
      + `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', XL_STYLES],
    ...sheets.map((s, i)=>[`xl/worksheets/sheet${i + 1}.xml`, brandedSheetXml(s, {title:s.title || title, subtitle, rtl, stamp, logo:!!logo})]),
    ...(logo ? [
      ['xl/media/image1.png', logo],
      ...sheets.flatMap((_, i)=>[
        [`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, XML_HEAD + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${i + 1}.xml"/></Relationships>`],
        [`xl/drawings/drawing${i + 1}.xml`, xlDrawing(sheets[i].columns)],
        [`xl/drawings/_rels/drawing${i + 1}.xml.rels`, XML_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/></Relationships>'],
      ]),
    ] : []),
  ];
  return zipStore(parts);
}
/* A reference for a file, from when it was made (RIC-20261106-2214), shown on the PDF and kept in the Excel's properties. */
const fileRef = (at = new Date())=>'RIC-' + erbilDate(at.toISOString()).replace(/-/g, '') + '-' + FILE_TIME.format(at).replace(':', '');

/* ---------- PDF ---------- */
/* A4 in points, drawn at 2 pixels per point. */
const PDF_W = 595.28, PDF_H = 841.89, PDF_SCALE = 2, PDF_M = 40;
const PDF_FONT = `-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Kufi Arabic", Arial, sans-serif`;
const PDF_COLORS = {deep:'#14382C', green:'#1F7A4D', accent:'#34C27A', ink:'#1C1C1E', soft:'#6E6E73', line:'#E1E9E3', band:'#F4F8F5', head:'#14382C', total:'#E3F1E8', tile:'#FFFFFF', tileLine:'#DCE8DF'};
/* The fonts the page draws with are loaded first (Noto Kufi Arabic where there is no system Arabic font). */
async function pdfFonts(){
  try{ await Promise.race([Promise.all([document.fonts.load(`800 22px Manrope`), document.fonts.load(`12px "Noto Kufi Arabic"`)]), new Promise(r=>setTimeout(r, 1500))]); }catch(_){}
}
/* Lays out a document {title, subtitle, info:[[label, value]], sections:[{heading, columns:[{label, w, align, bold}], rows, totals}],
   note} over as many pages as it needs, and returns a PDF Blob. */
async function brandedPdf(doc){
  await pdfFonts();
  const rtl = isRtl(), pages = [];
  let canvas, ctx, y = 0;
  const X = x=>rtl ? PDF_W - x : x;               // a left-to-right position, mirrored for Kurdish and Arabic
  const font = (size, weight = 400)=>{ ctx.font = `${weight} ${size}px ${PDF_FONT}`; };
  const text = (s, x, yy, {size = 10, weight = 400, color = PDF_COLORS.ink, align = 'start'} = {})=>{
    font(size, weight); ctx.fillStyle = color; ctx.textBaseline = 'alphabetic';
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = align === 'end' ? (rtl ? 'left' : 'right') : align === 'center' ? 'center' : (rtl ? 'right' : 'left');
    ctx.fillText(String(s ?? ''), X(x), yy);
  };
  // Words wrap at spaces; a word too long for the column breaks between letters (whole graphemes, so
  // Kurdish and Arabic letters and emoji stay intact). A row never needs more than maxLines lines.
  const graphemes = s=>typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter(undefined, {granularity:'grapheme'}).segment(s)].map(g=>g.segment) : Array.from(s);
  const wrap = (s, width, size, weight = 400, maxLines = 40)=>{
    font(size, weight);
    const fits = v=>ctx.measureText(v).width <= width;
    const words = String(s ?? '').split(/\s+/).filter(Boolean).flatMap(w=>{
      if(fits(w)) return [w];
      const parts = []; let part = '';
      for(const g of graphemes(w)){ if(part && !fits(part + g)){ parts.push(part); part = g; } else part += g; }
      return part ? [...parts, part] : parts;
    });
    const lines = [];
    let line = '';
    for(const w of words){
      const next = line ? line + ' ' + w : w;
      if(fits(next) || !line) line = next; else { lines.push(line); line = w; }
    }
    if(line) lines.push(line);
    if(lines.length > maxLines){ lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/.{0,2}$/u, '') + '…'; }
    return lines.length ? lines : [''];
  };
  const newPage = ()=>{
    canvas = document.createElement('canvas');
    canvas.width = Math.round(PDF_W * PDF_SCALE); canvas.height = Math.round(PDF_H * PDF_SCALE);
    ctx = canvas.getContext('2d');
    ctx.scale(PDF_SCALE, PDF_SCALE);
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, PDF_W, PDF_H);
    pages.push(canvas);
    // The band on every page: the ricotta mark and "Ricotta Restaurant" on deep green, the document's
    // name, its reference and when it was made on the other side, a thin bright line under it.
    ctx.fillStyle = PDF_COLORS.deep; ctx.fillRect(0, 0, PDF_W, 58);
    ctx.fillStyle = PDF_COLORS.accent; ctx.fillRect(0, 58, PDF_W, 2.2);
    ctx.direction = 'ltr'; ctx.textAlign = 'left';
    ctx.font = `800 21px Manrope, ${PDF_FONT}`; ctx.fillStyle = '#FFFFFF';
    const mw = ctx.measureText('ricotta').width, markX = rtl ? PDF_W - PDF_M - mw - 7 : PDF_M;
    ctx.fillText('ricotta', markX, 30);
    ctx.fillStyle = PDF_COLORS.accent; ctx.beginPath(); ctx.arc(markX + mw + 4, 27, 2.6, 0, Math.PI * 2); ctx.fill();
    text(t('fileCompany'), PDF_M, 45, {size:7.5, weight:600, color:'#BFE3CF'});
    text(doc.title, PDF_W - PDF_M, 24, {size:9.5, weight:700, color:'#FFFFFF', align:'end'});
    text(`${doc.ref || ''}${doc.ref ? '  ·  ' : ''}${doc.stamp || ''}`, PDF_W - PDF_M, 39, {size:7.5, color:'#BFE3CF', align:'end'});
    y = 60 + 30;
  };
  const room = need=>{ if(y + need > PDF_H - PDF_M - 26){ newPage(); return true; } return false; };
  newPage();
  // Title, the line under it, and who it is for.
  doc.ref = doc.ref || fileRef();
  text(doc.title, PDF_M, y + 8, {size:22, weight:800, color:PDF_COLORS.deep}); y += 24;
  if(doc.subtitle){ for(const l of wrap(doc.subtitle, PDF_W - 2 * PDF_M, 10.5)){ text(l, PDF_M, y + 6, {size:10.5, color:PDF_COLORS.soft}); y += 15; } }
  y += 12;
  // Key figures: white tiles with a thin rule and a green bar, the figure large.
  if(doc.info?.length){
    const n = Math.min(4, doc.info.length), gap = 10, w = (PDF_W - 2 * PDF_M - gap * (n - 1)) / n;
    doc.info.slice(0, 4).forEach(([label, value], i)=>{
      const x = PDF_M + i * (w + gap), bx = rtl ? PDF_W - x - w : x;
      ctx.fillStyle = PDF_COLORS.tile; ctx.strokeStyle = PDF_COLORS.tileLine; ctx.lineWidth = .8;
      pdfRound(ctx, bx, y, w, 50, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = PDF_COLORS.green; ctx.fillRect(rtl ? bx + w - 3 : bx, y + 10, 3, 30);
      text(String(label).toUpperCase(), x + 12, y + 17, {size:7, weight:700, color:PDF_COLORS.soft});
      text(wrap(value, w - 24, 15, 800)[0], x + 12, y + 38, {size:15, weight:800, color:PDF_COLORS.deep});
    });
    y += 66;
  }
  for(const section of doc.sections){
    // A bar chart: one row per label, the bar to scale with the largest value, the value at the end.
    if(section.bars){
      const width = PDF_W - 2 * PDF_M, labelW = width * .34, valueW = width * .2, barW = width - labelW - valueW - 16;
      const max = Math.max(1, ...section.bars.map(b=>Number(b.value) || 0));
      if(section.heading){
        room(60);
        ctx.fillStyle = PDF_COLORS.accent; ctx.fillRect(rtl ? PDF_W - PDF_M - 3 : PDF_M, y + 2, 3, 13);
        text(section.heading, PDF_M + 10, y + 13, {size:12.5, weight:800, color:PDF_COLORS.deep}); y += 24;
      }
      section.bars.forEach(b=>{
        room(20);
        text(wrap(b.label, labelW - 8, 9, 600)[0], PDF_M, y + 12, {size:9, weight:600, color:PDF_COLORS.ink});
        const w = Math.max(2, (Number(b.value) || 0) / max * barW), bx = PDF_M + labelW;
        ctx.fillStyle = PDF_COLORS.band; pdfRound(ctx, rtl ? PDF_W - bx - barW : bx, y + 4, barW, 11, 3); ctx.fill();
        ctx.fillStyle = PDF_COLORS.green; pdfRound(ctx, rtl ? PDF_W - bx - w : bx, y + 4, w, 11, 3); ctx.fill();
        text(b.display ?? String(b.value), PDF_W - PDF_M, y + 12, {size:9, weight:700, color:PDF_COLORS.deep, align:'end'});
        y += 18;
      });
      y += 14;
      continue;
    }
    const cols = section.columns, width = PDF_W - 2 * PDF_M;
    const total = cols.reduce((n, c)=>n + c.w, 0);
    const xs = []; let acc = PDF_M;
    cols.forEach(c=>{ xs.push(acc); acc += c.w / total * width; });
    const colW = i=>cols[i].w / total * width;
    const headRow = ()=>{
      ctx.fillStyle = PDF_COLORS.head; pdfRound(ctx, PDF_M, y, width, 22, 5); ctx.fill();
      cols.forEach((c, i)=>text(c.label, c.align === 'end' ? xs[i] + colW(i) - 8 : xs[i] + 8, y + 14.5, {size:8.5, weight:700, color:'#FFFFFF', align:c.align}));
      y += 22;
    };
    if(section.heading){
      room(60);
      ctx.fillStyle = PDF_COLORS.accent; ctx.fillRect(rtl ? PDF_W - PDF_M - 3 : PDF_M, y + 2, 3, 13);
      text(section.heading, PDF_M + 10, y + 13, {size:12.5, weight:800, color:PDF_COLORS.deep}); y += 24;
    }
    room(50); headRow();
    section.rows.forEach((row, r)=>{
      if(row.group){
        if(room(44)) headRow();
        ctx.fillStyle = PDF_COLORS.total; ctx.fillRect(PDF_M, y, width, 20);
        text(row.group, PDF_M + 8, y + 13.5, {size:9, weight:700, color:PDF_COLORS.deep});
        y += 20; return;
      }
      const lines = row.map((v, i)=>wrap(v, colW(i) - 16, 9.5, cols[i].bold ? 700 : 400));
      const h = Math.max(...lines.map(l=>l.length)) * 12.5 + 9;
      if(room(h)) headRow();
      if(r % 2 === 1){ ctx.fillStyle = PDF_COLORS.band; ctx.fillRect(PDF_M, y, width, h); }
      // Each cell draws only inside its own column, so nothing can run over the next one.
      lines.forEach((l, i)=>{
        ctx.save(); ctx.beginPath(); ctx.rect(X(xs[i]) - (rtl ? colW(i) : 0), y, colW(i), h); ctx.clip();
        l.forEach((part, k)=>text(part, cols[i].align === 'end' ? xs[i] + colW(i) - 8 : xs[i] + 8, y + 13.5 + k * 12.5,
          {size:9.5, weight:cols[i].bold ? 700 : 400, color:cols[i].bold ? PDF_COLORS.deep : PDF_COLORS.ink, align:cols[i].align}));
        ctx.restore();
      });
      ctx.fillStyle = PDF_COLORS.line; ctx.fillRect(PDF_M, y + h - .6, width, .6);
      y += h;
    });
    if(section.totals){
      room(24);
      ctx.fillStyle = PDF_COLORS.total; ctx.fillRect(PDF_M, y, width, 22);
      ctx.fillStyle = PDF_COLORS.deep; ctx.fillRect(PDF_M, y, width, 1.2);
      section.totals.forEach((v, i)=>text(v, cols[i].align === 'end' ? xs[i] + colW(i) - 8 : xs[i] + 8, y + 14.5, {size:9.5, weight:700, color:PDF_COLORS.deep, align:cols[i].align}));
      y += 22;
    }
    y += 18;
  }
  if(doc.note){
    const lines = wrap(doc.note, PDF_W - 2 * PDF_M - 24, 10, 600);
    room(lines.length * 14 + 20);
    ctx.fillStyle = PDF_COLORS.band; pdfRound(ctx, PDF_M, y, PDF_W - 2 * PDF_M, lines.length * 14 + 18, 8); ctx.fill();
    lines.forEach((l, k)=>text(l, PDF_M + 12, y + 18 + k * 14, {size:10, weight:600, color:PDF_COLORS.deep}));
    y += lines.length * 14 + 30;
  }
  // Sign-off: lines to sign and date, for the ones that are checked and kept on paper.
  if(doc.signoff){
    room(70);
    const w = (PDF_W - 2 * PDF_M - 30) / 2;
    [t('fileCheckedBy'), t('fileApprovedBy')].forEach((label, i)=>{
      const x = PDF_M + i * (w + 30);
      ctx.fillStyle = PDF_COLORS.ink; ctx.fillRect(rtl ? PDF_W - x - w : x, y + 34, w, .7);
      text(label, x, y + 47, {size:8, weight:600, color:PDF_COLORS.soft});
      text(t('fileDateLine'), x + w, y + 47, {size:8, color:PDF_COLORS.soft, align:'end'});
    });
    y += 60;
  }
  // The footer on every page: a rule, the company and "internal document", the reference, the page.
  pages.forEach((c, i)=>{
    ctx = c.getContext('2d');
    ctx.fillStyle = PDF_COLORS.line; ctx.fillRect(PDF_M, PDF_H - PDF_M + 2, PDF_W - 2 * PDF_M, .7);
    text(`${t('fileCompany')}  ·  ${t('fileInternal')}`, PDF_M, PDF_H - PDF_M + 16, {size:7.5, color:PDF_COLORS.soft});
    text(doc.ref, PDF_W / 2, PDF_H - PDF_M + 16, {size:7.5, color:PDF_COLORS.soft, align:'center'});
    text(t('pdfPage')(i + 1, pages.length), PDF_W - PDF_M, PDF_H - PDF_M + 16, {size:7.5, weight:600, color:PDF_COLORS.ink, align:'end'});
  });
  // One page at a time, each canvas freed as soon as it is a JPEG (a page is about 8 MB as pixels).
  const jpegs = [];
  for(const c of pages){
    const blob = await new Promise(res=>c.toBlob(b=>res(b), 'image/jpeg', .9));
    jpegs.push(new Uint8Array(await blob.arrayBuffer()));
    c.width = c.height = 0;
  }
  pages.length = 0;
  return new Blob([pdfFile(jpegs, doc.title)], {type:'application/pdf'});
}
function pdfRound(ctx, x, y, w, h, r){
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
/* A PDF with one full-page JPEG per page. The title is written as UTF-16, so any language works. */
function pdfFile(jpegs, title){
  const enc = new TextEncoder(), chunks = [], offsets = [];
  let size = 0;
  const push = part=>{ const b = typeof part === 'string' ? enc.encode(part) : part; chunks.push(b); size += b.length; };
  const obj = (n, body)=>{ offsets[n] = size; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };
  const utf16 = s=>'<FEFF' + [...String(s)].map(ch=>{ const c = ch.codePointAt(0); if(c < 0x10000) return c.toString(16).padStart(4, '0'); const v = c - 0x10000; return ((v >> 10) + 0xD800).toString(16) + ((v & 0x3FF) + 0xDC00).toString(16); }).join('').toUpperCase() + '>';
  const kids = jpegs.map((_, i)=>`${4 + i * 3} 0 R`).join(' ');
  push('%PDF-1.4\n%âãÏÓ\n');
  obj(1, ()=>push('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, ()=>push(`<< /Type /Pages /Kids [${kids}] /Count ${jpegs.length} >>`));
  obj(3, ()=>push(`<< /Title ${utf16(title)} /Producer (Ricotta Orders) /Creator (Ricotta Orders) >>`));
  jpegs.forEach((jpg, i)=>{
    const page = 4 + i * 3, image = page + 1, content = page + 2;
    const w = Math.round(PDF_W * PDF_SCALE), h = Math.round(PDF_H * PDF_SCALE);
    const draw = `q ${PDF_W} 0 0 ${PDF_H} 0 0 cm /Im0 Do Q`;
    obj(page, ()=>push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_W} ${PDF_H}] /Resources << /XObject << /Im0 ${image} 0 R >> >> /Contents ${content} 0 R >>`));
    obj(image, ()=>{ push(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); push(jpg); push('\nendstream'); });
    obj(content, ()=>push(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
  });
  const count = 4 + jpegs.length * 3, xref = size;
  push(`xref\n0 ${count}\n0000000000 65535 f \n` + offsets.slice(1).map(o=>String(o).padStart(10, '0') + ' 00000 n \n').join(''));
  push(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(size);
  let at = 0;
  for(const c of chunks){ out.set(c, at); at += c.length; }
  return out;
}

/* ---------- What the files hold ---------- */
const fileStamp = (at = new Date())=>formatIraqDateTime(at, {year:'numeric', month:'short', day:'numeric', hour:'numeric', minute:'2-digit'});
const fileDay = (at = new Date())=>erbilDate(at.toISOString());
const safeFileName = s=>String(s || '').replace(/[\\/:*?"<>|\u0000-\u001F]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Ricotta';
/* This month's orders per item and per supplier: from the server (the exports role), or worked out from
   the orders on this phone when it is offline. */
async function catalogReport(){
  const r = await api('reports/catalog');
  if(r.ok && r.data) return r.data;
  const items = {}, suppliers = {};
  for(const o of thisMonthOrders()) for(const e of o.entries || []){
    if(e.supplierId){ const s = suppliers[e.supplierId] ||= {orders:0, lines:0, last:null, ids:new Set()}; s.ids.add(o.id); s.lines += (e.items || []).length; if(!s.last || o.date > s.last) s.last = o.date; s.orders = s.ids.size; }
    for(const it of e.items || []){ const x = items[it.itemId] ||= {orders:0, qty:0, last:null, ids:new Set()}; x.ids.add(o.id); x.qty += Number(it.qty) || 0; if(!x.last || o.date > x.last) x.last = o.date; x.orders = x.ids.size; }
  }
  return {items, suppliers, lastOrdered:{}};
}
const shortDate = iso=>iso ? formatIraqDateTime(iso, {day:'numeric', month:'short'}) : '';
const roundQty = q=>Math.round((Number(q) || 0) * 1000) / 1000;
function itemsTable(rep){
  const rows = [...state.items].sort((a, b)=>{
    const sa = a.supplierId ? supplierName(a.supplierId) : '￿', sb = b.supplierId ? supplierName(b.supplierId) : '￿';
    return sa.localeCompare(sb) || String(a.name).localeCompare(String(b.name));
  });
  return rows.map(i=>{
    const m = rep.items?.[i.id] || {}, last = m.last || rep.lastOrdered?.[i.id] || i.lastOrderedAt;
    return {item:i, cells:[i.name, i.supplierId ? supplierName(i.supplierId) : t('noSupplier'), unitLabel(i.unit), i.available === false ? t('fileNo') : t('fileYes'),
      Number(m.orders || 0), roundQty(m.qty), shortDate(last), (i.aliases || []).join(', '), i.note || '']};
  });
}
function suppliersTable(rep){
  return sortedByName(state.suppliers).map(s=>{
    const m = rep.suppliers?.[s.id] || {}, r = s.reminder;
    const days = r && r.enabled ? (reminderDays(r).length === 7 ? t('everyDay') : DAY_ORDER.filter(d=>reminderDays(r).includes(d)).map(d=>t('daysShort')[d]).join(', ')) : '';
    return {supplier:s, cells:[s.name, s.phone || '', state.items.filter(i=>i.supplierId === s.id).length, r && r.enabled ? formatStoredIraqTime(r.time) : '', days, Number(m.orders || 0), Number(m.lines || 0), shortDate(m.last)]};
  });
}
async function exportCatalog(kind, format){
  const at = new Date(), rep = await catalogReport();
  const month = monthName();
  if(kind === 'items'){
    const table = itemsTable(rep);
    const title = t('fileItemsTitle'), subtitle = t('fileItemsSub')(state.items.length, month, fileStamp(at));
    if(format === 'excel'){
      const columns = [{label:t('fileItem'), width:34}, {label:t('supplier'), width:24}, {label:t('unit'), width:12}, {label:t('fileAvailable'), width:11},
        {label:t('fileOrdersMonth'), width:15, type:'number'}, {label:t('fileQtyMonth'), width:15, type:'number'}, {label:t('fileLastOrdered'), width:15}, {label:t('searchAliases'), width:30}, {label:t('itemNoteLabel'), width:28}];
      return deliverExcel(brandedWorkbook({title, subtitle, at, sheets:[{name:title, columns, rows:table.map(r=>r.cells)}]}), `${t('fileItemsTitle')} ${fileDay(at)}`);
    }
    // The PDF groups the items under their supplier.
    const rows = [];
    let group = null;
    for(const r of table){
      const g = r.cells[1];
      if(g !== group){ rows.push({group:g}); group = g; }
      rows.push([r.cells[0], r.cells[2], r.cells[3], String(r.cells[4] || '·'), r.cells[5] ? String(r.cells[5]) : '·', r.cells[6]]);
    }
    return deliverPdf({title, subtitle, stamp:fileStamp(at), info:[[t('items'), String(state.items.length)], [t('suppliers'), String(state.suppliers.length)], [t('fileOrderedMonth'), String(table.filter(r=>r.cells[4]).length)], [t('fileUnavailable'), String(state.items.filter(i=>i.available === false).length)]],
      sections:[{columns:[{label:t('fileItem'), w:34, bold:true}, {label:t('unit'), w:11}, {label:t('fileAvailable'), w:11}, {label:t('fileOrdersMonth'), w:13, align:'end'}, {label:t('fileQtyMonth'), w:13, align:'end'}, {label:t('fileLastOrdered'), w:14}], rows}]},
      `${t('fileItemsTitle')} ${fileDay(at)}`);
  }
  const table = suppliersTable(rep);
  const title = t('fileSuppliersTitle'), subtitle = t('fileSuppliersSub')(state.suppliers.length, month, fileStamp(at));
  const sum = i=>table.reduce((n, r)=>n + (Number(r.cells[i]) || 0), 0);
  if(format === 'excel'){
    const columns = [{label:t('supplier'), width:28}, {label:t('phone'), width:18}, {label:t('items'), width:9, type:'number'}, {label:t('fileReminder'), width:12}, {label:t('reminderDaysLabel'), width:26},
      {label:t('fileOrdersMonth'), width:15, type:'number'}, {label:t('fileLinesMonth'), width:15, type:'number'}, {label:t('fileLastOrder'), width:14}];
    return deliverExcel(brandedWorkbook({title, subtitle, at, sheets:[{name:title, columns, rows:table.map(r=>r.cells), totals:[t('fileTotal'), '', sum(2), '', '', sum(5), sum(6), '']}]}), `${t('fileSuppliersTitle')} ${fileDay(at)}`);
  }
  return deliverPdf({title, subtitle, stamp:fileStamp(at), info:[[t('suppliers'), String(state.suppliers.length)], [t('items'), String(state.items.length)], [t('fileOrdersMonth'), String(sum(5))], [t('fileLinesMonth'), String(sum(6))]],
    sections:[{columns:[{label:t('supplier'), w:26, bold:true}, {label:t('phone'), w:18}, {label:t('items'), w:8, align:'end'}, {label:t('fileReminder'), w:16}, {label:t('fileOrdersMonth'), w:12, align:'end'}, {label:t('fileLastOrder'), w:13}],
      rows:table.map(r=>[r.cells[0], r.cells[1] || '·', String(r.cells[2]), [r.cells[3], r.cells[4]].filter(Boolean).join(' · ') || '·', String(r.cells[5]), r.cells[7] || '·']),
      totals:[t('fileTotal'), '', String(sum(2)), '', String(sum(5)), '']}]}, `${t('fileSuppliersTitle')} ${fileDay(at)}`);
}
/* One supplier's order sheet (Send to suppliers, PDF): what to prepare, with quantities in bold. */
/* Send as PDF (Rozh, 2026-12-24). The Mac app copies the file, opens the supplier's chat in WhatsApp and pastes it
   there; the person presses send. A phone gets its share sheet with the file. A page in a browser may not copy a
   file, so there the PDF is saved and the chat opens beside it. Gives back false when nothing was sent. */
async function sendOrderPdf(entry, supplier){
  const mac = window.RICOTTA_SEND_PDF === true && window.webkit?.messageHandlers?.ricotta, phone = supplier?.phone ? waNumber(supplier.phone) : '';
  if(mac && phone){
    let made = null;
    await orderSheetPdf(entry, supplier, (blob, name)=>{ made = {blob, name}; });
    const url = await new Promise((ok, no)=>{ const r = new FileReader(); r.onload = ()=>ok(String(r.result)); r.onerror = ()=>no(r.error); r.readAsDataURL(made.blob); });
    const said = new Promise(ok=>{ const on = e=>{ if(/^pdf-(pasted|copied|failed)$/.test(e.detail)){ removeEventListener('ricotta-mac', on); clearTimeout(late); ok(e.detail); } }, late = setTimeout(()=>{ removeEventListener('ricotta-mac', on); ok('pdf-copied'); }, 12000); addEventListener('ricotta-mac', on); });
    mac.postMessage({kind:'send-pdf', name:made.name, phone, pdf:url.split(',')[1]});
    const word = await said;
    if(word === 'pdf-failed') throw Error('WhatsApp did not open');
    toast(t(word === 'pdf-pasted' ? 'sqPdfPasted' : 'sqPdfCopied'), {ms:6000});
    return true;
  }
  const computer = phone && !waOpensApp() && !matchMedia('(pointer: coarse)').matches;
  // Opened in the tap itself: a browser blocks a window that opens later.
  if(computer) window.open('https://wa.me/' + phone, '_blank', 'noopener');
  const ok = await orderSheetPdf(entry, supplier);
  if(ok && computer) toast(t('sqPdfSaved'), {ms:6000});
  return ok;
}
async function orderSheetPdf(entry, supplier, hand = null){
  const at = new Date();
  const name = supplier?.name || t('noSupplier');
  const noteOf = id=>(state.items.find(x=>x.id === id) || {}).note || '';
  const rows = sortedSupplierItems(entry.items).map((item, n)=>[String(n + 1), item.name + (noteOf(item.itemId) ? ` (${noteOf(item.itemId)})` : ''), `${item.qty}`, unitLabel(item.unit)]);
  return deliverPdf({title:t('fileOrderTitle'), subtitle:t('fileOrderSub')(name), stamp:fileStamp(at),
    info:[[t('supplier'), name], [t('phone'), supplier?.phone || '·'], [t('fileDate'), formatIraqDateTime(at, {day:'numeric', month:'short', year:'numeric'})], [t('items'), String(entry.items.length)]],
    sections:[{columns:[{label:'#', w:6}, {label:t('fileItem'), w:56}, {label:t('fileQty'), w:16, align:'end', bold:true}, {label:t('unit'), w:22}], rows}],
    note:t('fileOrderNote')}, `${safeFileName(name)} ${fileDay(at)}`, hand);
}
/* This month's orders (History, the report card): every line in Excel, or the month's report as a PDF. */
async function exportMonth(format){
  const at = new Date(), d = reportData(), month = monthName();
  const orders = [...thisMonthOrders()].sort((a, b)=>Date.parse(a.date) - Date.parse(b.date));
  const title = t('fileMonthTitle')(month), subtitle = t('fileMonthSub')(d.orders, d.days, fileStamp(at));
  if(format === 'excel'){
    const rows = [];
    orders.forEach(h=>(h.entries || []).forEach(e=>(e.items || []).forEach(it=>rows.push([erbilDate(h.date), formatIraqDateTime(h.date, {hour:'numeric', minute:'2-digit'}),
      accountLabel(h.by) || '', e.supplierId ? supplierName(e.supplierId) : (e.supplierName || t('noSupplier')), it.name, Number(it.qty), unitLabel(it.unit)]))));
    const summary = [[t('reportOrders'), d.orders], [t('reportDays'), d.days], [t('reportLines'), d.lines], [t('reportGrade'), d.grade],
      ...d.top.map((x, i)=>[i ? '' : t('reportTop'), `${x.name} · ${t('reportTimes')(x.times)}`]), ...(d.busiest >= 0 ? [[t('reportBusiest'), weekdayName(d.busiest)]] : []),
      [t('reportWho'), Object.entries(d.who || {}).map(([k, n])=>[whoLabel(k), n]).filter(([name, n])=>n > 0 && name).sort((a, b)=>b[1] - a[1]).map(([name, n])=>`${name} ${n}`).join(' · ') || '0']];
    return deliverExcel(brandedWorkbook({title, subtitle, at, sheets:[
      {name:t('fileOrdersSheet'), columns:[{label:t('fileDate'), width:12}, {label:t('fileTime'), width:8}, {label:t('fileSentBy'), width:10}, {label:t('supplier'), width:24}, {label:t('fileItem'), width:30}, {label:t('fileQty'), width:10, type:'number'}, {label:t('unit'), width:12}], rows},
      {name:t('fileSummarySheet'), title:t('fileSummarySheet'), columns:[{label:t('fileWhat'), width:24}, {label:t('fileValue'), width:44}], rows:summary.map(([a, b])=>[a, typeof b === 'number' ? b : String(b)])},
    ]}), `${t('fileMonthFile')} ${fileDay(at).slice(0, 7)}`);
  }
  const rows = orders.flatMap(h=>[{group:`${formatIraqDateTime(h.date, {weekday:'short', day:'numeric', month:'short', hour:'numeric', minute:'2-digit'})} · ${accountLabel(h.by) || ''}`},
    ...(h.entries || []).flatMap(e=>(e.items || []).map(it=>[e.supplierId ? supplierName(e.supplierId) : (e.supplierName || t('noSupplier')), it.name, String(it.qty), unitLabel(it.unit)]))]);
  return deliverPdf({title, subtitle, stamp:fileStamp(at),
    info:[[t('reportOrders'), String(d.orders)], [t('reportDays'), `${d.days} / ${d.elapsed}`], [t('reportLines'), String(d.lines)], [t('reportGrade'), d.grade]],
    sections:[...(d.top.length ? [{heading:t('reportTop'), columns:[{label:t('fileItem'), w:60, bold:true}, {label:t('fileTimes'), w:20, align:'end'}], rows:d.top.map(x=>[x.name, String(x.times)])}] : []),
      {heading:t('fileOrdersSheet'), columns:[{label:t('supplier'), w:30}, {label:t('fileItem'), w:40, bold:true}, {label:t('fileQty'), w:12, align:'end'}, {label:t('unit'), w:18}], rows}]},
    `${t('fileMonthFile')} ${fileDay(at).slice(0, 7)}`);
}
/* ---------- Ricotta Restaurant's invoices (Rico's Invoices skill) ---------- */
const invNum = n=>Number(n || 0).toLocaleString('en-US', {maximumFractionDigits:2});
const invMoney = (n, cur)=>`${invNum(n)} ${cur}`;
/* A month's invoices, every supplier (or one): supplier totals, every receipt with its lines, the item
   prices (last price and its unit, times bought, cheapest and dearest in that unit) and, in the PDF,
   charts of spending per supplier and per week. */
async function exportInvoices(month, supplier, format){
  const r = await api(`rr-invoices?month=${encodeURIComponent(month)}${supplier ? '&supplier=' + encodeURIComponent(supplier) : ''}`);
  if(!r.ok || !Array.isArray(r.data?.invoices)){ toast(t('loadFailed'), 'error'); return false; }
  const rows = r.data.invoices, at = new Date();
  // Ricotta Restaurant could not be read: never shown as "no invoices".
  if(r.data.unavailable){ toast(t('invUnavailable'), 'error'); return false; }
  if(!rows.length){ toast(t('invNone'), 'warn'); return false; }
  if(r.data.partial) toast(t('invPartial'), 'warn');
  else if(r.data.asOf) toast(t('invAsOf')(formatIraqDateTime(r.data.asOf, {day:'numeric', month:'short', hour:'numeric', minute:'2-digit'})), 'warn');
  const monthLabel = invMonthName(month);
  const title = supplier ? t('invCardSupplier')(supplier, monthLabel) : t('invCardTitle')(monthLabel);
  const sup = new Map(), tot = {IQD:0, USD:0, unpaid:0};
  rows.forEach(x=>{ const c = x.currency === 'USD' ? 'USD' : 'IQD'; tot[c] += Number(x.total) || 0; if(!x.paid) tot.unpaid++;
    const s = sup.get(x.supplier_name) || {name:x.supplier_name || t('noSupplier'), n:0, IQD:0, USD:0, delivery:0}; s.n++; s[c] += Number(x.total) || 0; s.delivery += Number(x.delivery_fee) || 0; sup.set(x.supplier_name, s); });
  const suppliers = [...sup.values()].sort((a, b)=>b.IQD - a.IQD || b.USD - a.USD);
  // Items: newest invoice first, so the first line seen of an item is its last price.
  const newest = [...rows].sort((a, b)=>String(b.entry_date).localeCompare(String(a.entry_date)) || String(b.invoice_number).localeCompare(String(a.invoice_number), undefined, {numeric:true}));
  const items = new Map();
  newest.forEach(x=>(x.lines || []).forEach(l=>{
    if(!l.item || !(Number(l.unit_cost) > 0)) return;
    const cur = x.currency === 'USD' ? 'USD' : 'IQD', it = items.get(l.item);
    if(!it) items.set(l.item, {item:l.item, unit:l.unit, cur, last:Number(l.unit_cost), day:x.entry_date, supplier:x.supplier_name, times:1, lo:Number(l.unit_cost), hi:Number(l.unit_cost)});
    else { it.times++; if(l.unit === it.unit && cur === it.cur){ it.lo = Math.min(it.lo, Number(l.unit_cost)); it.hi = Math.max(it.hi, Number(l.unit_cost)); } }
  }));
  const itemList = [...items.values()].sort((a, b)=>a.item.localeCompare(b.item));
  const byDate = [...rows].sort((a, b)=>String(a.entry_date).localeCompare(String(b.entry_date)) || String(a.invoice_number).localeCompare(String(b.invoice_number), undefined, {numeric:true}));
  const subtitle = t('invFileSub')(rows.length, fileStamp(at));
  const file = `${t('invFileName')} ${month}${supplier ? ' ' + supplier : ''}`;
  if(format === 'excel'){
    // Each receipt starts with a bold row (date, supplier, invoice number and total), its lines under it.
    const lineRows = [];
    byDate.forEach(x=>{
      lineRows.push({group:`${invDay(x.entry_date)} · ${x.supplier_name} · #${x.invoice_number} · ${invMoney(x.total, x.currency)}${x.paid ? '' : ' · ' + t('invUnpaid')}`});
      (x.lines || []).forEach(l=>lineRows.push([x.entry_date, x.invoice_number, x.supplier_name, l.item, Number(l.qty) || 0, l.unit || '', Number(l.unit_cost) || 0, Number(l.line_total) || 0, x.currency, x.paid ? t('invPaid') : t('invUnpaid')]));
    });
    return deliverExcel(brandedWorkbook({title, subtitle, at, sheets:[
      {name:t('invSheetSuppliers'), columns:[{label:t('supplier'), width:30}, {label:t('invReceipts'), width:10, type:'number'}, {label:'IQD', width:16, type:'number'}, {label:'USD', width:12, type:'number'}, {label:t('invDelivery'), width:12, type:'number'}],
        rows:suppliers.map(s=>[s.name, s.n, Math.round(s.IQD), Math.round(s.USD * 100) / 100, Math.round(s.delivery)]), totals:[t('invTotal'), rows.length, Math.round(tot.IQD), Math.round(tot.USD * 100) / 100, '']},
      {name:t('invSheetLines'), title:t('invSheetLines'), columns:[{label:t('fileDate'), width:12}, {label:t('invInvoice'), width:12}, {label:t('supplier'), width:24}, {label:t('fileItem'), width:30}, {label:t('fileQty'), width:9, type:'number'}, {label:t('unit'), width:10}, {label:t('invUnitPrice'), width:13, type:'number'}, {label:t('invLineTotal'), width:14, type:'number'}, {label:t('invCurrency'), width:8}, {label:t('invPaidCol'), width:10}], rows:lineRows},
      {name:t('invSheetPrices'), title:t('invSheetPrices'), columns:[{label:t('fileItem'), width:32}, {label:t('invLastPrice'), width:13, type:'number'}, {label:t('invPer'), width:10}, {label:t('invCurrency'), width:8}, {label:t('invWhen'), width:12}, {label:t('supplier'), width:24}, {label:t('invTimesCol'), width:8, type:'number'}, {label:t('invLow'), width:12, type:'number'}, {label:t('invHigh'), width:12, type:'number'}],
        rows:itemList.map(i=>[i.item, i.last, i.unit || '', i.cur, i.day, i.supplier, i.times, i.lo, i.hi])},
    ]}), file);
  }
  // Spending per week of the month (1 to 7, 8 to 14...), in IQD.
  const weeks = [0, 0, 0, 0, 0];
  rows.forEach(x=>{ if(x.currency !== 'USD') weeks[Math.min(4, Math.floor((Number(String(x.entry_date).slice(8, 10)) - 1) / 7))] += Number(x.total) || 0; });
  return deliverPdf({title, subtitle, stamp:fileStamp(at),
    info:[[t('invReceipts'), String(rows.length)], ['IQD', invNum(Math.round(tot.IQD))], ['USD', invNum(Math.round(tot.USD * 100) / 100)], [t('invUnpaid'), String(tot.unpaid)]],
    sections:[
      ...(suppliers.some(s=>s.IQD > 0) ? [{heading:t('invChartSuppliers'), bars:suppliers.filter(s=>s.IQD > 0).slice(0, 12).map(s=>({label:s.name, value:s.IQD, display:invMoney(Math.round(s.IQD), 'IQD')}))}] : []),
      ...(weeks.some(Boolean) ? [{heading:t('invChartWeeks'), bars:weeks.map((v, i)=>({label:t('invWeekN')(i * 7 + 1, Math.min(i * 7 + 7, 31)), value:v, display:invMoney(Math.round(v), 'IQD')})).filter(b=>b.value > 0)}] : []),
      {heading:t('invSheetSuppliers'), columns:[{label:t('supplier'), w:44, bold:true}, {label:t('invReceipts'), w:14, align:'end'}, {label:'IQD', w:24, align:'end'}, {label:'USD', w:18, align:'end'}],
        rows:suppliers.map(s=>[s.name, String(s.n), invNum(Math.round(s.IQD)), s.USD ? invNum(Math.round(s.USD * 100) / 100) : '·']), totals:[t('invTotal'), String(rows.length), invNum(Math.round(tot.IQD)), tot.USD ? invNum(Math.round(tot.USD * 100) / 100) : '·']},
      {heading:t('invSheetPrices'), columns:[{label:t('fileItem'), w:38, bold:true}, {label:t('invLastPrice'), w:22, align:'end'}, {label:t('invWhen'), w:14}, {label:t('invTimesCol'), w:10, align:'end'}, {label:t('invRange'), w:22, align:'end'}],
        rows:itemList.map(i=>[i.item, `${invMoney(i.last, i.cur)} / ${i.unit || ''}`, invDay(i.day), String(i.times), i.lo === i.hi ? '·' : t('invRangeVal')(invNum(i.lo), invNum(i.hi))])},
      {heading:t('invSheetLines'), columns:[{label:t('fileItem'), w:40, bold:true}, {label:t('fileQty'), w:16, align:'end'}, {label:t('invUnitPrice'), w:20, align:'end'}, {label:t('invLineTotal'), w:24, align:'end'}],
        rows:byDate.flatMap(x=>[{group:`${invDay(x.entry_date)} · ${x.supplier_name} · #${x.invoice_number} · ${invMoney(x.total, x.currency)}${x.paid ? '' : ' · ' + t('invUnpaid')}`},
          ...(x.lines || []).map(l=>[l.item, `${invNum(l.qty)} ${l.unit || ''}`, invNum(l.unit_cost), invNum(l.line_total)])])},
    ]}, file);
}
/* Rico's invoice research (rico-research.ts) as Excel or PDF: the receipts (each one bold, its lines
   under it), the items asked about added up, and the suppliers. */
async function exportResearch(res, format){
  const at = new Date(), receipts = res.receipts || [], asked = (res.items_asked || []).length > 0;
  const range = ricoResearchRange(res.from, res.to), who = (res.suppliers_asked || []).join(', ');
  const title = who ? t('rsFileTitleFor')(who) : t('rsTitle');
  const subtitle = [range, (res.items_asked || []).join(', '), t('ricoReceiptsN')(receipts.length), fileStamp(at)].filter(Boolean).join(' · ');
  const file = `${t('rsTitle')} ${res.from || ''}${res.to && res.to !== res.from ? ' ' + res.to : ''}${who ? ' ' + who : ''}`;
  const tot = res.totals || {};
  const head = r=>`${invDay(r.date)} · ${r.supplier} · #${r.invoice} · ${invMoney(r.total, r.currency)}${r.paid ? '' : ' · ' + t('invUnpaid')}`;
  if(format === 'excel'){
    const lineRows = receipts.flatMap(r=>[{group:head(r)}, ...r.lines.map(l=>[r.date, r.invoice, r.supplier, l.item, Number(l.qty) || 0, l.unit || '', Number(l.unit_cost) || 0, Number(l.line_total) || 0, r.currency])]);
    const sheets = [
      {name:t('invReceipts'), title, columns:[{label:t('fileDate'), width:12}, {label:t('invInvoice'), width:12}, {label:t('supplier'), width:24}, {label:t('fileItem'), width:32}, {label:t('fileQty'), width:9, type:'number'}, {label:t('unit'), width:10}, {label:t('invUnitPrice'), width:13, type:'number'}, {label:t('invLineTotal'), width:14, type:'number'}, {label:t('invCurrency'), width:8}], rows:lineRows},
      ...(asked ? [{name:t('rsItems'), title:t('rsItems'), columns:[{label:t('fileItem'), width:32}, {label:t('fileQty'), width:10, type:'number'}, {label:t('unit'), width:10}, {label:t('invReceipts'), width:10, type:'number'}, {label:t('invLow'), width:12, type:'number'}, {label:t('invHigh'), width:12, type:'number'}, {label:t('invTotal'), width:14, type:'number'}, {label:t('invCurrency'), width:8}],
        rows:(res.items || []).map(i=>[i.item, i.qty, i.unit || '', i.receipts, i.low || 0, i.high || 0, i.spent, i.currency])}] : []),
      {name:t('invSheetSuppliers'), title:t('invSheetSuppliers'), columns:[{label:t('supplier'), width:30}, {label:t('invReceipts'), width:10, type:'number'}, {label:'IQD', width:16, type:'number'}, {label:'USD', width:12, type:'number'}],
        rows:(res.suppliers || []).map(x=>[x.name, x.receipts, x.IQD, x.USD]), totals:[t('invTotal'), tot.receipts || 0, tot.IQD || 0, tot.USD || 0]},
    ];
    return deliverExcel(brandedWorkbook({title, subtitle, at, sheets}), file);
  }
  return deliverPdf({title, subtitle, stamp:fileStamp(at),
    info:[[t('invReceipts'), String(receipts.length)], ['IQD', invNum(tot.IQD || 0)], ...(tot.USD ? [['USD', invNum(tot.USD)]] : []), ...(range ? [[t('invRange'), range]] : [])],
    sections:[
      ...(asked && (res.items || []).length ? [{heading:t('rsItems'), columns:[{label:t('fileItem'), w:40, bold:true}, {label:t('fileQty'), w:18, align:'end'}, {label:t('invReceipts'), w:14, align:'end'}, {label:t('invTotal'), w:28, align:'end'}],
        rows:res.items.map(i=>[i.item, `${invNum(i.qty)} ${i.unit || ''}`, String(i.receipts), invMoney(i.spent, i.currency)])}] : []),
      {heading:t('invReceipts'), columns:[{label:t('fileItem'), w:40, bold:true}, {label:t('fileQty'), w:16, align:'end'}, {label:t('invUnitPrice'), w:20, align:'end'}, {label:t('invLineTotal'), w:24, align:'end'}],
        rows:receipts.flatMap(r=>[{group:head(r)}, ...r.lines.map(l=>[l.item, `${invNum(l.qty)} ${l.unit || ''}`, invNum(l.unit_cost), invNum(l.line_total)])])},
      {heading:t('invSheetSuppliers'), columns:[{label:t('supplier'), w:44, bold:true}, {label:t('invReceipts'), w:14, align:'end'}, {label:'IQD', w:24, align:'end'}, {label:'USD', w:18, align:'end'}],
        rows:(res.suppliers || []).map(x=>[x.name, String(x.receipts), invNum(x.IQD), x.USD ? invNum(x.USD) : '·']), totals:[t('invTotal'), String(tot.receipts || 0), invNum(tot.IQD || 0), tot.USD ? invNum(tot.USD) : '·']},
    ]}, file);
}
/* Rico's last prices (price_lookup card) as Excel or PDF. */
async function exportPriceLookup(p, format){
  const at = new Date(), rows = Array.isArray(p.rows) ? p.rows : [];
  const title = p.storage && !p.query ? t('invPricesFor')(p.storage) : t('invPricesTitle');
  const subtitle = t('invPricesSub')((p.months || []).map(invMonthName).join(', '), fileStamp(at));
  const file = `${t('invPricesFile')} ${fileDay(at)}`;
  const found = r=>p.storage ? (r.source === 'moved' ? t('invMovedTo')(p.storage) : t('invByName')) : '';
  if(format === 'excel') return deliverExcel(brandedWorkbook({title, subtitle, at, sheets:[{name:t('invSheetPrices'),
    columns:[{label:t('fileItem'), width:32}, {label:t('invLastPrice'), width:13, type:'number'}, {label:t('invPer'), width:10}, {label:t('invCurrency'), width:8}, {label:t('invWhen'), width:12}, {label:t('supplier'), width:24}, {label:t('invTimesCol'), width:8, type:'number'}, ...(p.storage ? [{label:t('invFoundBy'), width:16}] : [])],
    rows:rows.map(r=>[r.item, Number(r.price) || 0, r.unit || '', r.currency, r.day, r.supplier, Number(r.times) || 0, ...(p.storage ? [found(r)] : [])])}]}), file);
  return deliverPdf({title, subtitle, stamp:fileStamp(at), info:[[t('items'), String(rows.length)], ...(p.storage ? [[t('invStorage'), p.storage]] : [])],
    sections:[{columns:[{label:t('fileItem'), w:40, bold:true}, {label:t('invLastPrice'), w:26, align:'end'}, {label:t('invWhen'), w:14}, {label:t('supplier'), w:20}],
      rows:rows.map(r=>[r.item + (p.storage ? ` (${found(r)})` : ''), `${invMoney(r.price, r.currency)} / ${r.unit || ''}`, invDay(r.day), `${r.supplier} · ${t('invTimes')(r.times)}`])}]}, file);
}
/* Rico's comparison of two periods (compare_periods): the totals, then every row he read, as Excel or PDF. */
async function exportRicoCompare(p, format){
  const at = new Date(), rows = Array.isArray(p.rows) ? p.rows : [], totals = Array.isArray(p.totals) ? p.totals : [];
  const title = ricoCmpTitle(p), older = ricoCmpRange(p.b), newer = ricoCmpRange(p.a);
  const subtitle = `${older} ${state.lang === 'en' ? '→' : '←'} ${newer} · ${fileStamp(at)}`;
  const file = `${t('ricoCmpFile')} ${fileDay(at)}`;
  const names = t('ricoCmpTotals') || {}, cur = x=>x.key === 'iqd' ? 'IQD' : x.key === 'usd' ? 'USD' : '';
  const change = r=>r.pct == null ? (Number(r.a) > 0 && !Number(r.b) ? t('ricoCmpNew') : '') : `${r.pct > 0 ? '+' : ''}${r.pct}%`;
  const unitOf = r=>r.unit || '';
  const all = [...totals.map(x=>({name:names[x.key] || x.key, unit:cur(x), a:x.a, b:x.b, pct:x.pct, total:true})), ...rows.map(r=>({...r, unit:unitOf(r)}))];
  if(format === 'excel') return deliverExcel(brandedWorkbook({title, subtitle, at, sheets:[{name:t('ricoCmpFile'),
    columns:[{label:t('ricoCmpName'), width:32}, {label:t('ricoCmpUnit'), width:12}, {label:older, width:16, type:'number'}, {label:newer, width:16, type:'number'}, {label:t('ricoCmpChange'), width:10}],
    rows:all.map(r=>[r.name, r.unit, Number(r.b) || 0, Number(r.a) || 0, change(r)])}]}), file);
  return deliverPdf({title, subtitle, stamp:fileStamp(at), info:[[t('ricoCmpEarlier'), older], [t('ricoCmpLater'), newer]],
    sections:[{columns:[{label:t('ricoCmpName'), w:40, bold:true}, {label:older, w:20, align:'end'}, {label:newer, w:20, align:'end'}, {label:t('ricoCmpChange'), w:20, align:'end'}],
      rows:all.map(r=>[r.name + (r.unit ? ` (${r.unit})` : ''), invNum(r.b), invNum(r.a), change(r)])}]}, file);
}
async function deliverExcel(bytes, name){
  const done = await deliverFile(new Blob([bytes], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), `${safeFileName(name)}.xlsx`);
  if(done) toast(t('fileExcelReady'));
  return done;
}
async function deliverPdf(doc, name, hand = null){
  const blob = await brandedPdf(doc);
  if(hand){ hand(blob, `${safeFileName(name)}.pdf`); return true; }
  const done = await deliverFile(blob, `${safeFileName(name)}.pdf`);
  if(done) toast(t('filePdfReady'));
  return done;
}

/* ---------- Choosing a file ---------- */
/* Manage, Export: the items or the suppliers, as Excel or PDF. */
function openExportSheet(kind){
  if(!canDo('exports')) return;
  const choice = (format, icon, title, hint)=>`<button type="button" class="export-choice" data-export-as="${format}"><span class="ad-tile ${format === 'excel' ? 'green' : 'red'}" aria-hidden="true">${icon}</span><span><b>${esc(title)}</b><small>${esc(hint)}</small></span><i class="sheet-chevron" aria-hidden="true"></i></button>`;
  const {el, close} = openKitchenSheet('export-sheet', `<div class="sel-title">${esc(t(kind === 'items' ? 'exportItemsTitle' : kind === 'suppliers' ? 'exportSuppliersTitle' : 'exportMonthTitle'))}</div>
    <p class="notif-sub">${esc(t(kind === 'month' ? 'exportMonthHint' : 'exportHint'))}</p>
    <div class="export-choices">${choice('excel', ICON_SHEET, t('exportExcel'), t('exportExcelHint'))}${choice('pdf', NAV_ICONS.record, t('exportPdf'), t('exportPdfHint'))}</div>`, t('exportBtn'));
  el.querySelectorAll('[data-export-as]').forEach(b=>b.onclick = async()=>{
    if(el.querySelector('.export-choice.is-busy')) return;
    b.classList.add('is-busy'); b.setAttribute('aria-busy', 'true');
    try{
      if(kind === 'month') await exportMonth(b.dataset.exportAs); else await exportCatalog(kind, b.dataset.exportAs);
      close();
    }catch(e){
      console.error('Export failed', e);
      b.classList.remove('is-busy'); b.removeAttribute('aria-busy');
      await showAlert(esc(t('exportFailed')));
    }
  });
}
