/* Watch and learn (Rozh, 2026-12-23): short movies that show how the app is used, and then let the person do
   it once themselves on a practice screen. They took the place of the old text tours.
   - Everything is drawn here with the app's own look, so a movie follows the language and does not stream video. Nothing in a movie or a practice touches the real order, a supplier or Ricotta Restaurant.
   - Each movie is a list of steps. A step starts from its own picture (s), so back, forward and a tap on
     the bar at the top always land on the right screen. run() is what the finger does in it.
   - filmLibrary() is the page in Settings, Help; filmOpen(id) plays one. What was watched is kept by the caller.
   Depends on: esc, tickNumber (modals.js). */
const FILM_TEXT = {
  en:{lib:'Watch and learn', libS:'Short movies. Watch one, then try it yourself. Nothing you press here is real.', secs:n=>n+' seconds', watched:'Watched', play:'Play', pause:'Pause', back:'Back', next:'Next', soundOn:'Sound is on', soundOff:'Sound is off', close:'Close', step:(a,b)=>'Step '+a+' of '+b,
    turn:'Now you try', turnS:'This is only practice. Nothing is sent.', nope:'Not that one. Press the part that glows.', good:'You did it', goodS:'You can watch this again any time in Settings, under Help.', again:'Watch again', done:'Done', nextFilm:'Next movie', skip:'Skip',
    order:'Order', food:'Food', exp:'Expenses', today:"Today's order", sel:n=>n===1?'item selected':'items selected', none:'Nothing picked yet', send:'Send today’s orders', wa:'Send via WhatsApp', sent:'Sent', sendTo:'Send to suppliers', of:(a,b)=>a+' of '+b+' sent', history:'History', receipts:'Receipts', transfers:'Transfers', more:'More', ask:'Ask', pinLabel:'Pinned', clean:'Kitchen supplies',
    tom:'Tomatoes', moz:'Mozzarella', bre:'Bread', oil:'Olive oil', tea:'Tea', cup:'Paper cups', tis:'Tissues', milk:'Milk', ban:'Banana', kilo:'kilo', box:'box', piece:'piece', liter:'liter', inMain:(q,u)=>q+' '+u+' in Main Storage', noneMain:'None in Main Storage', low:'Low', veg:'Vegetable market', dairy:'Dairy supplier', msg:'Hello, today’s order:', todayAt:'Today, 9:40 AM', items:n=>n+' items',
    needs:'Needs you', way:'On the way', doneT:'Done', newR:'New receipt', photoQ:'Got the paper receipt?', take:'Take a photo', flat:'Hold the receipt flat in good light', supQ:'Who is it from?', invQ:'What is the invoice number?', cont:'Continue', itemsQ:'What arrived?', total:'Total', check:'Check it once', sendR:'Receive & send to finance', filling:'Rico is filling it in', ready:'Photo ready to check', approve:'Approve and save', saved:'Saved', rrForm:'Ricotta Restaurant',
    from:'From storage', to:'To storage', choose:'Choose', main:'Main Storage', piz:'Pizza', keb:'Kebab', bak:'Bakery', grill:'Grilled Foods', items1:n=>n===1?'1 item':n+' items', what:'What to move', add:'Add item', sendRico:'Send to Rico', moving:'Rico is moving it', moved:'Moved', hello:'Good morning', ph:'Message Rico…', q1:'Prepare a produce order', a1:'I looked at the stock. This is what is missing:', addTo:'Apply changes', added:'Added to today’s order',
    recipes:'Recipes', itemsTab:'Items', stock:'Stock', newRec:'New recipe', shake:'Banana smoothie', costs:'Costs', sells:'Sells for', keep:'We keep', iqd:'IQD', per:'per'},
  ku:{lib:'ببینە و فێربە', libS:'ڤیدیۆی کورت. یەکێک ببینە، پاشان خۆت تاقی بکەرەوە. هیچ شتێک لێرەدا ڕاستەقینە نییە.', secs:n=>n+' چرکە', watched:'بینراوە', play:'لێدان', pause:'وەستاندن', back:'پێشوو', next:'دواتر', soundOn:'دەنگ کراوەیە', soundOff:'دەنگ داخراوە', close:'داخستن', step:(a,b)=>'هەنگاوی '+a+' لە '+b,
    turn:'ئێستا تۆ تاقی بکەرەوە', turnS:'ئەمە تەنها ڕاهێنانە. هیچ شتێک نانێردرێت.', nope:'ئەوە نییە. ئەو بەشە دابگرە کە دەدرەوشێتەوە.', good:'سەرکەوتوو بوویت', goodS:'هەر کاتێک بتەوێت دەتوانیت لە ڕێکخستن، لە یارمەتی دووبارە بیبینیتەوە.', again:'دووبارە ببینە', done:'تەواو', nextFilm:'ڤیدیۆی دواتر', skip:'تێپەڕاندن',
    order:'داواکاری', food:'خواردن', exp:'خەرجییەکان', today:'داواکاریی ئەمڕۆ', sel:()=>'کاڵا هەڵبژێردراوە', none:'هێشتا هیچ هەڵنەبژێردراوە', send:'ناردنی داواکاریی ئەمڕۆ', wa:'ناردن لە ڕێگەی واتسئاپ', sent:'نێردرا', sendTo:'ناردن بۆ دابینکەران', of:(a,b)=>a+' لە '+b+' نێردرا', history:'مێژوو', receipts:'وەسڵەکان', transfers:'گواستنەوەکان', more:'زیاتر', ask:'پرسیار', pinLabel:'چەسپێنراوەکان', clean:'پێداویستی چێشتخانە',
    tom:'تەماتە', moz:'مۆزارێلا', bre:'نان', oil:'زەیتی زەیتوون', tea:'چا', cup:'پەرداخی کاغەز', tis:'کلێنس', milk:'شیر', ban:'مۆز', kilo:'کیلۆ', box:'سندوق', piece:'دانە', liter:'لتر', inMain:(q,u)=>q+' '+u+' لە کۆگای سەرەکی', noneMain:'لە کۆگای سەرەکی نییە', low:'کەمە', veg:'بازاڕی سەوزە', dairy:'دابینکەری شیرەمەنی', msg:'سڵاو، داواکاریی ئەمڕۆ:', todayAt:'ئەمڕۆ، 9:40 AM', items:n=>n+' کاڵا',
    needs:'چاوەڕێی تۆیە', way:'لە ڕێگادایە', doneT:'تەواو', newR:'وەسڵی نوێ', photoQ:'وەسڵە کاغەزەکەت لایە؟', take:'وێنەیەک بگرە', flat:'وەسڵەکە بە ڕێکی لە ڕووناکیدا بگرە', supQ:'لە کێوەیە؟', invQ:'ژمارەی وەسڵەکە چەندە؟', cont:'بەردەوام بە', itemsQ:'چی گەیشت؟', total:'کۆ', check:'جارێک بیپشکنە', sendR:'وەرگرتن و ناردن بۆ دارایی', filling:'ریکۆ پڕی دەکاتەوە', ready:'وێنە ئامادەیە بۆ پشکنین', approve:'پەسەندکردن و پاشەکەوت', saved:'پاشەکەوت کرا', rrForm:'Ricotta Restaurant',
    from:'لە کۆگای', to:'بۆ کۆگای', choose:'هەڵبژێرە', main:'کۆگای سەرەکی', piz:'پیتزا', keb:'کەباب', bak:'نانەواخانە', grill:'خواردنی برژاو', items1:n=>n+' کاڵا', what:'چی بگوازرێتەوە', add:'زیادکردنی کاڵا', sendRico:'ناردن بۆ ریکۆ', moving:'ریکۆ دەیگوازێتەوە', moved:'گوازرایەوە', hello:'بەیانی باش', ph:'نامەیەک بۆ ریکۆ بنووسە…', q1:'سەوزەی ئەمڕۆ ئامادە بکە', a1:'سەیری کۆگام کرد. ئەمە ئەوەیە کە کەمە:', addTo:'جێبەجێکردنی گۆڕانکارییەکان', added:'زیاد کرا بۆ داواکاریی ئەمڕۆ',
    recipes:'ڕێسیپییەکان', itemsTab:'کاڵاکان', stock:'کۆگا', newRec:'ڕێسیپی نوێ', shake:'سموودی مۆز', costs:'تێچوو', sells:'فرۆشتن بە', keep:'بۆمان دەمێنێتەوە', iqd:'دینار', per:'بۆ'},
  ar:{lib:'شاهد وتعلّم', libS:'أفلام قصيرة. شاهد واحدًا ثم جرّبه بنفسك. لا شيء تضغطه هنا حقيقي.', secs:n=>n+' ثانية', watched:'شاهدته', play:'تشغيل', pause:'إيقاف مؤقت', back:'السابق', next:'التالي', soundOn:'الصوت يعمل', soundOff:'الصوت مغلق', close:'إغلاق', step:(a,b)=>'الخطوة '+a+' من '+b,
    turn:'الآن جرّب أنت', turnS:'هذا تدريب فقط. لا يُرسل شيء.', nope:'ليس هذا. اضغط على الجزء المضيء.', good:'أحسنت', goodS:'يمكنك مشاهدته مرة أخرى في أي وقت من الإعدادات، تحت المساعدة.', again:'شاهد مرة أخرى', done:'تم', nextFilm:'الفيلم التالي', skip:'تخطٍّ',
    order:'الطلب', food:'الطعام', exp:'المصاريف', today:'طلب اليوم', sel:n=>n===1?'مادة مختارة':n===2?'مادتان مختارتان':'مواد مختارة', none:'لم تختر شيئًا بعد', send:'إرسال طلبات اليوم', wa:'إرسال عبر واتساب', sent:'أُرسل', sendTo:'الإرسال إلى المورّدين', of:(a,b)=>'أُرسل '+a+' من '+b, history:'السجل', receipts:'الإيصالات', transfers:'التحويلات', more:'المزيد', ask:'اسأل', pinLabel:'المثبّتة', clean:'لوازم المطبخ',
    tom:'طماطم', moz:'موزاريلا', bre:'خبز', oil:'زيت زيتون', tea:'شاي', cup:'أكواب ورقية', tis:'مناديل', milk:'حليب', ban:'موز', kilo:'كيلو', box:'صندوق', piece:'قطعة', liter:'لتر', inMain:(q,u)=>q+' '+u+' في المخزن الرئيسي', noneMain:'لا يوجد في المخزن الرئيسي', low:'قليل', veg:'سوق الخضار', dairy:'مورّد الألبان', msg:'مرحبًا، طلب اليوم:', todayAt:'اليوم، 9:40 AM', items:n=>n===2?'مادتان':n+' مواد',
    needs:'بانتظارك', way:'في الطريق', doneT:'تم', newR:'إيصال جديد', photoQ:'هل لديك الإيصال الورقي؟', take:'التقط صورة', flat:'أمسك الإيصال مستويًا في ضوء جيد', supQ:'ممّن هو؟', invQ:'ما رقم الفاتورة؟', cont:'متابعة', itemsQ:'ماذا وصل؟', total:'المجموع', check:'راجعه مرة واحدة', sendR:'استلام وإرسال إلى المالية', filling:'ريكو يملؤه', ready:'الصورة جاهزة للتحقق', approve:'موافقة وحفظ', saved:'محفوظ', rrForm:'Ricotta Restaurant',
    from:'من مخزن', to:'إلى مخزن', choose:'اختر', main:'المخزن الرئيسي', piz:'البيتزا', keb:'الكباب', bak:'المخبز', grill:'المشاوي', items1:n=>n===1?'مادة واحدة':n===2?'مادتان':n+' مواد', what:'ما الذي يُنقل', add:'إضافة مادة', sendRico:'إرسال إلى ريكو', moving:'ريكو ينقله', moved:'نُقل', hello:'صباح الخير', ph:'اكتب رسالة إلى ريكو…', q1:'جهّز خضار اليوم', a1:'نظرت إلى المخزون. هذا ما ينقص:', addTo:'تطبيق التغييرات', added:'أُضيف إلى طلب اليوم',
    recipes:'الوصفات', itemsTab:'المواد', stock:'المخزن', newRec:'وصفة جديدة', shake:'سموذي موز', costs:'التكلفة', sells:'يُباع بـ', keep:'يبقى لنا', iqd:'دينار', per:'لكل'},
};
/* The words beside each step: [title, one sentence]. */
const FILM_CAP = {
  order:{name:['Send an order', 'ناردنی داواکاری', 'إرسال طلب'], steps:{
    count:[['Choose 3 kilos of tomatoes', 'Tap + three times. The green card counts different items, so it still shows one.'], ['بڕەکان دابنێ', 'دوگمەی + دابگرە تا دەگاتە ئەوەی پێویستتە. کارتە سەوزەکە کاڵاکانت دەژمێرێت.'], ['حدّد الكميات', 'اضغط + حتى تصل إلى ما تحتاجه. البطاقة الخضراء تعدّ موادك.']],
    swipe:[['Swipe for the usual', 'Swipe an item to add the same amount as last time.'], ['ڕابکێشە بۆ بڕی ئاسایی', 'کاڵایەک ڕابکێشە، بڕی جاری پێشوو زیاد دەبێت.'], ['اسحب للكمية المعتادة', 'اسحب المادة لإضافة كمية المرة الماضية نفسها.']],
    stock:[['See what is left', 'Under each item you see how much is in storage. Red means none, orange means low.'], ['ببینە چی ماوە', 'لە ژێر هەر کاڵایەک دەبینیت چەند لە کۆگادا هەیە. سوور واتە نەماوە، پرتەقاڵی واتە کەمە.'], ['انظر ما بقي', 'تحت كل مادة ترى كم يوجد في المخزن. الأحمر يعني لا يوجد، والبرتقالي يعني قليل.']],
    kind:[['Food and Expenses', 'Tea, cups and tissues are on the other tab. One Send takes both.'], ['خواردن و خەرجییەکان', 'چا و پەرداخ و کلێنس لە تابەکەی تردان. یەک ناردن هەردووکیان دەبات.'], ['الطعام والمصاريف', 'الشاي والأكواب والمناديل في التبويب الآخر. إرسال واحد يشمل الاثنين.']],
    send:[['Press Send', 'The app sorts your items by supplier for you.'], ['ناردن دابگرە', 'ئەپەکە خۆی کاڵاکانت بەپێی دابینکەر جیا دەکاتەوە.'], ['اضغط إرسال', 'يرتّب التطبيق موادك حسب المورّد بنفسه.']],
    wa:[['WhatsApp opens', 'The message is already written. Send it there, then come back for the next supplier.'], ['واتسئاپ دەکرێتەوە', 'نامەکە خۆی نووسراوە. لەوێ بینێرە، پاشان بگەڕێوە بۆ دابینکەری دواتر.'], ['يفتح واتساب', 'الرسالة مكتوبة مسبقًا. أرسلها هناك ثم عُد للمورّد التالي.']],
    hist:[['It is saved', 'Every order you send is in History.'], ['پاشەکەوت کرا', 'هەموو داواکارییەک کە دەینێریت لە مێژوودایە.'], ['تم الحفظ', 'كل طلب ترسله موجود في السجل.']]},
    turn:[['Add 2 kilos of tomatoes', '2 کیلۆ تەماتە زیاد بکە', 'أضف 2 كيلو طماطم'], ['Now press Send', 'ئێستا ناردن دابگرە', 'الآن اضغط إرسال'], ['Send it on WhatsApp', 'لە واتسئاپ بینێرە', 'أرسله عبر واتساب']]},
  receipt:{name:['Record a receipt', 'تۆمارکردنی وەسڵ', 'تسجيل إيصال'], steps:{
    neu:[['Something arrived?', 'Open Receipts and press New receipt.'], ['شتێک گەیشت؟', 'وەسڵەکان بکەرەوە و وەسڵی نوێ دابگرە.'], ['وصل شيء؟', 'افتح الإيصالات واضغط إيصال جديد.']],
    photo:[['Take a photo', 'Lay the paper flat. The app finds its edges by itself.'], ['وێنەیەک بگرە', 'کاغەزەکە بە ڕێکی دابنێ. ئەپەکە خۆی لێوارەکانی دەدۆزێتەوە.'], ['التقط صورة', 'ضع الورقة مستوية. يجد التطبيق حوافها بنفسه.']],
    sup:[['Pick the supplier', 'The ones you use most are at the top.'], ['دابینکەرەکە هەڵبژێرە', 'ئەوانەی زۆرتر بەکاریان دەهێنیت لە سەرەوەن.'], ['اختر المورّد', 'الأكثر استخدامًا في الأعلى.']],
    item:[['Enter the quantity', 'Choose Tomatoes, enter 12 kilos and tap Next.'], ['هەر جارە و یەک پرسیار', 'چیت کڕی، پاشان چەند.'], ['سؤال واحد كل مرة', 'ما اشتريته، ثم كم.']],
    price:[['Enter the total', 'Enter 18,000 IQD for all 12 kilos. Check that each kilo comes to 1,500 IQD.'], ['بە چەند بوو؟', 'نرخی هەمووی بنووسە. نرخی یەک دانە خۆی حیساب دەکرێت.'], ['كم كلّف؟', 'اكتب سعر الكل. يُحسب سعر الواحد وحده.']],
    save:[['Saved on your phone', 'Nothing is sent from the phone. Add more to it any time today.'], ['لە مۆبایلەکەت پاشەکەوت کرا', 'لە مۆبایلەوە هیچ نانێردرێت. ئەمڕۆ هەر کاتێک دەتوانیت زیاتری بۆ زیاد بکەیت.'], ['حُفظ في هاتفك', 'لا يُرسل شيء من الهاتف. أضف إليه في أي وقت اليوم.']],
    pc:[['Later, on the computer', 'Everything from your phone waits in one place. Check it and send it all.'], ['دواتر، لە کۆمپیوتەر', 'هەموو شتێک لە مۆبایلەکەتەوە لە یەک شوێن چاوەڕێیە. بیپشکنە و هەمووی بنێرە.'], ['لاحقًا، على الكمبيوتر', 'كل ما في هاتفك ينتظر في مكان واحد. راجعه وأرسله كله.']],
    ok:[['You have the last word', 'Rico fills it in and stops. If his photo is right, press Approve and save.'], ['بڕیاری کۆتایی لای تۆیە', 'ریکۆ پڕی دەکاتەوە و دەوەستێت. ئەگەر وێنەکەی ڕاست بوو، پەسەندکردن و پاشەکەوت دابگرە.'], ['القرار الأخير لك', 'يملؤه ريكو ثم يتوقف. إن كانت صورته صحيحة فاضغط موافقة وحفظ.']]},
    turn:[['Start a new receipt', 'وەسڵێکی نوێ دەست پێ بکە', 'ابدأ إيصالًا جديدًا'], ['Pick the vegetable market', 'بازاڕی سەوزە هەڵبژێرە', 'اختر سوق الخضار'], ['Pick tomatoes', 'تەماتە هەڵبژێرە', 'اختر الطماطم'], ['Type 5, then press Next', '5 بنووسە، پاشان دواتر دابگرە', 'اكتب 5 ثم اضغط التالي'], ['Skip the photo for practice','بۆ ڕاهێنان وێنەکە تێپەڕێنە','تخطّ الصورة للتدريب']]},
  move:{name:['Move between storages', 'گواستنەوە لە نێوان کۆگاکان', 'النقل بين المخازن'], steps:{
    to:[['Where is it going?', 'It comes from Main Storage. Press the place it goes to.'], ['بۆ کوێ دەچێت؟', 'لە کۆگای سەرەکییەوە دێت. ئەو شوێنە دابگرە کە بۆی دەچێت.'], ['إلى أين يذهب؟', 'يأتي من المخزن الرئيسي. اضغط المكان الذي يذهب إليه.']],
    item:[['Move 4 kilos of mozzarella', 'Enter 4. The preview shows 14 kilos left in Main Storage.'], ['هەڵیبژێرە و بنووسە چەند', 'لە کاتی نووسیندا دەبینیت چەند دەمێنێتەوە.'], ['اختره واكتب الكمية', 'ترى ما يبقى أثناء الكتابة.']],
    again:[['Going again later?', 'Everything for one place today goes into the same draft.'], ['دواتر دووبارە دەچێت؟', 'هەموو شتێکی ئەمڕۆ بۆ یەک شوێن دەچێتە هەمان ڕەشنووس.'], ['هل ستنقل مرة أخرى؟', 'كل ما يذهب إلى مكان واحد اليوم يدخل المسودة نفسها.']],
    pc:[['Later, on the computer', 'Your phone’s transfers wait there. Check them and send them all.'], ['دواتر، لە کۆمپیوتەر', 'گواستنەوەکانی مۆبایلەکەت لەوێ چاوەڕێن. بیانپشکنە و هەموویان بنێرە.'], ['لاحقًا، على الكمبيوتر', 'تحويلات هاتفك تنتظر هناك. راجعها وأرسلها كلها.']],
    done:[['Rico moves it', 'If something is wrong he stops and asks you. When it is moved, it turns green.'], ['ریکۆ دەیگوازێتەوە', 'ئەگەر هەڵەیەک هەبێت دەوەستێت و لێت دەپرسێت. کە گوازرایەوە سەوز دەبێت.'], ['ريكو ينقله', 'إذا وُجد خطأ يتوقف ويسألك. وعندما يُنقل يصبح أخضر.']]},
    turn:[['It goes to Pizza', 'بۆ پیتزا دەچێت', 'يذهب إلى البيتزا'], ['Pick mozzarella', 'مۆزارێلا هەڵبژێرە', 'اختر الموزاريلا'], ['Type 4', '4 بنووسە', 'اكتب 4'], ['Add it', 'زیادی بکە', 'أضفه']]},
  rico:{name:['Ask Rico', 'لە ریکۆ بپرسە', 'اسأل ريكو'], steps:{
    open:[['Open Rico', 'On the Order screen, tap Ask beside your profile.'], ['ریکۆ هەمیشە لێرەیە', 'لە هەر پەڕەیەک، لە سەرەوە پرسیار دابگرە.'], ['ريكو هنا دائمًا', 'اضغط اسأل في الأعلى من أي صفحة.']],
    type:[['Write like you talk', 'Kurdish, Arabic or English. Short is fine.'], ['وەک قسەکردن بنووسە', 'کوردی، عەرەبی یان ئینگلیزی. کورت بێت باشە.'], ['اكتب كما تتكلم', 'بالكردية أو العربية أو الإنجليزية. القصير يكفي.']],
    ans:[['He looks before he answers', 'He reads the stock and your orders first.'], ['پێش وەڵامدانەوە سەیر دەکات', 'سەرەتا کۆگا و داواکارییەکانت دەخوێنێتەوە.'], ['ينظر قبل أن يجيب', 'يقرأ المخزون وطلباتك أولًا.']],
    ok:[['Review the suggestion', 'Check both quantities and tap Apply changes. Review your order before sending.'], ['بەبێ تۆ هیچ ناکات', 'لیستەکەی بخوێنەرەوە. تەنها دەستدانی تۆ زیادی دەکات بۆ داواکارییەکە.'], ['لا يحدث شيء بدونك', 'اقرأ قائمته. ضغطتك وحدها تضيفها إلى الطلب.']]},
    turn:[['Open Rico', 'ریکۆ بکەرەوە', 'افتح ريكو'], ['Send the question', 'پرسیارەکە بنێرە', 'أرسل السؤال'], ['Read it, then accept', 'بیخوێنەرەوە، پاشان قبووڵی بکە', 'اقرأه ثم اقبله']]},
  recipe:{name:['Recipes and their cost', 'ڕێسیپی و تێچوویان', 'الوصفات وتكلفتها'], steps:{
    items:[['First, your items', 'Add each thing you use once. Its last price comes by itself.'], ['سەرەتا کاڵاکانت', 'هەر شتێک کە بەکاری دەهێنیت جارێک زیاد بکە. دوایین نرخەکەی خۆی دێت.'], ['أولًا موادك', 'أضف كل ما تستخدمه مرة واحدة. يأتي آخر سعر له وحده.']],
    build:[['Build a banana smoothie', 'Add a quarter litre of milk and 125 grams of banana.'], ['پاشان ڕێسیپییەکە', 'کاڵاکان و بڕی هەر یەکێکیان هەڵبژێرە.'], ['ثم الوصفة', 'اختر المواد وكمية كل منها.']],
    cost:[['Check the margin', 'At 3,000 IQD per smoothie, you have 2,000 IQD left after ingredients.'], ['تێچووەکە خۆی حیساب دەکرێت', 'چەندی تێدەچێت، بە چەند دەفرۆشرێت و چەندمان بۆ دەمێنێتەوە.'], ['التكلفة تُحسب وحدها', 'كم يكلّف، وبكم يُباع، وكم يبقى لنا.']]},
    turn:[['Start a new recipe', 'ڕێسیپییەکی نوێ دەست پێ بکە', 'ابدأ وصفة جديدة'], ['Add the banana', 'مۆزەکە زیاد بکە', 'أضف الموز']]},
};
const FILM_LANG = {en:0, ku:1, ar:2};
const fIco = (d, w = 2, fill = 'none')=>`<svg viewBox="0 0 24 24" fill="${fill}" stroke="${fill === 'none' ? 'currentColor' : 'none'}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const F_ICO = {
  bag:fIco('<path d="M6 8h12l1 12H5L6 8Zm3 0V6.5a3 3 0 0 1 6 0V8" stroke="currentColor" stroke-width="1.6"/>', 2, 'currentColor'), clock:fIco('<path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z"/><path d="M12 7v5l3 2" stroke="var(--fp-card)" stroke-width="2"/>', 2, 'currentColor'),
  slip:fIco('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6" stroke="var(--fp-card)" stroke-width="1.8"/>', 2, 'currentColor'), swap:fIco('<path d="M4 8h15l-4-4M20 16H5l4 4"/>', 2.4), grid:fIco('<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>', 2, 'currentColor'),
  spark:fIco('<path d="M12 1.5c.75 5.4 4.6 9.25 10.5 10.5-5.9 1.25-9.75 5.1-10.5 10.5-.75-5.4-4.6-9.25-10.5-10.5C7.4 10.75 11.25 6.9 12 1.5z"/>', 2, '#1FA35C'), plus:fIco('<path d="M12 5v14M5 12h14"/>', 2.4), check:fIco('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 3), arrow:fIco('<path d="M5 12h14M13 6l6 6-6 6"/>', 2.4), up:fIco('<path d="M12 19V5M6 11l6-6 6 6"/>', 2.6),
  cam:fIco('<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.5"/>'), chat:fIco('<path d="M12 4a8 8 0 0 0-7 12l-1 4 4-1a8 8 0 1 0 4-15Z"/>'), book:fIco('<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Zm0 13a3 3 0 0 1 3-3h11"/>'), box:fIco('<path d="M4 8l8-4 8 4v8l-8 4-8-4V8Zm0 0 8 4 8-4M12 12v8"/>'),
  x:fIco('<path d="M6 6l12 12M18 6 6 18"/>', 2.4), play:fIco('<path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l10.6-6.8a.8.8 0 0 0 0-1.4L9.2 4.5a.8.8 0 0 0-1.2.7Z"/>', 2, 'currentColor'), pause:fIco('<path d="M7 5h3.4v14H7zM13.6 5H17v14h-3.4z"/>', 2, 'currentColor'), prev:fIco('<path d="M15 5l-7 7 7 7"/>', 2.6), fwd:fIco('<path d="M9 5l7 7-7 7"/>', 2.6),
  vol:fIco('<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4v-5Z" fill="currentColor"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.6a7.6 7.6 0 0 1 0 10.8"/>'), mute:fIco('<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4v-5Z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
};
/* ---------- The pictures: small copies of the app's own screens ---------- */
function filmScreens(L){
  const e = esc, num = (v, k = '')=>`<bdi data-n="${k}">${e(v)}</bdi>`, money = v=>v.toLocaleString('en-US');
  const top = `<div class="fp-top"><span class="fp-pill"><b>167,000</b><i data-t="ask" class="fp-ask">${F_ICO.spark}${e(L.ask)}</i><i class="fp-me"></i></span></div>`;
  const tabs = on=>`<nav class="fp-tabs">${[['order', F_ICO.bag, L.order], ['history', F_ICO.clock, L.history], ['receipts', F_ICO.slip, L.receipts], ['transfers', F_ICO.swap, L.transfers], ['more', F_ICO.grid, L.more]].map(([k, i, l])=>`<span class="${k === on ? 'on' : ''}" data-t="tab-${k}">${i}<small>${e(l)}</small></span>`).join('')}</nav>`;
  const tabs2 = on=>`<nav class="fp-tabs three">${[['recipes', F_ICO.book, L.recipes], ['items', F_ICO.box, L.itemsTab], ['stock', F_ICO.grid, L.stock]].map(([k, i, l])=>`<span class="${k === on ? 'on' : ''}" data-t="tab-${k}">${i}<small>${e(l)}</small></span>`).join('')}</nav>`;
  const page = (title, body, on, foot = '')=>`${top}<div class="fp-body"><h3>${e(title)}</h3>${body}</div>${foot}${on ? tabs(on) : ''}`;
  const btn = (label, t, cls = 'go', ico = '')=>`<b class="fp-btn ${cls}" data-t="${t}">${ico}<span>${e(label)}</span></b>`;
  const paper = s=>`<div class="fp-paper${s.found ? ' found' : ''}" data-t="paper"><b>${e(L.veg)}</b><small dir="ltr">#4821</small><hr><strong>${e(L.tom)}</strong><span dir="ltr">12 ${e(L.kilo)} × 1,500</span><hr><b class="r">18,000 ${e(L.iqd)}</b><div class="film-code"></div><u></u></div>`;
  const ITEMS = {tom:[L.tom, L.kilo, 'none'], moz:[L.moz, L.kilo, 'low'], ban:[L.ban, L.kilo, 12], bre:[L.bre, L.piece, 30], tea:[L.tea, L.box, 4], cup:[L.cup, L.box, 'low'], tis:[L.tis, L.box, 9]};
  const row = (k, q)=>{ const [n, u, s] = ITEMS[k]; return `<div class="fp-row${q ? ' has' : ''}" data-t="row-${k}"><span><b>${e(n)}</b><small>${e(u)}</small><small class="fp-stock ${typeof s === 'string' ? s : ''}" data-t="stock-${k}">${e(s === 'none' ? L.noneMain : L.inMain(s === 'low' ? 5 : s, u) + (s === 'low' ? ' · ' + L.low : ''))}</small></span>
    <span class="fp-step" dir="ltr"><i>−</i><b>${num(q, 'q-' + k)}</b><i class="p" data-t="plus-${k}">+</i></span></div>`; };
  return {
    order(s){ const q = s.q || {}, keys = s.kind === 'exp' ? ['tea', 'cup', 'tis'] : q.ban ? ['tom','ban','bre'] : ['tom', 'moz', 'bre'], n = Object.values(q).filter(Boolean).length;
      return page(L.order, `<div class="fp-seg" data-on="${s.kind === 'exp' ? 1 : 0}"><i></i><b data-t="k-food">${e(L.food)}</b><b data-t="k-exp">${e(L.exp)}</b></div>
        <div class="fp-hero"><small>${e(L.today)}</small><p>${num(n, 'n')} <span>${e(L.sel(n))}</span></p>${s.toast ? `<em>${e(s.toast)}</em>` : ''}</div>
        <div class="fp-card"><h4>${e(s.kind === 'exp' ? L.clean : L.pinLabel)}</h4>${keys.map(k=>row(k, q[k] || 0)).join('')}</div>`, 'order',
        `<div class="fp-send${n ? ' show' : ''}" data-t="send"><span><b>${e(L.send)}</b><small>${n} ${e(L.sel(n))}</small></span><i>${F_ICO.arrow}</i></div>`); },
    queue(s){ const a = s.sent || 0; const c = (name, items, i)=>`<div class="fp-card fp-sup${a > i ? ' ok' : ''}"><h4>${e(name)}${a > i ? `<em>${F_ICO.check}${e(L.sent)}</em>` : ''}</h4><p>${e(items)}</p>${a > i ? '' : btn(L.wa, 'wa' + i, 'go wide', F_ICO.chat)}</div>`;
      return page(L.sendTo, `<div class="fp-prog"><small>${e(L.of(a, 2))}</small><i style="--p:${a / 2}"></i></div>${c(L.veg, `${L.tom} × 3 ${L.kilo}`, 0)}${c(L.dairy, `${L.moz} × 5 ${L.kilo}`, 1)}`, 'order'); },
    wa(s){ return `<div class="fp-wa"><header>${F_ICO.prev}<i class="fp-me"></i><b>${e(s.second ? L.dairy : L.veg)}</b></header><div class="fp-bub"><p>${e(L.msg)}</p><p>${e(s.second ? L.moz : L.tom)}: ${s.second ? 5 : 3} ${e(L.kilo)}</p>${s.gone ? '<small>9:40 AM ✓✓</small>' : ''}</div><footer><span>${s.gone ? '' : e(L.msg)}</span><i data-t="wasend">${F_ICO.up}</i></footer></div>`; },
    history(){ return page(L.history, `<div class="fp-seg one"><i></i><b>${e(L.order)}</b><b>${e(L.receipts)}</b></div><div class="fp-card fp-pop" data-t="entry"><h4>${e(L.todayAt)}<em>${F_ICO.check}${e(L.sent)}</em></h4>
        <div class="fp-line"><span>${e(L.tom)}</span><b>3 ${e(L.kilo)}</b></div><div class="fp-line"><span>${e(L.moz)}</span><b>5 ${e(L.kilo)}</b></div></div>`, 'history'); },
    receipts(){ return page(L.receipts, `<div class="fp-new" data-t="new"><i>${F_ICO.plus}</i><span><b>${e(t('rrNewReceipt'))}</b><small>${e(t('qdOnlyDraft'))}</small></span></div>`, 'receipts'); },
    /* The phone's own question pages (quick-drafts.js): one question, a big answer, one button. */
    ask(s){
      const head = (q, sub = '')=>`<h3 class="fp-q">${e(q)}</h3>${sub ? `<p class="fp-sub">${sub}</p>` : ''}`, opt = (n, sub, k)=>`<div class="fp-opt" data-t="${k}"><b>${e(n)}</b>${sub ? `<small>${e(sub)}</small>` : ''}</div>`;
      const pad = k=>`<div class="fp-pad" dir="ltr">${['1','2','3','4','5','6','7','8','9',k,'0','⌫'].map(x=>`<b data-t="key-${x}">${x}</b>`).join('')}</div>`, big = (v, u)=>`<div class="fp-num" data-t="num"><bdi>${num(v || '0', 'v')}</bdi> <small>${e(u)}</small></div>`;
      const find = `<div class="fp-find">${fIco('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.500 4.500"/>')}${e(t(s.p === 'sup' ? 'qdFindSupplier' : 'qdFindItem'))}</div>`, mv = s.kind === 'move', name = mv ? L.moz : L.tom;
      const body = {
        photo:()=>head(t('qdPhotoQ'), e(t('qdPhotoSub'))) + `<div class="fp-photo" data-t="shoot">${s.photo ? paper({}) : `<i></i><span>${F_ICO.cam}</span><b>${e(t('qdTakePhoto'))}</b>`}</div>` + btn(t(s.photo ? 'qdNext' : 'qdSkip'), 'continue', s.photo ? 'go wide' : 'wide'),
        sup:()=>head(t('qdWho')) + find + `<div class="fp-card fp-list">${opt(L.veg, '', 'sup0')}${opt(L.dairy, '', 'sup1')}${opt(L.bak, '', 'sup2')}</div>`,
        item:()=>head(t(mv ? 'qdWhatMove' : 'qdWhatBuy')) + find + `<div class="fp-card fp-list">${mv ? opt(L.moz, L.inMain(18, L.kilo), 'it-moz') + opt(L.tom, L.inMain(9, L.kilo), 'it-tom') + opt(L.oil, L.inMain(6, L.box), 'it-oil') : opt(L.tom, '', 'it-tom') + opt(L.ban, '', 'it-ban') + opt(L.milk, '', 'it-milk')}</div>${s.n ? btn(t('qdDone'), 'done', 'go wide') : ''}`,
        amt:()=>head(t('qdHowMuch'), e(name)) + big(s.x, L.kilo) + `<p class="fp-hint" data-t="hint">${mv ? e(L.inMain(18 - (+s.x || 0), L.kilo)) : ''}</p>` + pad('.') + btn(mv ? t('qdAddTo')(L.piz) : t('qdNext'), 'next', 'go wide' + (s.x ? '' : ' off')),
        price:()=>head(t('qdCost'), e(L.tom) + ' · ' + e((s.qty || 12) + ' ' + L.kilo)) + big(s.x ? money(+s.x) : '', L.iqd) + `<p class="fp-hint" data-t="hint">${+s.x >= 1200 ? e(t('qdEachIs')(money(Math.round(+s.x / 12)) + ' ' + L.iqd, L.kilo)) : ''}</p>` + `<div class="film-price"><div class="fp-seg" data-on="0"><i></i><b>${e(t('qdAll'))}</b><b>${e(t('qdEach')(L.kilo))}</b></div><div class="fp-seg" data-on="0"><i></i><b>IQD</b><b>$</b></div></div>` + pad('000') + btn(t('qdAddReceipt'), 'next', 'go wide' + (s.x ? '' : ' off')),
        inv:()=>head(t('qdInvoice'), e(t('qdInvoiceSub'))) + `<div class="fp-num" dir="ltr">#<bdi>${num(s.x || '', 'v')}</bdi></div>` + pad('') + btn(t('qdSave'), 'next', 'go wide' + (s.x ? '' : ' off')),
        saved:()=>`<div class="fp-saved" data-t="saved"><i>${F_ICO.check}</i><h3>${e(t('qdSaved'))}</h3><p>${e(t('qdOnlyDraft'))}</p></div>`}[s.p]();
      return `<div class="fp-asktop"><i>${F_ICO.prev}</i><b>${e(mv ? t('qdTo')(L.piz) : s.p === 'photo' || s.p === 'sup' ? t('rrNewReceipt') : L.veg)}</b></div><div class="fp-body fp-ask-b">${body}</div>`; },
    /* The same drafts on the computer, sent together, then followed until Rico is done. */
    pc(s){ const mv = s.kind === 'move', line = mv ? [L.main + (document.documentElement.dir === 'rtl' ? ' ← ' : ' → ') + L.piz, L.moz + ' · 4 ' + L.kilo] : [L.veg, '#4821 · 18,000 ' + L.iqd], ST = {way:mv ? L.moving : L.filling, review:L.ready, saved:mv ? L.moved : L.saved};
      return `<div class="fp-desk"><div class="fp-win"><header><i></i><i></i><i></i></header><h3>${e(mv ? L.transfers : L.receipts)}</h3><h4>${e(t(mv ? 'qdTransfersPhone' : 'qdReceiptsPhone'))}</h4>
        <div class="fp-card"><div class="fp-pcl"><b>${e(line[0])}</b><small>${e(line[1])}</small>${s.st ? `<em class="${s.st}" data-t="state">${s.st === 'saved' ? F_ICO.check : s.st === 'way' ? '<u class="fp-spin"></u>' : ''}${e(ST[s.st])}</em>` : ''}</div>
        ${s.st && !mv ? `<div class="fp-shot${s.st === 'way' ? ' typing' : ''}" data-t="shot"><small>${e(L.rrForm)}</small><span>${e(L.tom)}</span><span dir="ltr">12 ${e(L.kilo)} × 1,500</span><b>${s.st === 'way' ? '' : '18,000'}</b></div>` : ''}
        ${!s.st ? btn(t('qdSendAll')(1), 'sendall', 'go wide', F_ICO.check) : s.st === 'review' ? btn(L.approve, 'approve', 'go wide', F_ICO.check) : ''}</div></div><b class="fp-stand"></b></div>`; },
    cam(s){ return `<div class="fp-cam">${paper(s)}<div class="fp-shut" data-t="shutter"></div>${s.flash ? '<div class="fp-flash"></div>' : ''}</div>`; },
    move(s){ return page(L.transfers, `<h4 class="fp-wq">${e(t('qdWhereTo'))}</h4><p class="fp-sub" data-t="from">${e(t('qdFrom')(L.main))}</p><div class="fp-zones">${[L.piz, L.keb, L.bak, L.grill].map((x, i)=>`<div class="${s.n && !i ? 'has' : ''}" data-t="z${i}"><b>${e(x)}</b>${s.n && !i ? `<small>${e(L.items1(s.n))}</small>` : ''}</div>`).join('')}</div>`, 'transfers'); },
    chat(s){ return `<div class="fp-top c"><span class="fp-pill">${F_ICO.spark}<b>Rico</b></span></div><div class="fp-body fp-chat">${s.said ? `<p class="fp-you">${e(L.q1)}</p>` : `<div class="fp-hi">${F_ICO.spark}<h3>${e(L.hello)}</h3></div>`}
        ${s.think ? `<p class="fp-think"><u></u><u></u><u></u></p>` : ''}${s.ans ? `<p class="fp-ans">${e(L.a1)}</p><div class="fp-card fp-pop" data-t="list"><div class="fp-line"><span>${e(L.tom)}</span><b>6 ${e(L.kilo)}</b></div><div class="fp-line"><span>${e(L.ban)}</span><b>4 ${e(L.kilo)}</b></div>${s.ok ? `<p><em class="saved">${F_ICO.check}${e(L.added)}</em></p>` : btn(L.addTo, 'apply', 'go wide')}</div>` : ''}</div>
        <div class="fp-msg" data-t="msg"><span data-type class="${s.text ? '' : 'ph'}">${e(s.text || L.ph)}</span><i data-t="ask-send">${F_ICO.up}</i></div>`; },
    ritems(s){ const r = (n, u, p, t)=>`<div class="fp-line big" data-t="${t}"><span>${e(n)}</span><b>${num(money(p), t)} <small>${e(L.iqd)} ${e(L.per)} ${e(u)}</small></b></div>`;
      return `${top}<div class="fp-body"><h3>${e(L.itemsTab)}</h3><div class="fp-card">${r(L.milk, L.liter, 2000, 'rmilk')}${s.ban ? r(L.ban, L.kilo, 4000, 'rban') : ''}</div>${btn(L.add, 'radd', s.ban ? 'wide' : 'go wide', F_ICO.plus)}</div>${tabs2('items')}`; },
    recipe(s){ return `${top}<div class="fp-body"><h3>${e(s.list ? L.recipes : L.shake)}</h3>${s.list ? btn(L.newRec, 'rnew', 'go wide', F_ICO.plus) : `<div class="fp-card">${[['milk', L.milk, L.ban, s.m, '¼ ' + L.liter], ['ban', L.ban, '', s.b, '125 g']].map(([k, n, , on, q])=>`<div class="fp-line big" data-t="ing-${k}"><span>${e(n)}</span>${on ? `<b class="fp-pop">${e(q)}</b>` : `<i class="fp-add sm" data-t="add-${k}">${F_ICO.plus}</i>`}</div>`).join('')}</div>
        <div class="fp-hero cost" data-t="cost"><div><small>${e(L.costs)}</small><b>${num(money((s.m ? 500 : 0) + (s.b ? 500 : 0)), 'c')}</b></div><div><small>${e(L.sells)}</small><b>${s.sell ? num('3,000', 's') : '0'}</b></div><div class="k"><small>${e(L.keep)}</small><b>${s.sell ? num('2,000', 'k') : '0'} ${e(L.iqd)}</b></div></div>`}</div>${tabs2('recipes')}`; },
  };
}
/* ---------- The movies: d is how long a step stays, z where the camera looks ---------- */
const FILMS = [
  {id:'order', role:'order', hue:['#2E7D5F', '#0E3A31'], poster:{v:'order', q:{tom:3, moz:5, bre:30}}, steps:[
    ['count', 6200, {v:'order', q:{}}, async f=>{ await f.cam('row-tom', 1.32); for(let i = 1; i < 4; i++) await f.tap('plus-tom', {q:{tom:i}}, i === 1 ? 700 : 170); await f.cam(null); }],
    ['swipe', 4600, {v:'order', q:{tom:3}}, async f=>{ await f.cam('row-moz', 1.25); await f.swipe('row-moz', {q:{tom:3, moz:5}}); }],
    ['stock', 6000, {v:'order', q:{tom:3, moz:5}}, async f=>{ await f.cam('stock-tom', 1.7); await f.look('stock-tom'); await f.sleep(900); await f.cam('stock-moz', 1.7); await f.look('stock-moz'); }],
    ['kind', 5400, {v:'order', q:{tom:3, moz:5}}, async f=>{ await f.cam('k-exp', 1.2); await f.tap('k-exp', {kind:'exp'}); await f.cam(null); await f.sleep(1100); await f.tap('k-food', {kind:'food'}); }],
    ['send', 4200, {v:'order', q:{tom:3, moz:5}}, async f=>{ await f.cam('send', 1.22); await f.tap('send', {v:'queue', sent:0}); await f.cam(null); }],
    ['wa', 7000, {v:'queue', sent:0}, async f=>{ await f.tap('wa0', {v:'wa'}); await f.sleep(900); await f.tap('wasend', {gone:1}); f.sound('sent'); await f.sleep(800); f.set({v:'queue', sent:1, gone:0}); await f.sleep(500); await f.tap('wa1', {v:'wa', second:1}); await f.tap('wasend', {gone:1}); f.sound('sent'); f.set({v:'queue', sent:2}); }],
    ['hist', 4200, {v:'queue', sent:2}, async f=>{ await f.tap('tab-history', {v:'history'}); await f.cam('entry', 1.15); }]],
    turn:{s:{v:'order', q:{}}, go:[['plus-tom', {q:{tom:1}}, 0], ['plus-tom', {q:{tom:2}}, 0], ['send', {v:'queue', sent:0}, 1], ['wa0', {sent:1}, 2]]}},
  {id:'receipt', role:'receipts', hue:['#C8823A', '#4A2612'], poster:{v:'cam', found:1}, steps:[
    ['neu', 3800, {v:'receipts'}, async f=>{ await f.tap('new', {v:'ask', p:'photo'}); }],
    ['photo', 5600, {v:'ask', p:'photo'}, async f=>{ await f.tap('shoot', {v:'cam'}); await f.sleep(500); f.set({found:1}); f.sound('soft'); await f.sleep(900); await f.tap('shutter', {flash:1}); f.sound('shot'); await f.sleep(420); f.set({v:'ask', p:'photo', photo:1, flash:0}); await f.sleep(340); await f.tap('continue', {p:'sup'}); }],
    ['sup', 3400, {v:'ask', p:'sup'}, async f=>{ await f.tap('sup0', {p:'item'}); }],
    ['item', 6200, {v:'ask', p:'item'}, async f=>{ await f.tap('it-tom', {p:'amt', x:''}); await f.keys('12'); await f.sleep(300); await f.tap('next', {p:'price', x:''}); }],
    ['price', 6800, {v:'ask', p:'price', x:''}, async f=>{ await f.keys(['1', '8', '000']); await f.look('hint'); await f.tap('next', {p:'item', n:1}); }],
    ['save', 6800, {v:'ask', p:'item', n:1}, async f=>{ await f.tap('done', {p:'inv', x:''}); await f.keys('4821'); await f.tap('next', {p:'saved'}); f.sound('sent'); }],
    ['pc', 4600, {v:'pc'}, async f=>{ await f.look('sendall'); await f.tap('sendall', {st:'way'}); f.away(); f.sound('sent'); }],
    ['ok', 6400, {v:'pc', st:'way'}, async f=>{ await f.sleep(1500); f.set({st:'review'}); f.sound('notify'); await f.look('shot'); await f.tap('approve', {st:'saved'}); f.sound('sent'); }]],
    turn:{s:{v:'receipts'}, go:[['new', {v:'ask', p:'photo'}, 0], ['continue',{p:'sup'},4], ['sup0', {p:'item'}, 1], ['it-tom', {p:'amt', x:''}, 2], ['key-5', {x:'5'}, 3], ['next', {p:'price',x:'',qty:5}, 3]]}},
  {id:'move', role:'transfers', hue:['#2F7FA8', '#0F2C44'], poster:{v:'move', n:3}, steps:[
    ['to', 4400, {v:'move', kind:'move'}, async f=>{ await f.look('from'); await f.tap('z0', {v:'ask', p:'item'}); }],
    ['item', 6400, {v:'ask', kind:'move', p:'item'}, async f=>{ await f.tap('it-moz', {p:'amt', x:''}); await f.keys('4'); await f.look('hint'); await f.tap('next', {p:'saved'}); f.sound('sent'); }],
    ['again', 4400, {v:'move', kind:'move', n:1}, async f=>{ await f.look('z0'); await f.sleep(300); f.set({n:2}); f.sound('soft'); await f.sleep(700); f.set({n:3}); f.sound('soft'); }],
    ['pc', 4400, {v:'pc', kind:'move'}, async f=>{ await f.look('sendall'); await f.tap('sendall', {st:'way'}); f.away(); f.sound('sent'); }],
    ['done', 4800, {v:'pc', kind:'move', st:'way'}, async f=>{ await f.look('state'); await f.sleep(800); f.set({st:'saved'}); f.sound('notify'); await f.sleep(700); }]],
    turn:{s:{v:'move', kind:'move'}, go:[['z0', {v:'ask', p:'item'}, 0], ['it-moz', {p:'amt', x:''}, 1], ['key-4', {x:'4'}, 2], ['next', {p:'saved'}, 3]]}},
  {id:'rico', role:'assistant', hue:['#1FA35C', '#083A24'], poster:{v:'chat', said:1, ans:1}, steps:[
    ['open', 4000, {v:'order', q:{}}, async f=>{ await f.cam('ask', 1.45); await f.tap('ask', {v:'chat'}); await f.cam(null); }],
    ['type', 5200, {v:'chat'}, async f=>{ await f.cam('msg', 1.15); await f.type('text', f.L.q1); await f.tap('ask-send', {said:1, text:'', think:1}); await f.cam(null); }],
    ['ans', 4600, {v:'chat', said:1, think:1}, async f=>{ await f.sleep(1250); f.set({think:0, ans:1}); f.sound('rico'); await f.cam('list',1.38); }],
    ['ok', 6400, {v:'chat', said:1, ans:1}, async f=>{ await f.cam('list', 1.2); await f.look('list'); await f.sleep(500); await f.tap('apply', {ok:1}); f.sound('sent'); await f.sleep(1000); await f.cam(null); f.set({v:'order', q:{tom:6, ban:4}, toast:f.L.added}); }]],
    turn:{s:{v:'order', q:{}}, go:[['ask', {v:'chat', text:'q1'}, 0], ['ask-send', {said:1, text:'', ans:1}, 1], ['apply', {ok:1}, 2]]}},
  {id:'recipe', role:'recipes', hue:['#A8506E', '#3A1526'], poster:{v:'recipe', m:1, b:1, sell:1}, steps:[
    ['items', 4800, {v:'ritems'}, async f=>{ await f.tap('radd', {ban:1}); await f.cam('rban', 1.35); await f.look('rban'); }],
    ['build', 6200, {v:'recipe', list:1}, async f=>{ await f.tap('rnew', {list:0}); await f.cam('ing-ban', 1.25); await f.tap('add-milk', {m:1}); await f.tap('add-ban', {b:1}); }],
    ['cost', 5600, {v:'recipe', m:1, b:1}, async f=>{ await f.cam('cost', 1.25); await f.look('cost'); f.set({sell:1}); f.sound('soft'); await f.sleep(900); await f.look('cost'); }]],
    turn:{s:{v:'recipe', list:1}, go:[['rnew', {list:0, m:1}, 0], ['add-ban', {b:1, sell:1}, 1]]}},
];
const filmSecs = f=>Math.round(f.steps.reduce((n, s)=>n + s[1], 0) / 1000);
const filmDir = lang=>lang === 'en' ? 'ltr' : 'rtl';
/* The list of movies, each with a still from it. watched: ids; roles: what this person can open (null: all). */
function filmLibrary(lang, {roles = null, watched = []} = {}){
  const L = FILM_TEXT[lang] || FILM_TEXT.en, S = filmScreens(L), n = FILM_LANG[lang] || 0;
  return `<div class="fl" dir="${filmDir(lang)}">${FILMS.filter(f=>!roles || roles.includes(f.role)).map(f=>{ const seen = watched.includes(f.id);
    return `<button type="button" class="fl-card" data-film="${f.id}"><span class="fl-pic" style="--a:${f.hue[0]};--b:${f.hue[1]}" aria-hidden="true"><span class="fp" inert>${S[f.poster.v](f.poster)}</span><i class="fl-play">${F_ICO.play}</i></span>
      <span class="fl-text"><b>${esc(FILM_CAP[f.id].name[n])}</b><small>${esc(L.secs(filmSecs(f)))}${seen ? ` · <em>${F_ICO.check}${esc(L.watched)}</em>` : ''}</small></span></button>`; }).join('')}</div>`;
}
/* ---------- The player ---------- */
let filmMuted = false, filmContext, filmBuffer, filmSamples;
function filmFoley(){
  const active = new Set();
  let index = 0;
  function unlock(){
    if(filmMuted) return;
    try{
      filmContext ||= new AudioContext();
      if(filmContext.state !== 'running') filmContext.resume().catch(()=>{});
      if(!filmBuffer) filmBuffer = fetch('learn-foley.wav').then(r=>r.arrayBuffer())
        .then(data=>filmContext.decodeAudioData(data)).then(buffer=>{ filmSamples = buffer; }).catch(()=>{ filmBuffer = null; });
    }catch{ /* The captions and touch cues also work silently. */ }
  }
  unlock();
  const stop = ()=>{ for(const source of active) source.stop(); active.clear(); };
  const play = key=>{
    const ctx = filmContext;
    if(filmMuted || ctx?.state !== 'running' || document.hidden) return;
    const swipe = key === 'step' || key === 'swipe';
    const pop = ['sent','rico','notify','soft'].includes(key);
    const level = {key:.17, tap:.38, shot:.48, sent:.38, notify:.32, rico:.3, soft:.18, swipe:.17, step:.09, no:.12}[key];
    const offset = swipe ? 1.28 : pop ? 1.93 : [0,.64,.32,.96][index++ % 4];
    // Drop missed cues on slow connections instead of playing them out of sync.
    if(!filmSamples) return;
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = filmSamples;
    source.playbackRate.value = {step:1.35,soft:1.16,sent:.86,shot:.82,no:.74}[key] || 1;
    gain.gain.value = level;
    source.connect(gain).connect(ctx.destination);
    active.add(source);
    source.onended = ()=>active.delete(source);
    source.start(0, offset, swipe ? .65 : .32);
  };
  return {play, stop, unlock};
}
function filmOpen(id, {lang = 'en', roles = null, onWatched = ()=>{}, onClose = ()=>{}, host = document.body} = {}){
  const list = FILMS.filter(f=>!roles || roles.includes(f.role)), film = list.find(f=>f.id === id) || list[0];
  if(!film) return null;
  const L = FILM_TEXT[lang] || FILM_TEXT.en, S = filmScreens(L), cap = FILM_CAP[film.id], n = FILM_LANG[lang] || 0;
  const back = document.activeElement, el = document.createElement('div');
  el.dataset.lesson = film.id; el.className = 'film'; el.dir = filmDir(lang); el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', cap.name[n]);
  el.style.cssText = `--a:${film.hue[0]};--b:${film.hue[1]}`;
  const ib = (k, ico, label)=>`<button type="button" class="film-ib" data-f="${k}" aria-label="${esc(label)}">${ico}</button>`;
  el.innerHTML = `<header class="film-top"><div class="film-bars">${film.steps.map((s, i)=>`<button type="button" data-f-step="${i}" aria-label="${esc(L.step(i + 1, film.steps.length))}"><i></i></button>`).join('')}</div>
      <b class="film-name">${esc(cap.name[n])}</b>${ib('sound', filmMuted ? F_ICO.mute : F_ICO.vol, filmMuted ? L.soundOff : L.soundOn)}${ib('close', F_ICO.x, L.close)}</header>
    <div class="film-stage"><div class="film-phone"><div class="film-lens"><div class="film-screen"><div class="film-world"><div class="fp"></div><i class="film-finger" aria-hidden="true"></i></div></div></div></div></div>
    <section class="film-side"><div class="film-cap" aria-live="polite"></div><div class="film-ctl" dir="${el.dir}">${ib('prev', F_ICO.prev, L.back)}${ib('play', F_ICO.pause, L.pause)}${ib('next', F_ICO.fwd, L.next)}</div></section>`;
  host.appendChild(el);
  const q = x=>el.querySelector(x), world = q('.film-world'), fp = q('.fp'), finger = q('.film-finger'), capEl = q('.film-cap'), bars = [...el.querySelectorAll('[data-f-step]>i')];
  let st = {}, at = 0, token = 0, playing = true, mode = 'film', raf = 0, last = 0, waits = [], gone = 0, turnAt = 0, closed = false;

  // One small recording, decoded once. Keep the sound clock tied to visible actions.
  const mix = filmFoley();
  const sound = mix.play;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lens = q('.film-lens');
  const stage = q('.film-stage');
  const resetLens = ()=>{ lens.style.transform = ''; };
  const focus = (t, zoom = 1.4)=>{
    const p = place(t);
    if(!p || reduced || st.v === 'pc') return resetLens();
    const k = Number(q('.film-phone').style.getPropertyValue('--k')) || 1;
    const z = Math.min(zoom, (stage.clientWidth - 12) / (316 * k));
    const limit = (z - 1) * 320;
    const dy = Math.max(-limit, Math.min(limit, (312 - p.y) * z));
    lens.style.transform = `translateY(${dy}px) scale(${z})`;
  };

  const stop = Symbol('stop');
  const sleep = ms=>{ const my = token; return new Promise((ok, no)=>waits.push({ms, ok:()=>my === token && !closed ? ok() : no(stop), my})); };
  const target = t=>fp.querySelector(`[data-t="${t}"]`);
  const place = t=>{ const a = target(t), w = world.getBoundingClientRect(); if(!a) return null; const r = a.getBoundingClientRect(), k = w.width / world.offsetWidth; return {x:(r.left - w.left + r.width / 2) / k, y:(r.top - w.top + r.height / 2) / k, w:r.width / k}; };
  const paint = view=>{
    const was = Object.fromEntries([...fp.querySelectorAll('[data-n]')].map(x=>[x.dataset.n, x.textContent]));
    fp.innerHTML = S[st.v](st.text === 'q1' ? {...st, text:L.q1} : st);  if(el.classList.contains('film-pc') !== (st.v === 'pc')){ el.classList.toggle('film-pc', st.v === 'pc'); fit(); }
    if(view){
      resetLens();
      finger.classList.remove('on');
      if(!reduced) fp.animate([{opacity:0, transform:'translateY(14px) scale(.97)'}, {opacity:1, transform:'none'}], {duration:410,easing:'cubic-bezier(.2,.8,.2,1)'});
      return;
    }
    if(typeof tickNumber === 'function') fp.querySelectorAll('[data-n]').forEach(x=>{ const o = was[x.dataset.n]; if(o != null && o !== x.textContent) tickNumber(x, o, x.textContent, undefined, false); });
  };
  const set = p=>{
    const v = st.v;
    const swipe = fp.querySelector('.fp-swipe')?.dataset.t;
    const firstItem = p.q && !Object.values(st.q || {}).some(Boolean);
    const prev = p.kind && fp.querySelector('.fp-seg i')?.getBoundingClientRect();
    st = {...st, ...p};
    paint(st.v !== v || !!p.p);
    if(reduced) return;
    const segment = prev && fp.querySelector('.fp-seg i');
    if(segment){
      const rect = segment.getBoundingClientRect();
      segment.animate([{translate:((prev.x - rect.x) * segment.offsetWidth / rect.width) + 'px'}, {translate:'0px'}], {duration:400,easing:'cubic-bezier(.2,.95,.22,1.1)'});
    }

    if(swipe) target(swipe)?.animate([{translate:el.dir === 'rtl' ? '-70px' : '70px'}, {translate:'0px'}], {duration:510,easing:'cubic-bezier(.17,1.16,.38,1)'});
    if(firstItem) target('send')?.animate([{opacity:0,translate:'0 16px'}, {opacity:1,translate:'0 0'}], {duration:380,easing:'ease-out'});
    if(p.ans || p.ok || p.st || p.sell) fp.querySelector('.fp-ans,.fp-pcl,.cost')?.animate([{opacity:.1,translate:'0 8px'}, {opacity:1,translate:'0 0'}], {duration:350});
   };
  const f = {L, sleep, sound, set, away:()=>finger.classList.remove('on'),
    async cam(t, z){ if(t) focus(t, z); else resetLens(); await sleep(t ? 500 : 300); },
    async go(t, ms = 480){ focus(t.startsWith('key-') ? 'key-5' : t, t.startsWith('key-') ? 1.18 : 1.46); const p = place(t); if(!p) return; finger.style.transitionDuration = ms + "ms,160ms,160ms"; finger.style.transform = `translate(${p.x}px,${p.y}px)`; finger.classList.add('on'); await sleep(ms + 60); },
    async tap(t, p, ms){ await f.go(t, ms); finger.classList.add('down'); target(t)?.classList.add('fp-hit'); sound(t.startsWith('key-') ? 'key' : 'tap'); await sleep(110); finger.classList.remove('down'); if(p) set(p); await sleep(p?.v || p?.p ? 440 : 130); },
    // A number typed on the pad, key by key.
    async keys(v){ for(const k of v) await f.tap('key-' + k, {x:(st.x || '') + k}, 185); },
    // Something to read: a ring around it, with the finger beside it, never on the words.
    async look(t){ focus(t, 1.52); finger.classList.remove('on'); target(t)?.classList.add('fp-ring'); sound('soft'); await sleep(900); target(t)?.classList.remove('fp-ring'); },
    async swipe(t, p){ await f.go(t, 600); const r = target(t), k = el.dir === 'rtl' ? -1 : 1, w = place(t); finger.classList.add('down'); await sleep(140);
      sound('swipe'); finger.style.transitionDuration = '520ms'; finger.style.transform = `translate(${w.x + 88 * k}px,${w.y}px)`; r.classList.add('fp-swipe'); r.style.transform = `translateX(${70 * k}px)`; await sleep(560); finger.classList.remove('down'); sound('soft'); set(p); await sleep(300); },
    async type(k, text){ for(let i = 1; i <= text.length; i++){ st[k] = text.slice(0, i); const x = fp.querySelector('[data-type]'); if(x){ x.textContent = st[k]; x.classList.remove('ph'); } if(i % 2) sound('key'); await sleep(k === 'inv' ? 190 : 58); } await sleep(260); }};

  const say = (title, text, extra = '')=>{
    const label = mode === 'film' ? L.step(at + 1,film.steps.length) : mode === 'turn' ? L.turn : cap.name[n];
    capEl.innerHTML = `<div class="film-words"><small class="film-index">${mode === 'end' ? F_ICO.check : F_ICO[{order:'bag',receipt:'slip',move:'swap',rico:'spark',recipe:'book'}[film.id]]}${esc(label)}</small>${title ? `<h2>${esc(title)}</h2>` : ''}<p>${esc(text)}</p>${extra}</div>`; };
  const btn = (k, label, go)=>`<button type="button" class="film-btn${go ? ' go' : ''}" data-f="${k}">${esc(label)}</button>`;
  const rest = ()=>{ token++; const w = waits; waits = []; w.forEach(x=>x.ok()); resetLens(); mix.stop(); finger.className = 'film-finger'; el.classList.remove('film-turn', 'film-end'); fp.onclick = null; };
  const setPlaying = on=>{ playing = on; on ? mix.unlock() : mix.stop(); const b = q('[data-f=play]'); b.innerHTML = on ? F_ICO.pause : F_ICO.play; b.setAttribute('aria-label', on ? L.pause : L.play); el.classList.toggle('paused', !on); stage.getAnimations?.({subtree:true}).forEach(a=>{ try{ on ? a.play() : a.pause(); }catch{} }); };
  async function playStep(i){
    rest(); mode = 'film'; at = i; gone = 0; const my = token, [key, , s, run] = film.steps[i];
    bars.forEach((b, k)=>{ b.parentElement.setAttribute('aria-current', k === i ? 'step' : 'false'); b.style.transform = `scaleX(${k < i ? 1 : 0})`; });
    const v = st.v; st = {...s}; if(!playing) setPlaying(true); paint(v !== st.v);
    say(...cap.steps[key][n]); if(i) sound('step');
    try{ await sleep(i ? 540 : 740); await run(f); finger.classList.remove('on'); await new Promise((ok, no)=>{ const wait = ()=>my !== token || closed ? no(stop) : gone >= film.steps[i][1] ? ok() : sleep(80).then(wait, no); wait(); }); bars[i].style.transform = 'scaleX(1)'; i + 1 < film.steps.length ? playStep(i + 1) : playTurn(); }
    catch(e){ if(e !== stop) throw e; }
  }
  /* The person's turn: the same screen, the right part glows, and only that press moves on. */
  function playTurn(){
    rest(); mode = 'turn'; turnAt = 0; st = {...film.turn.s}; paint(true); el.classList.add('film-turn'); bars.forEach(b=>b.style.transform = 'scaleX(1)');
    const glow = ()=>{ const t = target(film.turn.go[turnAt][0]); fp.querySelector('.fp-glow')?.classList.remove('fp-glow'); t?.classList.add('fp-glow'); };
    const words = k=>say(cap.turn[k][n], L.turnS, btn('finish', L.skip));
    words(0); glow(); sound('soft');
    fp.onclick = ev=>{
      const [t, p] = film.turn.go[turnAt], hit = target(t);
      const r = hit?.getBoundingClientRect(), near = r && ev.clientX > r.left - 14 && ev.clientX < r.right + 14 && ev.clientY > r.top - 14 && ev.clientY < r.bottom + 14;
      if(!near){ sound('no'); const x = q('.film-words p'); x.textContent = L.nope; hit?.classList.remove('fp-glow'); void fp.offsetWidth; hit?.classList.add('fp-glow'); return; }
      sound('tap'); set(p); turnAt++;
      if(turnAt >= film.turn.go.length){ fp.onclick = null; const my = token; sound('sent'); setTimeout(()=>{ if(my === token && !closed) finish(); }, 1100); return; }
      const k = film.turn.go[turnAt][2]; if(k != null) words(k); requestAnimationFrame(glow);
    };
  }
  function finish(){
    rest(); mode = 'end'; el.classList.add('film-end'); bars.forEach(b=>b.style.transform = 'scaleX(1)'); onWatched(film.id);
    const nx = list[list.indexOf(film) + 1];
    say(L.good, L.goodS, `<div class="film-acts">${nx ? btn('nextfilm', L.nextFilm, true) : btn('close', L.done, true)}${btn('again', L.again)}${nx ? btn('close', L.done) : ''}</div>`);
    sound('notify'); q('.film-btn.go')?.focus({preventScroll:true});
  }
  const hush = ()=>{ if(document.hidden) mix.stop(); };
  document.addEventListener('visibilitychange', hush);
  const close = ()=>{ if(closed) return; closed = true; document.removeEventListener('visibilitychange', hush); mix.stop(); observer.disconnect(); token++; const w = waits; waits = []; w.forEach(x=>x.ok()); cancelAnimationFrame(raf); document.removeEventListener('keydown', keys, true); el.classList.add('out'); setTimeout(()=>el.remove(), 260); back?.focus?.({preventScroll:true}); onClose(); };
  const move = d=>{ if(mode === 'film'){ const i = at + d; i >= film.steps.length ? playTurn() : playStep(Math.max(0, i)); } else if(d < 0) playStep(film.steps.length - 1); else finish(); };
  el.addEventListener('click', ev=>{
    const b = ev.target.closest('[data-f],[data-f-step]'); if(!b) return;
    if(b.dataset.fStep != null) return playStep(+b.dataset.fStep);
    ({close, prev:()=>move(-1), next:()=>move(1), again:()=>playStep(0), finish, play:()=>mode === 'film' ? setPlaying(!playing) : playStep(0),
      sound:()=>{ filmMuted = !filmMuted; filmMuted ? mix.stop() : mix.unlock(); b.innerHTML = filmMuted ? F_ICO.mute : F_ICO.vol; b.setAttribute('aria-label', filmMuted ? L.soundOff : L.soundOn); },
      nextfilm:()=>{ const nx = list[list.indexOf(film) + 1]; close(); filmOpen(nx.id, {lang, roles, onWatched, onClose, host}); }})[b.dataset.f]?.();
  });
  function keys(ev){
    const k = ev.key; if(!['Escape', ' ', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(k)) return;
    if(k === 'Tab'){ const a = [...el.querySelectorAll('button')].filter(x=>x.offsetParent), i = a.indexOf(document.activeElement); ev.preventDefault(); a[(i + (ev.shiftKey ? -1 : 1) + a.length) % a.length]?.focus(); return; }
    if(k === ' ' && document.activeElement?.matches?.('.film button')) return;
    ev.preventDefault(); ev.stopPropagation();
    if(k === 'Escape') close(); else if(k === ' ') mode === 'film' && setPlaying(!playing); else move((k === 'ArrowRight') === (el.dir !== 'rtl') ? 1 : -1);
  }
  document.addEventListener('keydown', keys, true);
  const loop = now=>{ raf = requestAnimationFrame(loop); const dt = Math.min(60, now - last); last = now; if(document.hidden || !playing && mode === 'film') return;
    if(mode === 'film'){ gone += dt; bars[at].style.transform = `scaleX(${Math.min(.98, gone / film.steps[at][1])})`; }

    for(const w of [...waits]) if((w.ms -= dt) <= 0){ waits.splice(waits.indexOf(w), 1); w.ok(); } };
  // The phone fits its place exactly, whatever the screen.
  const fit = ()=>{ const s = q('.film-stage').getBoundingClientRect(); q('.film-phone').style.setProperty('--k', Math.max(.1, Math.min(st.v === 'pc' ? 1.65 : 1.25, (s.height - 8) / (st.v === 'pc' ? 470 : 640), (s.width - 24) / 316))); };
  const observer = new ResizeObserver(()=>el.isConnected && fit()); observer.observe(q('.film-stage')); fit();
  last = performance.now(); raf = requestAnimationFrame(loop); q('[data-f=play]').focus({preventScroll:true}); playStep(0);
  return {el, close, go:playStep, turn:playTurn, finish, state:()=>({mode, at, playing, st})};
}
if(typeof globalThis !== 'undefined') Object.assign(globalThis, {FILMS, FILM_TEXT, FILM_CAP, filmOpen, filmLibrary, filmSecs});

/* ---------- In the app ---------- */
/* What someone watched is kept on their account, so it follows them to another phone. */
const filmRoles = ()=>['order', 'receipts', 'transfers', 'assistant', 'recipes'].filter(v=>canOpen(v));
const filmsWatched = ()=>[...new Set([...(state.settings?.filmsWatched || []), ...(lget('films:' + state.account) || [])])];
function filmWatched(id){
  const all = [...new Set([...filmsWatched(), id])];
  lset('films:' + state.account, all);
  if(!(state.settings?.filmsWatched || []).includes(id)) setSetting('filmsWatched', all);
}
function openFilmLibrary(){
  const L = FILM_TEXT[state.lang] || FILM_TEXT.en;
  const {el} = openKitchenSheet('film-sheet', `<div class="sel-title">${esc(L.lib)}</div><p class="notif-sub">${esc(L.libS)}</p><div data-films></div>`, L.lib);
  const paint = ()=>{ const box = el.querySelector('[data-films]'); if(!box) return; box.innerHTML = filmLibrary(state.lang, {roles:filmRoles(), watched:filmsWatched()});
    box.querySelectorAll('[data-film]').forEach(b=>b.onclick = ()=>filmOpen(b.dataset.film, {lang:state.lang, roles:filmRoles(), onWatched:filmWatched, onClose:paint})); };
  paint();
}
/* Someone who has never used the app sees the movie of their main job once; everyone else finds them in Settings, Help. */
function maybeShowFilms(tries = 0){
  const me = state.account; if(!me || !filmRoles().length || lget('toured:' + me)) return;
  if(document.querySelector('.sel-sheet, .modal-overlay:not(.closing), .film') || state.view === 'login'){ if(tries < 20) setTimeout(()=>{ if(state.account === me) maybeShowFilms(tries + 1); }, 1500); return; }
  lset('toured:' + me, true);
  const known = filmsWatched().length || state.settings?.tourExpenses === true || state.settings?.tourRecipes2 === true || lget('rcSeen2:' + me) || lget('xtSeen:' + me) || state.history.some(o=>o.by === me);
  if(!known) filmOpen(filmRoles().includes('order') ? 'order' : 'recipe', {lang:state.lang, roles:filmRoles(), onWatched:filmWatched});
}
