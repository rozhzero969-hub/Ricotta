/* qr.html: one order's QR code over the whole screen. The address holds #<code><end and language, 3 characters>
   (qr-swap.js qsShareUrl), or for links shared before that #<code>.<end, minutes in base 36>.<language>.
   The server alone decides whether a code still works; the time here only tells the person looking at it. */
(function(){
  const WORDS = {
    en:{head:'Scan with Ricotta Orders', until:w=>'Works until ' + w, end:'This code has ended', endSub:'Ask for a new one. Order codes work for 24 hours.', bad:'This isn’t an order code', badSub:'Open the whole link you were sent.', fail:'The code couldn’t load', failSub:'Check the connection and open the link again.'},
    ku:{head:'بە ڕیکۆتا سکانی بکە', until:w=>'کار دەکات تا ' + w, end:'ئەم کۆدە کۆتایی هاتووە', endSub:'داوای یەکێکی نوێ بکە. کۆدی داواکاری بۆ 24 کاتژمێر کار دەکات.', bad:'ئەمە کۆدی داواکاری نییە', badSub:'هەموو ئەو بەستەرە بکەرەوە کە بۆت نێردراوە.', fail:'کۆدەکە بار نەبوو', failSub:'پەیوەندییەکە بپشکنە و دووبارە بەستەرەکە بکەرەوە.'},
    ar:{head:'امسحه بتطبيق ريكوتا', until:w=>'يعمل حتى ' + w, end:'انتهى هذا الرمز', endSub:'اطلب رمزًا جديدًا. رموز الطلب تعمل لمدة 24 ساعة.', bad:'هذا ليس رمز طلب', badSub:'افتح الرابط كاملًا كما أُرسل إليك.', fail:'تعذّر تحميل الرمز', failSub:'تحقّق من الاتصال وافتح الرابط مرة أخرى.'},
  };
  const $ = id=>document.getElementById(id);
  const say = (head, line)=>{ $('head').textContent = head; $('line').textContent = line; };
  let art = null, timer = 0;
  function when(ms, lang){
    // The kitchen's own time, 12-hour, with western digits like the app.
    const time = new Intl.DateTimeFormat('en-US', {hour:'numeric', minute:'2-digit', timeZone:'Asia/Baghdad'}).format(ms).replace(/\s*AM$/, {en:' AM', ku:' ب.ن', ar:' ص'}[lang]).replace(/\s*PM$/, {en:' PM', ku:' د.ن', ar:' م'}[lang]);
    const day = new Date(ms + 3 * 3600e3).getUTCDay();
    const DAYS = {en:['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'], ku:['یەکشەممە','دووشەممە','سێشەممە','چوارشەممە','پێنجشەممە','هەینی','شەممە'], ar:['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت']};
    return DAYS[lang][day] + ' ' + time;
  }
  function open(){
    clearTimeout(timer);
    let [code = '', end = '', lang = ''] = location.hash.slice(1).split('.'), endsAt = /^[0-9a-z]{4,8}$/.test(end) ? parseInt(end, 36) * 60000 : 0;
    const short = /^([A-Za-z0-9_-]{10}|[A-Za-z0-9_-]{22})([A-Za-z0-9_-]{3})$/.exec(location.hash.slice(1));
    if(short){
      const n = [...short[2]].reduce((v, c)=>v * 64 + 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'.indexOf(c), 0);
      code = short[1]; lang = ['en', 'ku', 'ar'][n & 3];
      // Ten-minute steps that start again every 455 days: the one nearest to now.
      const now = Date.now() / 600000, step = n >> 2;
      endsAt = (step + 65536 * Math.round((now - step) / 65536)) * 600000;
    }
    if(!Object.hasOwn(WORDS, lang)) lang = 'en';
    const w = WORDS[lang];
    document.documentElement.lang = lang === 'ku' ? 'ckb' : lang;
    document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';
    const good = /^(?:[A-Za-z0-9_-]{10}|[A-Za-z0-9_-]{22})$/.test(code);
    const over = good && endsAt && endsAt <= Date.now();
    const home = new URL('.', location.href); home.search = ''; home.hash = '';
    if(good && !over) home.searchParams.set('order', code);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    $('stage').classList.toggle('ended', !good || !!over);
    art?.stop(); art = null;
    if(!window.ZXing || !window.qrPlay){ say(w.fail, w.failSub); return; }
    art = window.qrPlay($('stage'), home.href, {spot:$('spot'), logo:$('logo'), dim:!good || !!over, still});
    if(!good) say(w.bad, w.badSub);
    else if(over) say(w.end, w.endSub);
    else{
      say(w.head, endsAt ? w.until(when(endsAt, lang)) : '');
      if(endsAt) timer = setTimeout(open, Math.min(endsAt - Date.now() + 1000, 2 ** 31 - 1));
    }
  }
  addEventListener('hashchange', open);
  open();
})();
