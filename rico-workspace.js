// Shift tools share the restaurant catalog and optimistic revisions across devices.
const shiftNames = {
  en:['Shift workspace','Where stock went','Plan prep','Count stock','Barcodes','Order times','Missing deliveries'],
  ar:['مساحة الوردية','تتبع المخزون','تخطيط التحضير','جرد المخزون','مسح الكرتون','مواعيد الطلب','المتابعات'],
  ku:['شوێنی کاری شەفت','بەدواداچوونی کۆگا','پلانی ئامادەکردن','ژماردنی کۆگا','سکانی کارتۆن','کاتی داواکردن','بەدواداچوون']
};
const shiftName = i=>(shiftNames[state.lang] || shiftNames.en)[i];
const shiftLabels={
  'Item':['کاڵا','المادة'],'Storage':['کۆگا','المخزن'],'Trace stock':['بەدواداچوونی کۆگا','تتبّع الرصيد'],
  'Dish':['خواردن','الطبق'],'Portions':['بەش','الحصص'],'Add to plan':['زیادکردن بۆ پلان','أضف إلى الخطة'],
  'Clear plan':['پاککردنەوەی پلان','امسح الخطة'],'Draft transfer from Main':['ڕەشنووسی گواستنەوە لە کۆگای سەرەکی','مسودة نقل من المخزن الرئيسي'],
  'Quantity in base units':['بڕ بە یەکەی بنەڕەتی','الكمية بالوحدة الأساسية'],'Dictate count':['بە دەنگ بژمێرە','أملِ العدد'],'Save physical count':['ژماردن پاشەکەوت بکە','احفظ العد الفعلي'],
  'Barcode':['بارکۆد','الباركود'],'Scan with camera':['سکان بە کامێرا','امسح بالكاميرا'],'Look up code':['گەڕان بە کۆد','ابحث عن الرمز'],
  'Package unit':['یەکەی پاکەت','وحدة العبوة'],'Base units per package':['یەکە لە هەر پاکەتێک','الوحدات الأساسية في العبوة'],'Link barcode':['بەستنەوەی بارکۆد','اربط الباركود'],
  'Supplier':['دابینکەر','المورّد'],'Cutoff · Baghdad':['کۆتا کات · بەغدا','آخر موعد · بغداد'],'Order days · Sun=0 … Sat=6':['ڕۆژەکانی داواکردن','أيام الطلب'],
  'Delivery lead days':['ڕۆژ تا گەیاندن','المدة حتى التسليم بالأيام'],'Save schedule':['خشتەکە پاشەکەوت بکە','احفظ الجدول'],
  'Order or invoice reference':['ژمارەی داواکاری یان پسوولە','مرجع الطلب أو الفاتورة'],'Missing quantity':['بڕی کەم','الكمية الناقصة'],'Unit':['یەکە','الوحدة'],
  'Due date':['بەرواری گەیاندن','تاريخ الاستحقاق'],'Assigned to':['بەرپرس','المسؤول'],'Snooze until tomorrow':['بۆ سبەی','ذكّرني غداً'],'Reopen':['کردنەوە','إعادة فتح'],'Resolved':['تەواوکراو','تم الحل'],
  'Choose a matching stock item.':['کاڵایەکی کۆگا هەڵبژێرە کە لە لیستەکەدا هەبێت.','اختر مادة مخزون من القائمة.'],
  'Enter a whole number of portions.':['ژمارەیەکی تەواوی بەش بنووسە.','أدخل عددًا صحيحًا من الحصص.'],
  'Choose a dish.':['خواردنێک هەڵبژێرە.','اختر طبقًا.'],
  'Calculate the plan for this storage first. Main must have stock for a shortage.':['سەرەتا پلانەکە بۆ ئەم کۆگایە حیساب بکە. کۆگای سەرەکی دەبێت کاڵای هەبێت.','احسب الخطة لهذا المخزن أولاً. يجب أن يتوفر الرصيد في المخزن الرئيسي.'],
  'Main stock changed. Review the plan again.':['کۆگای سەرەکی گۆڕا. دووبارە پلانەکە ببینەوە.','تغيّر رصيد المخزن الرئيسي. راجع الخطة مجددًا.'],
  'Use keyboard dictation or type the count on this device.':['لەم ئامێرەدا ژمارەکە بنووسە یان دیکتەی کیبۆرد بەکاربهێنە.','اكتب العدد أو استخدم الإملاء من لوحة المفاتيح على هذا الجهاز.'],
  'Enter a physical count.':['ژمارەی ژمێردراو بنووسە.','أدخل العدد الفعلي.'],
  'Type the barcode or use a connected scanner on this device.':['بارکۆدەکە بنووسە یان سکانەرێکی بەستراو بەکاربهێنە.','اكتب الباركود أو استخدم ماسحًا متصلاً.'],
  'No barcode detected. Try again or type the code.':['هیچ بارکۆدێک نەدۆزرایەوە. دووبارە هەوڵ بدە یان کۆدەکە بنووسە.','لم يُكتشف باركود. حاول مجددًا أو اكتب الرمز.'],
  'Unknown barcode. Choose its item and pack size to link it.':['بارکۆدی نەناسراو. کاڵا و قەبارەی پاکەتەکەی هەڵبژێرە بۆ بەستنەوە.','باركود غير معروف. اختر مادته وحجم العبوة لربطه.'],
  'Enter the code, package unit and pack size.':['کۆد، یەکەی پاکەت و قەبارەکەی بنووسە.','أدخل الرمز ووحدة العبوة وحجمها.'],
  'Enter the amount received, up to the outstanding quantity.':['بڕی وەرگیراو بنووسە، تا ئەو بڕەی ماوە.','أدخل الكمية المستلمة، حتى الكمية المتبقية.'],
  'Another device changed this record. Reopen it to see the latest version.':['ئامێرێکی تر ئەمەی گۆڕی. دووبارە بیکەرەوە بۆ بینینی نوێترین.','غيّر جهاز آخر هذا السجل. افتحه مجددًا لترى آخر نسخة.'],
  'Barcode linked.':['بارکۆد بەسترا.','تم ربط الباركود.'],
  'Dictation unavailable. Type the count.':['دیکتە بەردەست نییە. ژمارەکە بنووسە.','الإملاء غير متاح. اكتب العدد.'],
  'Choose at least one order day.':['لانیکەم یەک ڕۆژ هەڵبژێرە.','اختر يومًا واحدًا على الأقل.'],
  'Order days':['ڕۆژەکانی داواکردن','أيام الطلب'],
  'Cutoff passed':['کاتەکە تێپەڕی','فات الموعد'],
  'Order window open':['کاتی داواکردن کراوەیە','وقت الطلب مفتوح'],
  'Order already sent today':['ئەمڕۆ داواکاری نێردراوە','أُرسل الطلب اليوم'],
  'Physical count saved':['ژماردن پاشەکەوت کرا','حُفظ العد الفعلي'],
  'Draft saved':['ڕەشنووس پاشەکەوت کرا','حُفظت المسودة'],
  'Review before saving.':['پێش پاشەکەوتکردن بیپشکنە.','راجع قبل الحفظ.'],
  'Track shortage':['بەدواداچوونی کەمی','تابع النقص'],'Quantity received':['بڕی وەرگیراو','الكمية المستلمة'],'Record arrival':['تۆمارکردنی گەیاندن','سجّل الوصول']
};
// Plain English for the labels (2026-12-15): the keys stay the same, the words people read are simpler.
const shiftPlainEn={'Trace stock':'Show what happened','Quantity in base units':'How many you counted','Dictate count':'Say the count','Save physical count':'Save count',
  'Package unit':'Package (box, carton, bag)','Base units per package':'How many in one package','Cutoff · Baghdad':'Last time to order (Baghdad time)','Order days · Sun=0 … Sat=6':'Order days',
  'Delivery lead days':'Days until it arrives','Order or invoice reference':'Order or invoice number (optional)','Missing quantity':'How many are missing','Track shortage':'Add missing item',
  'Draft transfer from Main':'Make a transfer draft from Main Storage','Snooze until tomorrow':'Remind me tomorrow','Record arrival':'It arrived','Quantity received':'How many arrived'};
const shiftText=label=>shiftLabels[label]?.[state.lang==='ku'?0:state.lang==='ar'?1:-1] || (state.lang==='en' || !state.lang ? shiftPlainEn[label] : '') || label;
// Each part only for people the server lets in (counts and barcodes need Transfers or Receipts, times and
// missing deliveries need Receipts), so nobody opens a part that can only say "Couldn't load".
const shiftStockOk = ()=>canOpen('stock') && (canOpen('transfers') || canOpen('receipts'));
const shiftModes = ()=>[...(shiftStockOk()?[1]:[]),...(canOpen('recipes') && canOpen('transfers')?[2]:[]),...(shiftStockOk()?[3,4]:[]),...(canOpen('receipts')?[5,6]:[])];
// Only commit explicitly reviewed numbers. Unrecognized speech remains editable text.
function shiftSpokenCount(text,item,previous){
  const words=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
  const norm=String(text).toLowerCase().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g,w=>String(words.indexOf(w)));
  const values=norm.match(/\d+(?:[.]\d+)?/g)?.map(Number);
  if(!values?.length || values.length>2 || /[-−]/.test(norm))return null;
  const packs=/cartons?|boxes|packs?|کارتۆن|كرتون/.test(norm);
  const loose=/loose|pieces?|cans?|دانە|قطعة/.test(norm);
  const factor=Number(item?.buy?.factor);
  if(packs && (!(factor>0) || values.length===2 && !loose))return null;
  if(!packs && values.length!==1)return null;
  const packed=packs?values[0]*factor:loose && /actually|correct|instead/.test(norm)?previous?.packed || 0:0;
  return {packed,quantity:packed+(packs?values[1] || 0:values[0])};
}
let shiftDecoderLoad;
async function shiftCameraDecoder(){
  if(window.BarcodeDetector){
    try{
      const formats=await window.BarcodeDetector.getSupportedFormats();
      if(formats.includes('ean_13') && formats.includes('code_128'))return new window.BarcodeDetector();
    }catch{/* Use the bundled decoder if this engine lacks native formats. */}
  }
  if(!window.ZXing){
    shiftDecoderLoad ||= new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='vendor/zxing-0.23.0.min.js';
      script.onload=resolve;
      script.onerror=()=>{shiftDecoderLoad=null;script.remove();reject(Error('Barcode reader could not load. Enter the barcode manually.'));};
      document.head.appendChild(script);
    });
    await shiftDecoderLoad;
  }
  const lib=window.ZXing, reader=new lib.MultiFormatReader(), canvas=document.createElement('canvas'), ctx=canvas.getContext('2d',{willReadFrequently:true});
  return {async detect(frame){
    const width=frame.videoWidth || frame.width, height=frame.videoHeight || frame.height;
    if(!width || !height)return [];
    const scale=Math.min(1,1280/width);
    canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
    ctx.drawImage(frame,0,0,canvas.width,canvas.height);
    const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    const gray=new Uint8ClampedArray(canvas.width*canvas.height);
    for(let i=0;i<gray.length;i++){const p=i*4;gray[i]=(rgba[p]+2*rgba[p+1]+rgba[p+2])>>>2;}
    const pixels=new lib.RGBLuminanceSource(gray,canvas.width,canvas.height);
    try{return [{rawValue:reader.decodeWithState(new lib.BinaryBitmap(new lib.HybridBinarizer(pixels))).getText()}];}
    catch(e){if(e instanceof lib.NotFoundException || e instanceof lib.ChecksumException || e instanceof lib.FormatException)return [];throw e;}
  }};
}
function shiftAvailable(item,zone,moves){
  const measured=tfSourceStock(item,zone);
  if(measured===null)return null;
  const drafts=tfDrafted(item,zone,null,moves).reduce((sum,row)=>sum+row.base,0);
  return Math.max(0,measured-drafts-tfTakenElsewhere(item,zone,null,moves));
}
const shiftWord=(en,ku,ar)=>state.lang==='ku'?ku:state.lang==='ar'?ar:en;
const shiftWhen=at=>Number.isFinite(Date.parse(at))?formatIraqDateTime(at,{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}):'';
const shiftQty=(q,u)=>`<bdi>${esc(ricoNum(q))} ${esc(u)}</bdi>`;
const shiftRow=(label,value,small='',tone='')=>`<div class="sh-result ${tone}"><div><strong dir="auto">${esc(label)}</strong><small>${esc(small)}</small></div><b>${value}</b></div>`;
function shiftStockTrace(item,zone,start,stockAt,measured,receipts,moves){
  const history=[];
  const from=Date.parse(start?.updated_at), to=new Date(stockAt).getTime();
  let balance=start?.data.unit===item.base?start.data.quantity:null;
  const append=(record,at,dir,description)=>{
    if(record.mode==='practice')return;
    for(const line of record.lines || []){
      if(line.item!==item.name)continue;
      history.push({at,dir,description,qty:line.qty,unit:line.unit});
      if(Date.parse(at)>from && Date.parse(at)<=to && balance!==null){
        const factor=RC().factor(item,line.unit);
        balance=factor>0 && Number.isFinite(line.qty)?balance+dir*line.qty*factor:null;
      }
    }
  };
  for(const r of receipts || [])if(r.zone===zone && r.status==='saved')append(r,r.savedAt,1,shiftWord('Received','وەرگیرا','استلام')+' #'+(r.invoice || '—'));
  for(const r of moves || [])if(r.status==='moved' && (r.from===zone || r.to===zone))append(r,r.movedAt,r.to===zone?1:-1,r.from+' → '+r.to);
  const current=balance!==null && to>=from && measured!=null;
  const w=shiftWord;
  const delta=current?Math.round((measured-balance)*1000)/1000:null;
  const summary=measured==null?w('Stock unknown','بڕ نادیارە','الرصيد غير معروف'):shiftQty(measured,item.base);
  const list=history.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).map(h=>shiftRow(h.description,(h.dir>0?'+':'−')+shiftQty(h.qty,h.unit),shiftWhen(h.at),h.dir>0?'positive':'')).join('');
  return `<div class="sh-stock"><span dir="auto">${esc(item.name)} · ${esc(zone)}</span><strong>${summary}</strong><small>${esc(shiftWhen(stockAt))}</small></div>
    ${start?shiftRow(w('Last physical count','دوا ژماردن','آخر جرد'),shiftQty(start.data.quantity,start.data.unit),shiftWhen(start.updated_at)):`<p>${w('Save a physical count to compare stock.','ژماردنێک تۆمار بکە بۆ بەراورد.','احفظ جرداً لمقارنة الرصيد.')}</p>`}
    ${current?shiftRow(w('Expected after movements','دوای گواستنەوە','المتوقع بعد الحركات'),shiftQty(balance,item.base))+shiftRow(delta===0?w('Matches the count','یەکسانە','متطابق'):delta<0?w('Less than expected','کەمتر لە چاوەڕوانکراو','أقل من المتوقع'):w('More than expected','زیاتر لە چاوەڕوانکراو','أكثر من المتوقع'),shiftQty(Math.abs(delta),item.base),'',delta?'warn':'positive'):''}
    <h3>${w('Recorded movements','جوڵە تۆمارکراوەکان','الحركات المسجّلة')}</h3>
    ${list||w('No movements found','هیچ جوڵەیەک نییە','لا توجد حركات')}
    <p>${w('Only accessible receipts and transfers are included. Waste and other adjustments may change the balance.','تەنها وەسڵ و گواستنەوەی بەردەست. لەناوچوون کاریگەری هەیە.','يشمل الإيصالات والتحويلات المتاحة فقط. قد يؤثر الهدر والتعديلات الأخرى على الرصيد.')}</p>`;
}
async function openShiftWorkspace(mode=1, shortage=null){
  const modes=shiftModes();
  if(!modes.length) return;
  if(!modes.includes(mode)) mode=modes[0];
  const w=shiftWord;
  const icons=['','history','order','stock','reports','late','check'];
  const hints=['',w('See what came in, what went out and what’s left.','هاتن و چوون و ماوە ببینە.','راجع الوارد والصادر والرصيد.'),
    w('Add dishes to see what you need. Choose a destination to draft shortages from Main Storage.','خواردن زیاد بکە و شوێنی مەبەست دیاری بکە.','أضف الأطباق وحدد الوجهة لتحضير مسودة بالنواقص من المخزن الرئيسي.'),
    w('Record what you counted. This does not change inventory.','ژماردنەکە کۆگا ناگۆڕێت.','سجّل الكمية الفعلية دون تغيير المخزون.'),
    w('Scan or enter a barcode. Link a package only if it’s new.','بارکۆد بخوێنەوە یان بینووسە.','امسح الرمز أو اكتبه. اربطه فقط إذا كان جديداً.'),
    w('Review order windows in Baghdad time.','کاتەکان بە کاتی بەغدا.','راجع المواعيد بتوقيت بغداد.'),
    w('Track missing items until they arrive.','کاڵای کەم بەدواداچوون بکە.','تابع النواقص حتى وصولها.')];
  const {el,close}=openKitchenSheet('shift-sheet',`<header><strong>${esc(shiftName(0))}</strong><button type="button" class="btn" data-close aria-label="${esc(t('done'))}">×</button></header><nav>${modes.map(i=>`<button type="button" data-mode="${i}">${RICO_TILE_ICONS[icons[i]]}<span>${esc(shiftName(i))}</span></button>`).join('')}</nav><section class="shift-body"></section>`,shiftName(0));
  el.querySelector('[data-close]').onclick=()=>close();
  const area=el.querySelector('.shift-body'), account=state.account;
  const active=()=>el.isConnected && !el.classList.contains("out") && state.account===account;
  const cache=new Map();
  const load=async path=>{
    if(!cache.has(path)) cache.set(path,api(path,{quiet:true}).then(r=>{if(!r.ok) throw Error(t('loadFailed'));return r.data;}).catch(e=>{cache.delete(path);throw e;}));
    return cache.get(path);
  };
  let rows=[],epoch=0, cleanup=()=>{},picked='',zone='Main Storage', plan=[], busy=false;
  let spoken=null,lastCountId=null;
  let draftId=null,draftLines=[],planZone=null;
  const byKind=k=>rows.filter(r=>r.kind===k);
  const options=(items,pick)=>items.map(v=>`<option value="${esc(v)}" ${v===pick?'selected':''}>${esc(v)}</option>`).join('');
  const field=(label,markup)=>`<label>${esc(shiftText(label))}${markup}</label>`;
  const input=(key,type='text',value='')=>`<input name="${key}" ${type==='number'?'type="text" inputmode="decimal" autocomplete="off" dir="ltr" data-plain-num':`type="${type}"`} value="${esc(String(value))}" required>`;
  const output=()=>area.querySelector('output');
  const val=k=>area.querySelector('[name="'+k+'"]').value.trim();
  const number=k=>val(k)===''?NaN:Number(val(k));
  async function save(kind,id,data,existing){
    if(!active()) return;
    const r=await api('rico/shift',{method:'PUT',body:{kind,id,data,revision:existing?.revision || 0}});
    if(!active()) return;
    if(!r.ok){cache.delete('rico/shift');throw Error(r.status===409?'Another device changed this record. Reopen it to see the latest version.':t('saveFailed'));}
    rows=[...rows.filter(x=>x.kind!==kind || x.id!==id),r.data];
    cache.delete('rico/shift');
  }
  async function draw(i){
    if(busy || !active()) return;
    cleanup();cleanup=()=>{};mode=i;const seq=++epoch;
    el.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.mode===i)));
    el.querySelector(`[data-mode="${i}"]`)?.scrollIntoView?.({block:'nearest',inline:'nearest'});
    area.scrollTop=0;
    area.innerHTML=loadingLines(3);
    try{
      const [records,stock,moves,book]=await Promise.all([i===2?{rows:[]}:load('rico/shift'),i<=4 && i!==2?load('stock'):null,(i===1||i===2||i===3||i===4)&&canOpen('transfers')?load('transfers'):null,i===2?load('recipes'):null]);
      if(!active() || seq!==epoch)return;
      rows=Array.isArray(records?.rows)?records.rows:[];
      const items=moves?.catalog?.titems || stock?.items || [], zones=moves?.catalog?.zones || ['Main Storage'];
      if(!zones.includes(zone))zone=zones[0];
      const itemField=field('Item',`<select name="item" required>${picked && items.some(x=>x.name===picked) ? '' : '<option value="" selected hidden></option>'}${options(items.map(x=>x.name),picked)}</select>`);
      const zoneField=field('Storage',`<select name="zone">${options(zones,zone)}</select>`);
      // One row of round buttons under the fields; the main action is the green one (2026-12-15 tidy-up).
      const MAIN=['inspect','plan','count','lookup','link','cutoff','follow'];
      const buttons=(...names)=>`<div class="sh-acts">${names.map(([id,label])=>`<button type="button" class="btn ${MAIN.includes(id)?'btn-primary':'sh-btn2'}" data-act="${id}">${esc(shiftText(label))}</button>`).join('')}</div>`;
      let body='';
      if(i===1)body=itemField+zoneField+buttons(['inspect','Trace stock']);
      if(i===2)body=field('Dish',`<select name="dish">${book.recipes.map(r=>`<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</select>`)+field('Portions',input('portions','number',1))+zoneField+buttons(['plan','Add to plan'],['reset','Clear plan'],['draft','Draft transfer from Main']);
      if(i===3)body=itemField+zoneField+field('Quantity in base units',input('qty','number'))+buttons(['voice','Dictate count'],['count','Save physical count'])+(()=>{const recent=byKind('count').sort((a,b)=>b.updated_at.localeCompare(a.updated_at)).slice(0,12);
        return recent.length?`<section class="sh-list"><h3>${esc(w('Recent counts','دوایین ژماردنەکان','آخر الجرد'))}</h3>${recent.map(r=>shiftRow(r.data.item,shiftQty(r.data.quantity,r.data.unit),[r.data.zone,shiftWhen(r.updated_at)].filter(Boolean).join(' · '))).join('')}</section>`:'';})();
      if(i===4)body=field('Barcode',input('code'))+buttons(['camera','Scan with camera'],['lookup','Look up code'])+itemField+field('Package unit',input('unit'))+field('Base units per package',input('factor','number',1))+buttons(['link','Link barcode']);
      if(i===5)body=field('Supplier',`<select name="supplier">${options(state.suppliers.map(x=>x.name))}</select>`)+field('Cutoff · Baghdad',input('time','time','16:00'))+`<fieldset class="shift-days"><legend>${esc(shiftText('Order days'))}</legend>${[0,1,2,3,4,5,6].map(d=>`<label class="shift-day"><input type="checkbox" name="day" value="${d}" checked><span>${esc(formatIraqDateTime(new Date(Date.UTC(2024,0,7+d,12)),{weekday:'short'}))}</span></label>`).join('')}</fieldset>`+field('Delivery lead days',input('lead','number',1))+buttons(['cutoff','Save schedule'])+byKind('cutoff').sort((a,b)=>a.data.time.localeCompare(b.data.time)).map(r=>`<p>${esc(r.data.supplier)} · ${esc(r.data.time)} · ${esc(r.data.days.map(d=>formatIraqDateTime(new Date(Date.UTC(2024,0,7+d,12)),{weekday:'short'})).join(', '))} · +${esc(String(r.data.lead))}d</p>`).join('');
      if(i===6){
        const today=erbilNow().date;
        const follows=byKind('follow').sort((a,b)=>(a.data.due || '9999').localeCompare(b.data.due || '9999'));
        body=field('Supplier',input('supplier'))+field('Item',input('name'))+field('Order or invoice reference',input('source'))+field('Missing quantity',input('qty','number'))+field('Unit',input('unit'))+field('Due date',input('due','date',today))+field('Assigned to',input('owner','text',accountLabel(account)))+buttons(['follow','Track shortage']);
        if(follows.length)body+=`<h3 class="sh-list-title">${esc(w('Being tracked','بەدواداچوون','قيد المتابعة'))} · ${follows.filter(r=>r.data.remaining>0).length}</h3>`;
        for(const r of follows){
          const d=r.data,id=esc(r.id),title=[d.supplier,d.item,d.remaining+' '+d.unit,d.source].join(' · ');
          const detail=[d.owner,d.due].filter(Boolean).join(' · ');
          body+=`<article class="shift-job"><strong dir="auto">${esc(title)}</strong><small>${esc(detail)}</small>`+
            (d.remaining>0?`<div class="sh-job-acts"><label class="sh-arrive"><span>${esc(shiftText('Quantity received'))}</span><input type="text" inputmode="decimal" autocomplete="off" dir="ltr" data-plain-num data-arrived="${id}"></label><button type="button" class="btn btn-primary" data-received="${id}">${esc(shiftText('Record arrival'))}</button><button type="button" class="btn sh-btn2" data-snooze="${id}">${esc(shiftText('Snooze until tomorrow'))}</button></div>`:
            `<div class="sh-job-acts"><span class="sh-done">${esc(shiftText('Resolved'))}</span><button type="button" class="btn sh-btn2" data-reopen="${id}">${esc(shiftText('Reopen'))}</button></div>`)+'</article>';
        }
      }
      area.innerHTML=`<h2>${esc(shiftName(i))}</h2><p class="sh-hint">${hints[i]}</p><div class="shift-fields">${body}</div><output aria-live="polite"></output>`;
      if(i===2){
        const draft=area.querySelector('[data-act=draft]');
        area.appendChild(draft);
        draft.disabled=true;
        const storage=area.querySelector('[name=zone]');
        storage.onchange=()=>{zone=storage.value;calculate();};
        calculate();
      }
      if(i===5){
        const supplier=area.querySelector('[name=supplier]');
        supplier.onchange=()=>{
          const data=byKind('cutoff').find(r=>r.data.supplier===supplier.value)?.data;
          area.querySelector('[name=time]').value=data?.time || '16:00';
          area.querySelector('[name=lead]').value=data?.lead ?? 1;
          area.querySelectorAll('[name=day]').forEach(x=>x.checked=!data || data.days.includes(+x.value));
        };
        supplier.onchange();
      }
      if(i===6 && shortage){
        for(const [key,v] of Object.entries({supplier:shortage.supplier,name:shortage.item,source:shortage.source,qty:shortage.quantity,unit:shortage.unit}))area.querySelector('[name="'+key+'"]').value=v ?? '';
      }
      if(i===5){
        const now=erbilNow(),due=byKind('cutoff').filter(r=>r.data.days.includes(now.weekday));
        output().innerHTML=(due.length?`<h3>${esc(w('Today','ئەمڕۆ','اليوم'))}</h3>`:'')+due.map(r=>{
          const supplier=state.suppliers.find(s=>s.name===r.data.supplier),needs=state.items.filter(it=>it.supplierId===supplier?.id && (itemLowAlert(it)||it.stock?.level==='low'||it.stock?.empty));
          const [h,m]=r.data.time.split(':').map(Number);
          const passed=now.minutes>=h*60+m, sent=supplier && sentToSupplierToday(supplier.id);
          return shiftRow(r.data.supplier,esc(sent?shiftText('Order already sent today'):passed?shiftText('Cutoff passed'):shiftText('Order window open')),[r.data.time,needs.map(it=>it.name).join(', ')].filter(Boolean).join(' · '),sent?'positive':passed?'warn':'');
        }).join('');
      }
      function calculate(){
        const currentMoves=moves;
            const ctx=RC().context({ingredients:book.ingredients,titems:items,units:book.units,prices:book.prices});
            const needs=new Map(),unknown=[];
            for(const {dish,portion} of plan){
              if(!dish.data?.lines?.length)unknown.push(dish.name);
              for(const l of dish.data?.lines || []){
                const line=RC().lineCost(l,ctx);
                if(!line.stockItem || !(line.baseQty>0)){unknown.push(line.name || dish.name);continue;}
                needs.set(line.stockItem,(needs.get(line.stockItem)||0)+portion*line.baseQty);
              }
            }
            draftLines=[];draftId=null;planZone=zone;
        const dishes=plan.map(({dish,portion},index)=>shiftRow(dish.name,`× ${portion} <button type="button" class="sh-remove" data-remove="${index}" aria-label="${esc(t('delete'))}">${ICON_CLOSE_SM}</button>`)).join('');
        const ingredients=Array.from(needs,([name,need])=>{
          const it=ctx.titem(name);
          if(!it){unknown.push(name);return '';}
          const available=shiftAvailable(it,zone,currentMoves);
          const gap=available==null?null:Math.max(0,Math.ceil((need-available-1e-9)*1000)/1000);
          const eligible=gap>0 && zone!=='Main Storage' && shiftAvailable(it,'Main Storage',currentMoves)>=gap;
          if(eligible)draftLines.push({item:name,qty:gap,unit:it.base});
          const detail=w('Need','پێویست','المطلوب')+' '+ricoNum(need)+' '+it.base+(available==null?'':' · '+w('Available','بەردەست','المتاح')+' '+ricoNum(available)+' '+it.base);
          const status=gap===null?w('Unknown','نادیار','غير معروف'):gap===0?w('Enough','بەسە','يكفي'):w('Short','کەمە','ينقص')+' '+shiftQty(gap,it.base);
          return shiftRow(name,status,detail,gap?'warn':'');
        }).join('');
        output().innerHTML=plan.length?dishes+`<h3>${w('Ingredients','پێکهاتەکان','المكونات')}</h3>`+ingredients+unknown.map(n=>shiftRow(n,w('Check recipe','پشکنین','راجع الوصفة'))).join(''):'';
        const draft=area.querySelector('[data-act=draft]');
        draft.disabled=!draftLines.length;
        draft.hidden=!draftLines.length;
        if(draftLines.length)output().insertAdjacentHTML('beforeend',`<h3>${esc(shiftText('Draft transfer from Main'))} → ${esc(zone)}</h3>`+draftLines.map(l=>shiftRow(l.item,shiftQty(l.qty,l.unit))).join(''));
        area.querySelector('[data-act=reset]').disabled=!plan.length;
      }
      area.onclick=async e=>{
        const button=e.target.closest('button');if(!button || busy)return;
        busy=true;
        try{
          const act=button.dataset.act, item=items.find(x=>x.name===area.querySelector('[name=item]')?.value.trim());
          zone=area.querySelector('[name=zone]')?.value || zone;
          if(item)picked=item.name;
          if(['inspect','count','link'].includes(act)&&!item)throw Error(shiftText('Choose a matching stock item.'));
          if(act==='inspect'){
            const s=stock.items.find(x=>x.name===item.name);
            const available=tfSourceStock(item,zone) ?? (zone==='Main Storage' && s?.inMain?s.main:null);
            const counts=byKind('count').filter(r=>r.data.item===item.name && r.data.zone===zone).sort((a,b)=>b.updated_at.localeCompare(a.updated_at));
            const receipts=canOpen('receipts')?await load('receipts'):null;
            if(active())output().innerHTML=shiftStockTrace(item,zone,counts[0],moves?.catalog?.at || stock.at,available,receipts?.receipts,moves?.transfers);
          }
          if(button.hasAttribute('data-remove')){
            plan.splice(Number(button.dataset.remove),1);calculate();
          }
          if(act==='plan' || act==='reset'){
            if(act==='reset')plan=[];
            else{
              const portion=number('portions');if(!Number.isSafeInteger(portion)||portion<1||portion>100000)throw Error(shiftText('Enter a whole number of portions.'));
              const dish=book.recipes.find(r=>r.id===val('dish'));if(!dish)throw Error(shiftText('Choose a dish.'));
              plan.push({dish,portion});
            }
            calculate();
          }
          if(act==='draft'){
            if(!draftLines.length || planZone!==zone)throw Error(shiftText('Calculate the plan for this storage first. Main must have stock for a shortage.'));
            const storage=area.querySelector('[name=zone]');
            storage.disabled=true;button.disabled=true;
            const latest=await api('transfers',{quiet:true});
            if(!latest.ok || !active())throw Error(t('loadFailed'));
            const snapshot=latest.data;
            for(const line of draftLines){
              const raw=snapshot.catalog?.titems?.find(it=>it.name===line.item);
              if(!raw || raw.base!==line.unit || shiftAvailable(raw,zone,snapshot)!==shiftAvailable(items.find(x=>x.name===line.item),zone,moves) || (shiftAvailable(raw,'Main Storage',{...snapshot,transfers:snapshot.transfers?.filter(r=>r.id!==draftId)}) ?? -1)<line.qty)throw Error(shiftText('Main stock changed. Review the plan again.'));
            }
            draftId ||= crypto.randomUUID();
            const res=await api('transfers/'+draftId,{method:'PUT',body:{createOnly:true,from:'Main Storage',to:zone,lines:draftLines}});
            if(!res.ok)throw Error(t('saveFailed'));
            output().textContent=shiftText('Draft saved')+' · '+draftLines.map(l=>l.item+' '+l.qty+' '+l.unit).join(', ');
            button.hidden=true;area.querySelector('[data-act=reset]').disabled=true;tf.stale=true;cache.delete('transfers');
            plan=[];draftLines=[];draftId=null;planZone=null;
            await load('transfers').then(data=>Object.assign(moves,data)).catch(()=>{});
          }
          if(act==='voice'){
            const Speech=window.SpeechRecognition || window.webkitSpeechRecognition;
            if(!Speech)throw Error(shiftText('Use keyboard dictation or type the count on this device.'));
            const speech=new Speech();speech.lang=state.lang==='ku'?'ckb-IQ':state.lang==='ar'?'ar-IQ':'en-US';
            speech.onresult=ev=>{if(!active()||seq!==epoch)return;const text=ev.results[0][0].transcript;const spokenItem=items.filter(it=>text.toLowerCase().includes(it.name.split(' - ')[0].toLowerCase()));const target=spokenItem.length===1?spokenItem[0]:item;
              if(target){const next=shiftSpokenCount(text,target,spoken?.item===target.name?spoken:null);if(next){spoken={...next,item:target.name};{const box=area.querySelector('[name=item]');box.value=target.name;selSync(box);}area.querySelector('[name=qty]').value=next.quantity;}}
              output().textContent=text+' · '+shiftText('Review before saving.');};
            speech.onerror=()=>{if(active()&&seq===epoch)output().textContent=shiftText('Dictation unavailable. Type the count.');};cleanup=()=>speech.abort();speech.start();
          }
          if(act==='count'){
            const quantity=number('qty');if(!Number.isFinite(quantity)||quantity<0)throw Error(shiftText('Enter a physical count.'));
            const prior=byKind('count').find(r=>r.id===lastCountId && r.data.item===item.name && r.data.zone===zone);
            lastCountId=prior?.id || crypto.randomUUID();
            await save('count',lastCountId,{item:item.name,zone,unit:item.base || item.unit || 'unit',quantity},prior);
            output().textContent=shiftText('Physical count saved')+' · '+quantity+' '+(item.base || item.unit || '');
          }
          if(act==='camera'){
            if(!navigator.mediaDevices?.getUserMedia)throw Error(shiftText('Type the barcode or use a connected scanner on this device.'));
            const detector=await shiftCameraDecoder(),video=document.createElement('video');video.muted=true;video.playsInline=true;
            if(!active())return;
            const stream=await camOpen();
            let on=true;const stop=()=>{if(on){on=false;camClose();}video.remove();};cleanup=stop;
            try{
              if(!active())return;
              video.srcObject=stream;area.prepend(video);area.scrollTop=0;await video.play();
              if(!active())return;
              area.querySelector('[name=code]').value='';
              const until=Date.now()+20000;
              while(active() && seq===epoch && Date.now()<until){const codes=await detector.detect(video);if(codes[0]){area.querySelector('[name=code]').value=codes[0].rawValue;playSmall('found');break;}await new Promise(resolve=>setTimeout(resolve,180));}
              if(!active())return;
              if(!val('code'))throw Error(shiftText('No barcode detected. Try again or type the code.'));
            }finally{stop();}
          }
          if(act==='lookup'||act==='camera'){
            const r=byKind('barcode').find(x=>x.id===val('code'));if(!r)throw Error(shiftText('Unknown barcode. Choose its item and pack size to link it.'));
            picked=r.data.item;busy=false;await draw(3);
            if(active()&&area.querySelector('[name=qty]')){area.querySelector('[name=qty]').value=r.data.factor;output().textContent=r.data.unit+' · '+w('Check the storage and the amount, then save.','کۆگا و بڕەکە بپشکنە، پاشان پاشەکەوتی بکە.','راجع المخزن والكمية ثم احفظ.');
              const match=byKind('follow').filter(f=>f.data.remaining>0 && f.data.item===picked);
              if(match.length){const link=document.createElement('button');link.className='btn';link.textContent=shiftName(6)+' ('+match.length+')';link.onclick=()=>draw(6);output().appendChild(link);}}
          }
          if(act==='link'){
            const id=val('code'),unit=val('unit'),factor=number('factor');if(!id||!unit||!(factor>0))throw Error(shiftText('Enter the code, package unit and pack size.'));
            await save('barcode',id,{item:item.name,unit,factor},byKind('barcode').find(x=>x.id===id));output().textContent=shiftText('Barcode linked.');
          }
          if(act==='cutoff'){
            const supplier=val('supplier'),days=[...area.querySelectorAll('[name=day]:checked')].map(x=>Number(x.value));if(!days.length)throw Error(shiftText('Choose at least one order day.'));
            if(!supplier)throw Error(w('Choose a supplier.','دابینکەرێک هەڵبژێرە.','اختر موردًا.'));
            if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(val('time')))throw Error(w('Choose a time.','کاتێک هەڵبژێرە.','اختر وقتًا.'));
            const lead=number('lead');if(!Number.isInteger(lead)||lead<0||lead>90)throw Error(w('Days until it arrives: a whole number from 0 to 90.','ڕۆژ تا گەیاندن: ژمارەیەکی تەواو لە 0 تا 90.','الأيام حتى الوصول: عدد صحيح من 0 إلى 90.'));
            await save('cutoff',supplier,{supplier,time:val('time'),days,lead},byKind('cutoff').find(x=>x.id===supplier));busy=false;await draw(i);
          }
          if(act==='follow'){
            const quantity=number('qty');
            if(!val('supplier')||!val('name'))throw Error(w('Write the supplier and the item.','دابینکەر و کاڵاکە بنووسە.','اكتب المورد والمادة.'));
            if(!(quantity>0))throw Error(w('Write how many are missing.','بنووسە چەند کەمە.','اكتب الكمية الناقصة.'));
            if(!val('unit'))throw Error(w('Write the unit (kg, box, piece).','یەکەکە بنووسە (کیلۆ، سندوق، دانە).','اكتب الوحدة (كغ، صندوق، قطعة).'));
            await save('follow',crypto.randomUUID(),{supplier:val('supplier'),item:val('name'),source:val('source'),original:quantity,remaining:quantity,unit:val('unit'),owner:val('owner'),due:val('due')});busy=false;await draw(i);
          }
          if(button.dataset.reopen || button.dataset.snooze){
            const r=byKind('follow').find(row=>row.id===(button.dataset.reopen || button.dataset.snooze));
            const tomorrow=new Date(erbilNow().date+'T12:00:00Z');tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
            const update=button.dataset.reopen?{remaining:r.data.lastReceived || r.data.original}:{due:tomorrow.toISOString().slice(0,10)};
            await save('follow',r.id,{...r.data,...update},r);busy=false;await draw(i);
          }
          if(button.dataset.received){
            const r=byKind('follow').find(x=>x.id===button.dataset.received),qty=Number(button.parentElement.querySelector('input').value);
            if(!(qty>0 && qty<=r.data.remaining))throw Error(shiftText('Enter the amount received, up to the outstanding quantity.'));
            await save('follow',r.id,{...r.data,remaining:r.data.remaining-qty,lastReceived:qty},r);busy=false;await draw(i);
          }
          if(active() && seq===epoch && output()?.textContent && ['plan','inspect','count','draft','link'].includes(act)){
            output().scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
          }
        }catch(err){if(active() && output()){output().textContent=err instanceof TypeError || err instanceof ReferenceError?w('Something went wrong here. Rico has been told; try again.','هەڵەیەک ڕوویدا. دووبارە هەوڵ بدەوە.','حدث خطأ هنا. حاول مرة أخرى.'):err.message;output().scrollIntoView({block:'nearest'});}}finally{
          if(button.dataset.act==='draft' && active() && seq===epoch){
            area.querySelector('[name=zone]').disabled=false;
            button.disabled=!draftLines.length;
          }
          busy=false;
        }
      };
    }catch(err){if(active()&&seq===epoch)area.textContent=err instanceof TypeError || err instanceof ReferenceError?t('loadFailed'):err.message;if(err instanceof TypeError && typeof reportProblem==='function')reportProblem('shift', err.message);}
  }
  el.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>draw(+b.dataset.mode));
  const observer=new MutationObserver(()=>{if(!el.isConnected){cleanup();observer.disconnect();}});
  observer.observe(document.body,{childList:true});
  draw(mode);
}
