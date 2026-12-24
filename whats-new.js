/* What's New is a standalone page from the account menu. Release notes are newest first.
   The live teaser is read-only here; the owner manages it in Admin. */
const WHATS_NEW = [
  {id:'2026-12-24-4', date:'2026-12-24', notes:{
    en:['Order levels has a new page. Count each item once: receipts add to it, transfers take away, and only Main Storage counts.',
      'Search the levels by name, other names or supplier, or show one supplier.',
      'The ! button explains everything about the levels, with an example to try. Ask Rico opens Rico in the other half of the page.',
      'Recount goes through your items one by one and shows what was different from what was expected.',
      'Tell Rico what you have, like 4 sets of cola, and he shows a card that saves it.',
      'Each item shows how many days it lasts, and Rico suggests levels from what really leaves the storage.',
      'Numbers are typed on our own number pad on phones, and days are picked in our own calendar.',
      'Fixed: levels were not saved.'],
    ku:['ئاستەکانی داواکاری پەڕەیەکی نوێی هەیە. هەر کاڵایەک یەک جار بژمێرە: وەسڵ زیادی دەکات، گواستنەوە کەمی دەکات، و تەنها کۆگای سەرەکی دەژمێردرێت.',
      'لە ئاستەکاندا بە ناو، ناوەکانی تر یان دابینکەر بگەڕێ، یان تەنها یەک دابینکەر پیشان بدە.',
      'دوگمەی ! هەموو شتێک دەربارەی ئاستەکان ڕوون دەکاتەوە، لەگەڵ نموونەیەک بۆ تاقیکردنەوە. لە ریکۆ بپرسە، ریکۆ لە نیوەکەی تری پەڕەکە دەکاتەوە.',
      'ژماردنەوە یەک بە یەک بە کاڵاکانتدا دەڕوات و پیشانی دەدات چی لەگەڵ چاوەڕوانکراو جیاواز بوو.',
      'بە ریکۆ بڵێ چیت هەیە، وەک 4 سێت کۆلا، و کارتێک پیشان دەدات کە پاشەکەوتی دەکات.',
      'هەر کاڵایەک پیشان دەدات بەشی چەند ڕۆژ دەکات، و ریکۆ ئاست پێشنیار دەکات لەوەی بەڕاستی لە کۆگا دەڕوات.',
      'لە مۆبایل ژمارەکان بە دوگمەکانی خۆمان دەنووسرێن، و ڕۆژەکان لە ڕۆژژمێری خۆمان هەڵدەبژێردرێن.',
      'چاککرا: ئاستەکان پاشەکەوت نەدەکران.'],
    ar:['لمستويات الطلب صفحة جديدة. عُدّ كل مادة مرة واحدة: الإيصالات تزيدها والتحويلات تنقصها، ويُحسب المخزن الرئيسي فقط.',
      'ابحث في المستويات بالاسم أو الأسماء الأخرى أو المورّد، أو اعرض مورّدًا واحدًا.',
      'زر ! يشرح كل شيء عن المستويات مع مثال تجرّبه. وزر اسأل ريكو يفتح ريكو في النصف الآخر من الصفحة.',
      'إعادة العدّ تمر على موادك واحدة تلو الأخرى وتُظهر ما اختلف عن المتوقع.',
      'أخبر ريكو بما لديك، مثل 4 أطقم كولا، فيعرض بطاقة تحفظه.',
      'تُظهر كل مادة كم يومًا تكفي، ويقترح ريكو المستويات مما يخرج فعلًا من المخزن.',
      'تُكتب الأرقام على لوحة أرقامنا الخاصة في الهاتف، وتُختار الأيام من تقويمنا الخاص.',
      'تم الإصلاح: لم تكن المستويات تُحفظ.']}},
  {id:'2026-12-24-3', date:'2026-12-24', notes:{
    en:['Pages change in the shape of the page you open, softly. Pressing another tab half way carries on from there.',
      'The app is dark by default. Change it in Settings, under Look.',
      'Choose the page Ricotta opens on in Settings, under Look.',
      'Light mode is light everywhere now: Rico, the streak, the order code and the sending pages. Changing between light and dark is smooth.',
      'Send as PDF makes the file and opens the supplier in WhatsApp. In the Mac app it is pasted for you, so you only press Send.',
      'Stock marks the items that are linked to the Order page.',
      'Mac app: Always see-through shows much more of your desktop, also in full screen.',
      'The moving light uses less power, and scrolling is lighter.',
      'Holding + or - rolls the number smoothly.',
      'Items have one warning: the order level in Manage, under Levels. The old alert in the item form is gone.',
      'Fixed: Rico\'s small chat stayed open over the streak, and the box around the chat title.'],
    ku:['پەڕەکان بە نەرمی و بە شێوەی ئەو پەڕەیەی دەیکەیتەوە دەگۆڕێن. ئەگەر لە ناوەڕاستدا تابێکی تر دابگریت، لەوێوە بەردەوام دەبێت.',
      'ئەپەکە بە شێوەی بنەڕەتی تاریکە. لە ڕێکخستنەکان، لە بەشی شێوە دەیگۆڕیت.',
      'لە ڕێکخستنەکان، لە بەشی شێوە، ئەو پەڕەیە هەڵبژێرە کە ڕیکۆتا لەسەری دەکرێتەوە.',
      'دۆخی ڕووناک ئێستا لە هەموو شوێنێک ڕووناکە: ڕیکۆ، زنجیرە، کۆدی داواکاری و پەڕەکانی ناردن. گۆڕین لە نێوان ڕووناک و تاریک نەرمە.',
      'ناردن وەک PDF فایلەکە دروست دەکات و دابینکەرەکە لە واتساپ دەکاتەوە. لە ئەپی ماک بۆت دادەنرێت، تەنها ناردن دابگرە.',
      'کۆگا ئەو کاڵایانە نیشان دەکات کە بە پەڕەی داواکارییەوە بەستراونەتەوە.',
      'ئەپی ماک: هەمیشە شەفاف زۆر زیاتر لە دێسکتۆپەکەت پیشان دەدات، لە پڕ بە شاشەش.',
      'ڕووناکییە جووڵاوەکە وزەی کەمتر بەکاردەهێنێت و هاتنەخوارەوە سووکترە.',
      'ڕاگرتنی + یان - ژمارەکە بە نەرمی دەگۆڕێت.',
      'کاڵاکان یەک ئاگادارییان هەیە: ئاستی داواکاری لە بەڕێوەبردن، لە ئاستەکان. ئاگادارییە کۆنەکەی فۆڕمی کاڵا نەماوە.',
      'چاککرا: چاتە بچووکەکەی ڕیکۆ لەسەر زنجیرە بە کراوەیی دەمایەوە، و چوارچێوەی دەوری ناونیشانی چات.'],
    ar:['تتغير الصفحات بنعومة وبشكل الصفحة التي تفتحها. إذا ضغطت على تبويب آخر في المنتصف تُكمل من مكانها.',
      'التطبيق داكن افتراضيًا. غيّره من الإعدادات، ضمن المظهر.',
      'اختر الصفحة التي يفتح عليها Ricotta من الإعدادات، ضمن المظهر.',
      'الوضع الفاتح أصبح فاتحًا في كل مكان: ريكو والسلسلة ورمز الطلب وصفحات الإرسال. والتبديل بين الفاتح والداكن ناعم.',
      'الإرسال كملف PDF ينشئ الملف ويفتح المورّد في واتساب. في تطبيق ماك يُلصق لك، فلا يبقى إلا الضغط على إرسال.',
      'يعلّم المخزون المواد المرتبطة بصفحة الطلب.',
      'تطبيق ماك: الشفاف دائمًا يُظهر سطح المكتب أكثر بكثير، وحتى في ملء الشاشة.',
      'الضوء المتحرك يستهلك طاقة أقل، والتمرير أخف.',
      'الضغط المطوّل على + أو - يغيّر الرقم بنعومة.',
      'لكل مادة تنبيه واحد: مستوى الطلب في الإدارة، ضمن المستويات. أُزيل التنبيه القديم من نموذج المادة.',
      'تم الإصلاح: بقاء محادثة ريكو الصغيرة مفتوحة فوق السلسلة، والمربع حول عنوان المحادثة.']}},
  {id:'2026-12-24', date:'2026-12-24', notes:{
    en:['Switch between accounts without signing out. Tap your photo, then Add account, and enter that person\'s PIN once.',
      'Profiles show the role, a short bio and what the person can open.',
      'Send photos and voice messages to each other, and see when a message was seen.',
      'Every page has its own soft green movement, and they flow into each other. Settings can turn it off.',
      'Sending is new: a ring counts your suppliers, then you send to one at a time. All orders sent waits until you are back from WhatsApp.',
      'New sounds for sending, receipts, transfers, messages and prices. Turn them off in Settings, under Sounds.',
      'Admin is a short letter that says what needs you. Rico\'s settings are simpler too.',
      'Fixed: deleting a draft on the phone, See all in History, the camera staying on, the order code loading twice, and the lists in Order levels.'],
    ku:['بەبێ چوونەدەرەوە لە نێوان هەژمارەکاندا بگۆڕە. دەست لە وێنەکەت بدە، پاشان زیادکردنی هەژمار، و یەک جار کۆدی ئەو کەسە بنووسە.',
      'پرۆفایلەکان ڕۆڵ و چەند وشەیەک و ئەوەی کەسەکە دەتوانێت بیکاتەوە نیشان دەدەن.',
      'وێنە و نامەی دەنگی بۆ یەکتر بنێرن، و ببینن کەی نامەکە بینراوە.',
      'هەر پەڕەیەک جووڵەی سەوزی نەرمی خۆی هەیە و بە نەرمی دەگۆڕێن. لە ڕێکخستن دەتوانیت بیکوژێنیتەوە.',
      'ناردن نوێیە: بازنەیەک دابینکەرەکانت دەژمێرێت، پاشان یەک بە یەک بۆیان دەنێریت. هەموو داواکارییەکان نێردران چاوەڕێ دەکات تا لە واتسئاپ دەگەڕێیتەوە.',
      'دەنگی نوێ بۆ ناردن، وەسڵ، گواستنەوە، نامە و نرخ. لە ڕێکخستن، لە بەشی دەنگ، دەتوانیت بیانکوژێنیتەوە.',
      'ئەدمین نامەیەکی کورتە کە دەڵێت چی پێویستی بە تۆیە. ڕێکخستنەکانی ڕیکۆش ئاسانتر بوون.',
      'چاککراوە: سڕینەوەی ڕەشنووس لە مۆبایل، بینینی هەموو لە مێژوو، کامێرا کە داگیرساو دەمایەوە، کۆدی داواکاری کە دوو جار بار دەبوو، و لیستەکانی ئاستی داواکاری.'],
    ar:['بدّل بين الحسابات دون تسجيل الخروج. اضغط صورتك ثم إضافة حساب، وأدخل رمز ذلك الشخص مرة واحدة.',
      'تعرض الملفات الشخصية الدور ونبذة قصيرة وما يمكن للشخص فتحه.',
      'أرسلوا الصور والرسائل الصوتية لبعضكم، واعرفوا متى شوهدت الرسالة.',
      'لكل صفحة حركة خضراء هادئة خاصة بها، وتنساب من صفحة إلى أخرى. يمكن إيقافها من الإعدادات.',
      'الإرسال جديد: حلقة تعدّ مورّديك، ثم ترسل إلى واحد تلو الآخر. وتنتظر رسالة أُرسلت كل الطلبات حتى تعود من واتساب.',
      'أصوات جديدة للإرسال والإيصالات والتحويلات والرسائل والأسعار. يمكن إيقافها من الإعدادات، ضمن الأصوات.',
      'صار المشرف رسالة قصيرة تقول ما يحتاج إليك. وإعدادات ريكو أبسط أيضًا.',
      'تم إصلاح: حذف المسودة على الهاتف، وعرض الكل في السجل، وبقاء الكاميرا تعمل، وتحميل رمز الطلب مرتين، والقوائم في مستويات الطلب.']}},
  {id:'2026-12-23', date:'2026-12-23', notes:{
    en:['Order levels: set when an item is low and how much to always keep. Rico orders the difference in the buying format, rounds up, and does not send orders that are too small.',
      'Receipts and Transfers on the phone are new: one question at a time, with an amount pad that calculates as you type. The phone saves drafts, one for each storage a day, and you send them all from the computer.',
      'Waste and Staff meals have their own pages. Photos stay in this app. Other people can use them once Admin gives them access.',
      'Stock shows price rises, the best supplier for an item, and a score for each supplier.',
      'Speak to Rico in English or Arabic: tap the microphone, or hold it while you talk. Your words are written down and sent to him. When Rico is not sure, he says so and asks you to check.',
      'Soft moving light behind Rico, the order code, the sign-in and empty pages, and a glass sidebar that follows it. You can turn it off in Settings.',
      'The streak is back. Hold or right-click the streak, the dollar rate or Rico in the top bar to hide it, and bring it back in Settings.',
      'Tutorials are now short films with sound. Watch them again in Settings, under Help.'],
    ku:['ئاستی داواکاری: دیاری بکە کەی کاڵایەک کەمە و هەمیشە چەند بمێنێت. ڕیکۆ جیاوازییەکە بە یەکەی کڕین داوا دەکات، بۆ سەرەوە خڕی دەکاتەوە، و داواکاریی زۆر بچووک نانێرێت.',
      'وەسڵ و گواستنەوە لەسەر مۆبایل نوێن: هەر جارەی یەک پرسیار، لەگەڵ ژمارەکان کە لە کاتی نووسیندا حیساب دەکات. مۆبایلەکە ڕەشنووس پاشەکەوت دەکات، ڕۆژانە یەک بۆ هەر کۆگایەک، و هەموویان لە کۆمپیوتەرەوە دەنێریت.',
      'بەفیڕۆچوو و خواردنی ستاف پەڕەی خۆیان هەیە. وێنەکان تەنها لەم ئەپەدا دەمێننەوە. کەسانی تر دەتوانن بەکاریان بهێنن کاتێک بەڕێوەبەر دەسەڵاتیان پێ دەدات.',
      'کۆگا گرانبوونی نرخ، باشترین دابینکەر بۆ هەر کاڵایەک، و نمرەی هەر دابینکەرێک نیشان دەدات.',
      'بە ئینگلیزی یان عەرەبی لەگەڵ ڕیکۆ قسە بکە: دەست لە مایکرۆفۆنەکە بدە، یان لە کاتی قسەکردندا دایبگرە. قسەکانت دەنووسرێن و بۆی دەنێردرێن. ئەگەر ڕیکۆ دڵنیا نەبێت، پێت دەڵێت و داوات لێ دەکات بپرسیت.',
      'ڕووناکییەکی نەرمی جووڵاو لە پشت ڕیکۆ، کۆدی داواکاری، چوونەژوورەوە و پەڕە بەتاڵەکان، و لایەنێکی شووشەیی کە لەگەڵیدا دەگۆڕێت. دەتوانیت لە ڕێکخستنەکان بیکوژێنیتەوە.',
      'زنجیرەکە گەڕایەوە. زنجیرە، نرخی دۆلار یان ڕیکۆ لە شریتی سەرەوە دابگرە یان کلیکی ڕاستی لێ بکە بۆ شاردنەوەی، و لە ڕێکخستنەکان بیگەڕێنەوە.',
      'فێرکارییەکان ئێستا فیلمی کورتن بە دەنگەوە. لە ڕێکخستنەکان، لە بەشی یارمەتی، دووبارە سەیریان بکە.'],
    ar:['مستويات الطلب: حدّد متى تكون المادة قليلة وكم يجب أن يبقى منها دائمًا. يطلب ريكو الفرق بوحدة الشراء، ويقرّبه إلى الأعلى، ولا يرسل طلبات صغيرة جدًا.',
      'الإيصالات والتحويلات على الهاتف جديدة: سؤال واحد في كل مرة، ولوحة كمية تحسب أثناء الكتابة. يحفظ الهاتف مسودات، واحدة لكل مخزن في اليوم، وترسلها كلها من الكمبيوتر.',
      'للتالف ولوجبات الموظفين صفحتان خاصتان. تبقى الصور في هذا التطبيق. ويستطيع الآخرون استخدامهما بعد أن يمنحهم المشرف الصلاحية.',
      'يعرض المخزون ارتفاع الأسعار وأفضل مورّد لكل مادة وتقييمًا لكل مورّد.',
      'تحدث إلى ريكو بالإنجليزية أو العربية: المس الميكروفون، أو اضغط عليه مطولًا أثناء الكلام. يُكتب كلامك ويُرسل إليه. وإذا لم يكن ريكو متأكدًا فسيقول ذلك ويطلب منك التحقق.',
      'ضوء هادئ متحرك خلف ريكو ورمز الطلب وتسجيل الدخول والصفحات الفارغة، وشريط جانبي زجاجي يتبعه. يمكنك إيقافه من الإعدادات.',
      'عادت السلسلة. اضغط مطولًا أو بالزر الأيمن على السلسلة أو سعر الدولار أو ريكو في الشريط العلوي لإخفائه، وأعده من الإعدادات.',
      'أصبحت الشروحات أفلامًا قصيرة بالصوت. شاهدها مجددًا من الإعدادات، في قسم المساعدة.']}},
  {id:'2026-12-22-rico', date:'2026-12-22', notes:{
    en:['Rico works out answers from your real orders, invoices and transfers, draws the chart in the chat, and looks for the reason behind a change.',
      'Rico says how many days your stock will last, and his kitchen check lists price rises, cheaper suppliers, repeated invoices and late orders, with the money each one costs.',
      'Rico thinks longer on hard questions, remembers what he already looked up in a chat, and offers the next questions as buttons. He starts answering within a minute, even after a lot of checking.',
      'The monthly report, past months and History are redesigned. Point at or tap any part of a chart and its number shows at the top.',
      'The receipt and QR scanners zoom the camera, not the page, and the camera is asked for less often. The receipt scanner finds the paper, cuts away the background and takes photos or files too.',
      'QR codes scan reliably, from the screen and from a shared link, and the link is hidden.',
      'The Order page is simpler and stays on Food or Expenses, wherever you left it. The sign-in has a new look.'],
    ku:['ڕیکۆ وەڵامەکان لە داواکاری و وەسڵ و گواستنەوە ڕاستەقینەکانتەوە حیساب دەکات، هێڵکارییەکە لە گفتوگۆکەدا دەکێشێت، و بەدوای هۆکاری گۆڕانەکەدا دەگەڕێت.',
      'ڕیکۆ دەڵێت کۆگاکەت بەشی چەند ڕۆژ دەکات، و پشکنینی چێشتخانە گرانبوونی نرخ، دابینکەری هەرزانتر، وەسڵی دووبارە و داواکاریی دواکەوتوو نیشان دەدات، لەگەڵ بڕی پارەکەی.',
      'ڕیکۆ لە پرسیاری قورسدا زیاتر بیر دەکاتەوە، ئەوەی پێشتر سەیری کردووە لە گفتوگۆکەدا لەبیری دەمێنێت، و پرسیاری دواتر وەک دوگمە پێشنیار دەکات. لە ماوەی خولەکێکدا دەست بە وەڵام دەکات، تەنانەت دوای پشکنینی زۆریش.',
      'ڕاپۆرتی مانگانە، مانگەکانی پێشوو و مێژوو دیزاینی نوێیان هەیە. دەست لە هەر بەشێکی هێڵکارییەکە بدە، ژمارەکەی لە سەرەوە دەردەکەوێت.',
      'سکانەری وەسڵ و QR کامێراکە نزیک دەکەنەوە نەک پەڕەکە، و کەمتر داوای مۆڵەتی کامێرا دەکرێت. سکانەری وەسڵ کاغەزەکە دەدۆزێتەوە، پاشبنەماکە دەبڕێت، و وێنە و فایلیش وەردەگرێت.',
      'کۆدی QR بە متمانەوە دەخوێندرێتەوە، لە شاشەکەوە و لە لینکی هاوبەشکراویشەوە، و لینکەکە شاراوەیە.',
      'پەڕەی داواکاری سادەترە و لەسەر خواردن یان خەرجییەکان دەمێنێتەوە، لەو شوێنەی جێت هێشتووە. چوونەژوورەوە شێوەی نوێی هەیە.'],
    ar:['يحسب ريكو الإجابات من طلباتك وفواتيرك وتحويلاتك الحقيقية، ويرسم المخطط داخل المحادثة، ويبحث عن سبب التغيّر.',
      'يخبرك ريكو كم يومًا يكفي مخزونك، ويعرض فحص المطبخ ارتفاع الأسعار والمورّدين الأرخص والفواتير المكررة والطلبات المتأخرة، مع المبلغ الذي يكلّفه كل منها.',
      'يفكر ريكو أطول في الأسئلة الصعبة، ويتذكر ما بحث عنه في المحادثة، ويقترح الأسئلة التالية كأزرار. ويبدأ الإجابة خلال دقيقة حتى بعد فحص كثير.',
      'التقرير الشهري والأشهر السابقة والسجل بتصميم جديد. المس أي جزء من المخطط ليظهر رقمه في الأعلى.',
      'ماسح الإيصالات وماسح QR يقرّبان الكاميرا لا الصفحة، ويقل طلب إذن الكاميرا. يجد ماسح الإيصالات الورقة ويقص الخلفية ويقبل الصور والملفات أيضًا.',
      'تُقرأ رموز QR بثبات، من الشاشة ومن الرابط المُشارَك، والرابط مخفي.',
      'صفحة الطلب أبسط وتبقى على الطعام أو المصاريف حيث تركتها. ولتسجيل الدخول شكل جديد.']}},
  {id:'2026-12-22-check', date:'2026-12-22', notes:{
    en:['The Check window shows the paper beside the list. Turn on One item at a time to go through it slowly, type the paper\'s total to see if it matches, and a green line fills as you check. Click its button again to close it.',
      'Rico shows what he is thinking and what he looked up while he answers, and the screen no longer jumps. The + button opens his tools as drops.',
      'Messages between staff open full screen, with the date, and Seen under your message once it is read.',
      'Send has Save as draft and Delete behind its arrow, and shows Sending while it works. Save buttons in popups have a new look.',
      'Past months, Your year and the month report have a ring chart. Tap a part to see its share, and switch between 3D and Flat.',
      'Suppliers with stable prices are now set in Settings, under Receipts. Their prices are locked, and Enter skips the cost.',
      'An order\'s QR code can be sent as a picture or a short link. Items, Suppliers and Units have a cleaner page, and deleting and saving feel instant.'],
    ku:['پەنجەرەی پشکنین کاغەزەکە لە تەنیشت لیستەکە نیشان دەدات. «یەک کاڵا لە هەر جارێک» بکەرەوە بۆ ئەوەی بە هێواشی پێیدا بڕۆیت، کۆی کاغەزەکە بنووسە تا بزانیت یەک دەگرنەوە، و هێڵێکی سەوز پڕ دەبێت لەگەڵ پشکنینەکەت. دووبارە کرتە لە دوگمەکەی بکە بۆ داخستنی.',
      'ڕیکۆ لە کاتی وەڵامدانەوەدا نیشانی دەدات بیر لە چی دەکاتەوە و سەیری چی کردووە، و شاشەکە چیتر باز نادات. دوگمەی + ئامرازەکانی وەک دڵۆپ دەکاتەوە.',
      'نامەی نێوان کارمەندان بە پڕی شاشە دەکرێتەوە، لەگەڵ بەروار، و «بینرا» لە ژێر نامەکەت کاتێک دەخوێندرێتەوە.',
      'دوگمەی ناردن لە پشت تیرەکەیەوە ڕەشنووس و سڕینەوەی هەیە، و لە کاتی کارکردندا نیشانی دەدات کە دەنێرێت. دوگمەکانی پاشەکەوت لە پەنجەرەکاندا شێوەی نوێیان هەیە.',
      'مانگەکانی پێشوو، ساڵەکەت و ڕاپۆرتی مانگ هێڵکاریی بازنەییان هەیە. دەست لە بەشێک بدە بۆ بینینی ڕێژەکەی، و لە نێوان 3D و تەخت بگۆڕە.',
      'دابینکەرانی نرخ جێگیر ئێستا لە ڕێکخستن، لە ژێر وەسڵەکان دادەنرێن. نرخەکانیان داخراون، و Enter نرخەکە تێدەپەڕێنێت.',
      'کۆدی QR ـی داواکاری دەتوانرێت وەک وێنە یان بەستەرێکی کورت بنێردرێت. پەڕەی کاڵاکان، دابینکەران و یەکەکان ڕێکترە، و سڕینەوە و پاشەکەوتکردن یەکسەرە.'],
    ar:['نافذة التدقيق تعرض الورقة بجانب القائمة. فعّل «صنف واحد في كل مرة» للمرور عليها بهدوء، واكتب مجموع الورقة لترى إن كان مطابقًا، ويمتلئ خط أخضر كلما دققت. انقر زرها مرة أخرى لإغلاقها.',
      'يعرض ريكو ما يفكر فيه وما بحث عنه أثناء الإجابة، ولم تعد الشاشة تقفز. زر + يفتح أدواته كالقطرات.',
      'الرسائل بين الموظفين تفتح بملء الشاشة مع التاريخ، وتظهر «تمت المشاهدة» تحت رسالتك بعد قراءتها.',
      'زر الإرسال فيه حفظ كمسودة وحذف خلف السهم، ويظهر أنه يرسل أثناء العمل. لأزرار الحفظ في النوافذ مظهر جديد.',
      'الأشهر السابقة وسنتك وتقرير الشهر فيها مخطط حلقي. اضغط على جزء لترى نسبته، وبدّل بين 3D ومسطح.',
      'يُحدد الموردون ذوو الأسعار الثابتة الآن من الإعدادات، تحت الإيصالات. أسعارهم مقفلة، وEnter يتجاوز السعر.',
      'يمكن إرسال رمز QR للطلب كصورة أو رابط قصير. صفحات المواد والموردين والوحدات أرتب، والحذف والحفظ فوريان.']}},
  {id:'2026-12-17-check', date:'2026-12-17', notes:{
    en:['The Check window is new. Click any box and type: change items, amounts, units and prices in one go, and every change is marked. Save keeps them all, Draft keeps them for later, Cancel throws them away, and the X puts the window away without losing anything.',
      'Units open a list as soon as you click them. Tab goes through the units and Enter picks one.',
      'Smart Transfer has separate Item and Amount boxes, and a session now follows you to every device. Type clear to empty the list and undo to bring it back.',
      'Today or yesterday is picked from calendar pages, and Rico has a new face with eyes.',
      'Calmer look everywhere: no pastel or light green, no scroll bars, no name and photo chips in lists, and buttons and rows lined up exactly.'],
    ku:['پەنجەرەی پشکنین نوێیە. کرتە لە هەر خانەیەک بکە و بنووسە: کاڵا، بڕ، یەکە و نرخ پێکەوە بگۆڕە، و هەموو گۆڕانکارییەک نیشان دەکرێت. پاشەکەوت هەموویان دەهێڵێتەوە، ڕەشنووس بۆ دواتر هەڵیاندەگرێت، هەڵوەشاندنەوە فڕێیان دەدات، و X پەنجەرەکە لادەبات بێ ئەوەی هیچ ون بێت.',
      'یەکەکان هەر کە کرتەیان لێ بکەیت لیستێک دەکەنەوە. Tab بە یەکەکاندا دەڕوات و Enter یەکێک هەڵدەبژێرێت.',
      'گواستنەوەی زیرەک خانەی جیای کاڵا و بڕی هەیە، و دانیشتن ئێستا لە هەموو ئامێرەکانتدا دەردەکەوێت. clear بنووسە بۆ بەتاڵکردنی لیستەکە و undo بۆ گەڕاندنەوەی.',
      'ئەمڕۆ یان دوێنێ لە لاپەڕەی ڕۆژژمێر هەڵدەبژێردرێت، و ڕیکۆ ڕووخسارێکی نوێی بە چاوەوە هەیە.',
      'شێوەیەکی ئارامتر لە هەموو شوێنێک: بێ ڕەنگی کاڵ و سەوزی کاڵ، بێ شریتی سکڕۆڵ، بێ ناو و وێنە لە لیستەکاندا، و دوگمە و ڕیزەکان ڕێک لە شوێنی خۆیان.'],
    ar:['نافذة التدقيق جديدة. انقر أي خانة واكتب: غيّر الأصناف والكميات والوحدات والأسعار دفعة واحدة، وكل تغيير يظهر مميزًا. حفظ يطبقها كلها، ومسودة تحفظها لوقت لاحق، وإلغاء يتجاهلها، وX يخفي النافذة دون فقدان شيء.',
      'تفتح الوحدات قائمة بمجرد النقر عليها. Tab يتنقل بين الوحدات وEnter يختار واحدة.',
      'للتحويل الذكي خانتان منفصلتان للصنف والكمية، والجلسة الآن تظهر على كل أجهزتك. اكتب clear لإفراغ القائمة وundo لإرجاعها.',
      'يُختار اليوم أو الأمس من صفحات تقويم، ولريكو وجه جديد بعينين.',
      'مظهر أهدأ في كل مكان: لا ألوان باهتة ولا أخضر فاتح، لا أشرطة تمرير، لا أسماء وصور في القوائم، والأزرار والصفوف مصطفة بدقة.']}},
  {id:'2026-12-16-sessions', date:'2026-12-16', notes:{
    en:['Smart Transfer now works in sessions. Tap + New session and Rico asks if it is for today or yesterday. The session goes through every zone in order, from Main Storage to Appetizers and on to Teahouse. Send, save or skip a zone and the next one opens, and the session ends after the last zone.',
      'Written pages are on all your devices. Take the photos on your phone and they show on the computer right away. Each zone has its own tile, and after a photo the next zone is marked so you can go one after another. Add many pages at once and Rico reads the title on each one, in Arabic or Kurdish, and puts it with its zone.',
      'A page photo taken at an angle comes out flat and upright on its own, and you can only zoom in, never smaller than the whole page.',
      'All buttons have one calm glass look, and the picked chip is green in dark mode too.',
      'History tables for receipts and transfers look like the Excel file: a dark green title row with white and pale green lines.',
      'Rico\'s orders is calmer: no colour per supplier, plain numbers, and each order opens smoothly when you tap it. The supplier list on a phone receipt has no colours either.',
      'Deleting an order asks for your PIN in a small glass card right at the trash button.'],
    ku:['گواستنەوەی زیرەک ئێستا بە دانیشتن کار دەکات. + دانیشتنی نوێ دابگرە و ڕیکۆ دەپرسێت بۆ ئەمڕۆیە یان دوێنێ. دانیشتنەکە بە ڕیز بە هەموو بەشەکاندا دەڕوات، لە کۆگای سەرەکییەوە بۆ موقەبیلات و تا چایخانە. بەشێک بنێرە، پاشەکەوتی بکە یان بیپەڕێنە و بەشی دواتر دەکرێتەوە، و دانیشتنەکە دوای کۆتا بەش تەواو دەبێت.',
      'لاپەڕە نووسراوەکان لە هەموو ئامێرەکانتدان. وێنەکان بە مۆبایلەکەت بگرە و یەکسەر لە کۆمپیوتەرەکە دەردەکەون. هەر بەشێک خانەی خۆی هەیە، و دوای وێنەیەک بەشی دواتر نیشان دەکرێت تا یەک لە دوای یەک بڕۆیت. چەند لاپەڕەیەک پێکەوە زیاد بکە و ڕیکۆ ناونیشانی هەر یەکێک دەخوێنێتەوە، بە عەرەبی یان کوردی، و دەیخاتە بەشەکەی خۆی.',
      'وێنەی لاپەڕەیەک کە لار گیرابێت خۆی ڕاست و تەخت دەبێتەوە، و تەنها دەتوانیت گەورەی بکەیت، هەرگیز لە هەموو لاپەڕەکە بچووکتر نابێت.',
      'هەموو دوگمەکان یەک شێوەی شووشەیی ئارامیان هەیە، و چیپی هەڵبژێردراو لە دۆخی تاریکیشدا سەوزە.',
      'خشتەکانی مێژوو بۆ پسوولە و گواستنەوەکان وەک فایلی ئێکسڵ دەردەکەون: ڕیزی ناونیشانی سەوزی تۆخ لەگەڵ دێڕی سپی و سەوزی کاڵ.',
      'داواکارییەکانی ڕیکۆ ئارامترە: بێ ڕەنگ بۆ هەر دابینکەرێک، ژمارەی سادە، و هەر داواکارییەک بە نەرمی دەکرێتەوە کاتێک دەیدەیت. لیستی دابینکەران لە پسوولەی مۆبایلیش بێ ڕەنگە.',
      'سڕینەوەی داواکارییەک PIN ـەکەت لە کارتێکی شووشەیی بچووکدا لە تەنیشت دوگمەی سڕینەوە دەپرسێت.'],
    ar:['يعمل التحويل الذكي الآن بالجلسات. اضغط + جلسة جديدة ويسألك ريكو إن كانت لليوم أو للأمس. تمر الجلسة على كل الأقسام بالترتيب، من المخزن الرئيسي إلى المقبلات وحتى الچايخانة. أرسل قسماً أو احفظه أو تخطَّه فيُفتح القسم التالي، وتنتهي الجلسة بعد آخر قسم.',
      'الصفحات المكتوبة موجودة على كل أجهزتك. التقط الصور بهاتفك فتظهر على الكمبيوتر فوراً. لكل قسم مربعه، وبعد كل صورة يُميَّز القسم التالي لتنتقل من قسم إلى آخر. أضف عدة صفحات معاً فيقرأ ريكو عنوان كل صفحة، بالعربية أو الكردية، ويضعها في قسمها.',
      'صورة الصفحة الملتقطة بزاوية تصبح مستقيمة ومسطحة تلقائياً، ويمكنك التكبير فقط، ولا تصغر أبداً عن الصفحة كاملة.',
      'لكل الأزرار الآن مظهر زجاجي هادئ واحد، والخيار المحدد أخضر في الوضع الداكن أيضاً.',
      'جداول السجل للإيصالات والتحويلات تشبه ملف إكسل: صف عناوين أخضر داكن مع أسطر بيضاء وخضراء فاتحة.',
      'طلبات ريكو أهدأ: بلا لون لكل مورّد، وأرقام بسيطة، ويُفتح كل طلب بسلاسة عند الضغط عليه. قائمة الموردين في إيصال الهاتف بلا ألوان أيضاً.',
      'حذف طلب يطلب رمز PIN في بطاقة زجاجية صغيرة بجانب زر الحذف مباشرة.'],
  }},
  {id:'2026-12-16-polish', date:'2026-12-16', notes:{
    en:['History looks cleaner: receipts and transfers show as neat tables with rounded prices and an Open button, and By day has tiles for what was received, saved and moved.','Rico\'s orders is redesigned, grouped by day, with Sent or Not sent on each order.','Past months has a new look: each month shows its orders, the change from the month before, the most ordered items and the top suppliers.','Smart Transfer asks today or yesterday once, as soon as you pick the storages. Your answer holds for the whole session; End session starts a new one.','Transfers on a phone are tidier, and the drop-down menus are smaller and calmer.','When Calculate unit cost is on, the receipt shows Unit cost calculated. The photo refresh button spins while it looks.',"No more Check window: the receipt's last screen shows each line close together, and a tap on a name, amount or price opens it to change. After Receive you get a few seconds to Undo.","A new phone receipt shows every supplier, not only the usual ones, and asks for the storage, IQD or USD, the delivery fee and unit cost before the items. Written pages is off on phones.","Every switch is now a row of round chips, and the App and Telegram and month menus are chips too. The Monthly report reads like a Settings list, and Check now sits in a calm strip above the items.","Price details on photos is now in your own Settings under Recipes, and the price no longer shows twice on a recipe photo.","Minimizing Rico is smooth now: it shrinks straight into the small chat while your page is already there behind it. Rico's top buttons have lighter, cleaner icons, and every receipt photo opens big and easy to read.","Liquid glass: the receipt and transfer buttons float as clear glass pills, page titles shrink into a glass pill as you scroll, and search, History's switch, Rico's message box, menus and the Order bar are glass too. Delete asks right above its button, receipt pages read like a clean table, and recipe photos fill their banner with round corners.","The receipt and transfer buttons now stay in their place at the end of the form, side by side with even gaps. The Check button is gone: tap the Total (or the item count on a transfer) and a big Check window drops out of it with every line in full; tap an item, amount, unit or price to change just that. In History, the title pill lines up with the Orders chip, and the search box stays where it is."],
    ku:['مێژوو ڕێکترە: پسوولە و گواستنەوەکان وەک خشتەی ڕێک دەردەکەون بە نرخی خڕکراوە و دوگمەی کردنەوە، و بەپێی ڕۆژ خانەی بۆ وەرگیراو، پاشەکەوتکراو و گواستراوە هەیە.','داواکارییەکانی ریکۆ نوێ کراوەتەوە، بەپێی ڕۆژ ڕێکخراوە، و لە هەر داواکارییەک نێردرا یان نەنێردرا دیارە.','مانگەکانی ڕابردوو شێوەیەکی نوێی هەیە: هەر مانگێک داواکارییەکانی، گۆڕانی بەراورد بە مانگی پێشوو، زۆرترین کاڵا و باشترین دابینکەران پیشان دەدات.','گواستنەوەی زیرەک تەنها یەک جار دەپرسێت ئەمڕۆ یان دوێنێ، هەر کە کۆگاکان هەڵدەبژێریت. وەڵامەکەت بۆ هەموو دانیشتنەکە دەمێنێتەوە؛ کۆتایی دانیشتن دانیشتنێکی نوێ دەست پێ دەکات.','گواستنەوەکان لە مۆبایل ڕێکترن، و لیستە داکەوتووەکان بچووکتر و ئارامترن.','کاتێک هەژمارکردنی نرخی یەکە کارایە، پسوولەکە نرخی یەکە هەژمارکراو پیشان دەدات. دوگمەی نوێکردنەوەی وێنە دەسوڕێتەوە کاتێک دەگەڕێت.',"پەنجەرەی پشکنین نەما: دوا پەڕەی پسوولە هەر دێڕێک نزیک لە یەک پیشان دەدات، و بە لێدان لە ناو، بڕ یان نرخ دەتوانیت بیگۆڕیت. دوای وەرگرتن چەند چرکەیەکت هەیە بۆ گەڕاندنەوە.","پسوولەی نوێ لە مۆبایل هەموو دابینکەرەکان پیشان دەدات، و پێش کاڵاکان کۆگا، دینار یان دۆلار، کرێی گەیاندن و تێچووی یەکە دەپرسێت. لاپەڕە نووسراوەکان لە مۆبایل نییە.","هەموو سویچەکان ئێستا ڕیزێک دوگمەی خڕن، و لیستی ئەپ و تێلیگرام و مانگەکانیش. ڕاپۆرتی مانگانە وەک لیستی ڕێکخستنەکانە، و پشکنینی نرخەکان لە شریتێکی ئارامدایە لە سەرووی کاڵاکان.","وردەکاری نرخ لەسەر وێنەکان ئێستا لە ڕێکخستنەکانی خۆتە لە بەشی ڕێسیپییەکان، و نرخ دووجار لەسەر وێنەی ڕێسیپی دەرناکەوێت.","بچووککردنەوەی ریکۆ ئێستا نەرمە: ڕاستەوخۆ دەبێتە چاتە بچووکەکە و پەڕەکەت لە پشتیەوە ئامادەیە. دوگمەکانی سەرەوەی ریکۆ ئایکۆنی سووکتر و پاکتریان هەیە، و هەموو وێنەیەکی پسوولە گەورە و ئاسان بۆ خوێندنەوە دەکرێتەوە.","شووشەی ڕوون: دوگمەکانی پسوولە و گواستنەوە وەک دوگمەی شووشەیی ڕوون دەفڕن، ناونیشانی پەڕەکان لە کاتی سکرۆڵدا دەبنە دوگمەیەکی شووشەیی، و گەڕان، گۆڕەری مێژوو، سندوقی نامەی ریکۆ، لیستەکان و شریتی داواکاری شووشەیین. سڕینەوە ڕاستەوخۆ لە سەر دوگمەکەی دەپرسێت، پەڕەی پسوولەکان وەک خشتەیەکی پاک دەخوێنرێنەوە، و وێنەی ڕەچەتەکان بە گۆشەی خڕ پڕ دەبنەوە.","دوگمەکانی پسوولە و گواستنەوە ئێستا لە شوێنی خۆیان لە کۆتایی فۆڕمەکەدا دەمێننەوە، لە تەنیشت یەکتر بە بۆشایی یەکسان. دوگمەی پشکنین لابرا: دەست لە کۆی گشتی بدە (یان ژمارەی کاڵاکان لە گواستنەوەدا) و پەنجەرەیەکی گەورەی پشکنین دەکرێتەوە بە هەموو دێڕەکان بە تەواوی؛ دەست لە کاڵا، بڕ، یەکە یان نرخ بدە بۆ گۆڕینی تەنها ئەوە. لە مێژوودا، ناونیشانەکە لەگەڵ دوگمەی داواکارییەکان ڕێک دەکەوێت، و سندوقی گەڕان لە شوێنی خۆی دەمێنێتەوە."],
    ar:['أصبح السجل أنظف: تظهر الإيصالات والتحويلات كجداول مرتبة بأسعار مقرّبة وزر فتح، ويحتوي عرض حسب اليوم على مربعات لما تم استلامه وحفظه ونقله.','أُعيد تصميم طلبات ريكو، مجمّعة حسب اليوم، مع حالة أُرسل أو لم يُرسل لكل طلب.','للأشهر الماضية شكل جديد: يعرض كل شهر طلباته والتغيّر عن الشهر السابق والمواد الأكثر طلباً وأهم المورّدين.','يسأل التحويل الذكي مرة واحدة عن اليوم أو الأمس بمجرد اختيار المخازن. تبقى إجابتك للجلسة كلها؛ وزر إنهاء الجلسة يبدأ جلسة جديدة.','أصبحت التحويلات على الهاتف أكثر ترتيباً، والقوائم المنسدلة أصغر وأهدأ.','عند تشغيل حساب سعر الوحدة، يظهر على الإيصال سعر الوحدة محسوب. ويدور زر تحديث الصورة أثناء البحث.',"لا مزيد من نافذة المراجعة: تعرض الشاشة الأخيرة للإيصال كل سطر متقارباً، والنقر على الاسم أو الكمية أو السعر يفتحه للتعديل. بعد الاستلام لديك ثوانٍ للتراجع.","يعرض الإيصال الجديد على الهاتف كل الموردين، ويسأل عن المخزن والدينار أو الدولار ورسوم التوصيل وتكلفة الوحدة قبل المواد. الصفحات المكتوبة غير متاحة على الهاتف.","أصبح كل مفتاح صفاً من الأزرار الدائرية، وكذلك قوائم التطبيق وتيليغرام والأشهر. التقرير الشهري يبدو كقائمة الإعدادات، وزر التحقق من الأسعار الآن في شريط هادئ فوق المواد.","أصبحت تفاصيل السعر على الصور في إعداداتك ضمن الوصفات، ولم يعد السعر يظهر مرتين على صورة الوصفة.","أصبح تصغير ريكو سلساً: يتحول مباشرة إلى المحادثة الصغيرة وصفحتك جاهزة خلفه. أزرار ريكو العلوية بأيقونات أخف وأنظف، وكل صورة إيصال تفتح كبيرة وسهلة القراءة.","زجاج شفاف: أزرار الإيصالات والتحويلات تطفو كحبوب زجاجية شفافة، وعناوين الصفحات تتحول إلى حبة زجاجية عند التمرير، والبحث ومبدّل السجل وصندوق رسائل ريكو والقوائم وشريط الطلب أصبحت زجاجية أيضاً. الحذف يسأل فوق زره مباشرة، وصفحات الإيصالات تُقرأ كجدول مرتب، وصور الوصفات تملأ إطارها بزوايا دائرية.","أزرار الإيصالات والتحويلات تبقى الآن في مكانها في نهاية النموذج، جنباً إلى جنب بمسافات متساوية. أُزيل زر المراجعة: اضغط على المجموع (أو عدد المواد في التحويل) لتنفتح نافذة مراجعة كبيرة بكل الأسطر كاملة؛ اضغط على مادة أو كمية أو وحدة أو سعر لتغييره وحده. في السجل، يصطف العنوان مع زر الطلبات، ويبقى مربع البحث في مكانه."],
  }},
  {id:'2026-12-16-steps', date:'2026-12-16', notes:{
    en:['On a phone, a new receipt now asks one question per screen: the photo, the supplier, the invoice number, the items, anything extra, then a check that looks like the receipt and Send. Your answers show as small chips at the top; tap one to change just that.','Picking a supplier brings their zone and currency from last time.','On a computer, the receipt form has the details on the left, the items as a table on the right, and the total with Send along the bottom. The Needs you, On the way and Done switch is at the top.'],
    ku:['لە مۆبایل، پسوولەی نوێ ئێستا لە هەر پەڕەیەکدا یەک پرسیار دەکات: وێنە، دابینکەر، ژمارەی پسوولە، کاڵاکان، شتی زیادە، پاشان پشکنینێک کە وەک پسوولەکە دەردەکەوێت و ناردن. وەڵامەکانت وەک چیپی بچووک لە سەرەوە دەردەکەون؛ دەستی لێ بدە بۆ گۆڕینی تەنها ئەوە.','هەڵبژاردنی دابینکەر ناوچە و دراوەکەی جاری پێشوو دەهێنێت.','لە کۆمپیوتەر، وردەکارییەکان لە لای چەپن، کاڵاکان وەک خشتەیەک لە لای ڕاست، و کۆ لەگەڵ ناردن لە خوارەوە. گۆڕەری چاوەڕێی تۆیە، لە ڕێگادایە و تەواو لە سەرەوەیە.'],
    ar:['على الهاتف، يسأل الإيصال الجديد الآن سؤالاً واحداً في كل شاشة: الصورة، المورّد، رقم الفاتورة، المواد، أي إضافات، ثم مراجعة تشبه الإيصال وزر الإرسال. تظهر إجاباتك كشرائح صغيرة في الأعلى؛ اضغط على واحدة لتغييرها فقط.','اختيار المورّد يجلب منطقته وعملته من المرة السابقة.','على الكمبيوتر، التفاصيل على اليسار، والمواد كجدول على اليمين، والمجموع مع الإرسال في الأسفل. ومفتاح بانتظارك وفي الطريق وتم في الأعلى.']
  }},
  {id:'2026-12-16-receipts', date:'2026-12-16', notes:{
    en:['Receipts opens on a calm list: Needs you, On the way and Done, each with its count. New receipt (or the N key) opens the form, and the back arrow takes you to the list.','The scan button at the top opens a new receipt camera: swipe to the supplier, point at the paper until it gets a yellow outline, and press the white button. A green line moves in the button while a draft still needs its photo.'],
    ku:['پسوڵەکان بە لیستێکی ئارام دەکرێتەوە: چاوەڕێی تۆیە، لە ڕێگادایە و تەواو، هەر یەکە بە ژمارەکەی. پسوولەی نوێ (یان کلیلی N) فۆڕمەکە دەکاتەوە، و تیری گەڕانەوە دەتباتەوە بۆ لیستەکە.','دوگمەی سکان لە سەرەوە کامێرایەکی نوێی پسوڵە دەکاتەوە: بۆ دابینکەرەکە بخشێنە، کامێراکە بگرە سەر کاغەزەکە تا هێڵێکی زەردی دەوری دەدات، و دوگمە سپییەکە دابگرە. تا ڕەشنووسێک وێنەی پێویست بێت هێڵێکی سەوز لە ناو دوگمەکەدا دەجووڵێت.'],
    ar:['تفتح الإيصالات على قائمة هادئة: بانتظارك، في الطريق، وتم، ولكل منها عددها. زر إيصال جديد (أو مفتاح N) يفتح النموذج، والسهم يعيدك إلى القائمة.','زر المسح في الأعلى يفتح كاميرا جديدة للإيصالات: اسحب إلى المورّد، ووجّه الكاميرا إلى الورقة حتى يظهر حولها إطار أصفر، ثم اضغط الزر الأبيض. يتحرك خط أخضر داخل الزر ما دامت مسودة تحتاج إلى صورتها.']
  }},
  {id:'2026-12-15-check', date:'2026-12-15', notes:{
    en:['Receipts has a new Check button: see every line in big numbers, tick each one against the paper, and tap a line to change its item, unit, amount or price.','After you add an item and press Enter, the item you just added stays in sight on Receipts and Transfers.','The streak and dollar rate windows now open from their buttons, and the dollar board follows light mode.','Pinned items and suppliers are highlighted in gold, and the Rico bar and Shift workspace have a cleaner look.','On a phone, Receipts and Transfers ask one thing at a time: the item first, then the amount. Finished lines fold into one row you can tap to change, and Enter goes straight to the next item.','Recipe photos show the cost, price and profit on a glass panel: on a computer when you point at a recipe (or always, in Settings).','The tab bar on phones and the controls at the top are now liquid glass, and the Rico bar wakes up with a small animation when Rico turns on.'],
    ku:['دوگمەیەکی نوێی پشکنین لە پسوڵەکان: هەموو دێڕەکان بە ژمارەی گەورە ببینە، هەر یەکێک لەگەڵ کاغەزەکە نیشان بکە، و بۆ گۆڕینی کاڵا، یەکە، بڕ یان نرخ لە دێڕێک بدە.','دوای زیادکردنی کاڵایەک و لێدانی Enter، ئەو کاڵایەی زیادت کرد لە پسوڵە و گواستنەوەدا دیار دەمێنێت.','پەنجەرەی زنجیرە و نرخی دۆلار ئێستا لە دوگمەکانیانەوە دەکرێنەوە، و تەختەی دۆلار دۆخی ڕووناک پەیڕەو دەکات.','کاڵا و دابینکەرە هەڵواسراوەکان بە ڕەنگی زێڕین دیارن، و شریتی ریکۆ و شوێنی کاری شەفت ڕێکترن.','لە مۆبایلدا، پسوڵە و گواستنەوە یەک پرسیار لە یەک کاتدا دەکەن: سەرەتا کاڵاکە، پاشان بڕەکە. دێڕە تەواوەکان دەبنە یەک ڕیز کە دەتوانیت بۆ گۆڕین لێی بدەیت، و Enter ڕاستەوخۆ دەچێت بۆ کاڵای دواتر.','وێنەی ڕێسیپییەکان تێچوو، نرخ و قازانج لەسەر پەنجەرەیەکی شووشەیی پیشان دەدەن: لە کۆمپیوتەردا کاتێک ماوس دەبەیتە سەر ڕێسیپییەک (یان هەمیشە، لە ڕێکخستنەکان).','شریتی تابەکان لە مۆبایلدا و دوگمەکانی سەرەوە ئێستا شووشەی شلن، و شریتی ریکۆ کاتێک ریکۆ دادەگیرسێت بە جووڵەیەکی بچووک بەئاگا دێت.'],
    ar:['زر جديد للتدقيق في الإيصالات: شاهد كل سطر بأرقام كبيرة، وعلّم كل سطر بعد مطابقته مع الورقة، واضغط على سطر لتغيير مادته أو وحدته أو كميته أو سعره.','بعد إضافة مادة والضغط على Enter، تبقى المادة التي أضفتها ظاهرة في الإيصالات والتحويلات.','تفتح نافذتا السلسلة وسعر الدولار الآن من زريهما، ولوحة الدولار تتبع الوضع الفاتح.','المواد والموردون المثبتون مميزون باللون الذهبي، وشريط ريكو ومساحة عمل الوردية أبسط شكلًا.','على الهاتف، تسأل الإيصالات والتحويلات سؤالًا واحدًا في كل مرة: المادة أولًا ثم الكمية. تُطوى الأسطر المكتملة في صف واحد تضغط عليه لتغييره، وينتقل Enter مباشرة إلى المادة التالية.','تعرض صور الوصفات التكلفة والسعر والربح على لوح زجاجي: على الكمبيوتر عند تمرير المؤشر فوق الوصفة (أو دائمًا، من الإعدادات).','شريط التبويبات على الهاتف وأزرار الأعلى أصبحت من الزجاج السائل، ويستيقظ شريط ريكو بحركة صغيرة عند تشغيل ريكو.'],
  }},
  {id:'2026-12-15-liquid', date:'2026-12-15', notes:{
    en:['The sidebar highlight now stretches like a drop of water to the tab you press, and the tab opens at once.','From the big Rico page you opened through Ask, the new button beside Temporary chat shrinks it back into the small chat on the screen you were on.','Smart Transfer has a new day slider: tap or slide it to Today or Yesterday. It turns amber on yesterday so you always know which day you are recording.','Written pages work again: pages you added are there when you open the list, iPhone photos open reliably, and the page shows beside Manual Transfer too.'],
    ku:['ڕووناکی تابی لای تەنیشت ئێستا وەک دڵۆپە ئاو بۆ ئەو تابەی دەیدەیت درێژ دەبێتەوە، و تابەکە یەکسەر دەکرێتەوە.','لە پەڕەی گەورەی ریکۆ کە لە Ask کراوەتەوە، دوگمە نوێیەکەی تەنیشت چاتی کاتی دەیگەڕێنێتەوە بۆ چاتی بچووک لەسەر هەمان شاشە.','گواستنەوەی زیرەک سلایدەرێکی نوێی ڕۆژی هەیە: لێی بدە یان بیخزێنە بۆ ئەمڕۆ یان دوێنێ. لە دوێنێدا پرتەقاڵی دەبێت بۆ ئەوەی هەمیشە بزانیت بۆ کام ڕۆژ تۆمار دەکەیت.','لاپەڕە نووسراوەکان دووبارە کار دەکەن: لاپەڕە زیادکراوەکان کە لیستەکە دەکەیتەوە هەن، وێنەی ئایفۆن بە دڵنیاییەوە دەکرێنەوە، و لاپەڕەکە لە تەنیشت گواستنەوەی دەستیش دەردەکەوێت.'],
    ar:['يتمدد تمييز الشريط الجانبي الآن مثل قطرة ماء إلى التبويب الذي تضغطه، ويفتح التبويب فورًا.','من صفحة ريكو الكبيرة التي فتحتها عبر Ask، يعيدها الزر الجديد بجانب المحادثة المؤقتة إلى المحادثة الصغيرة على الشاشة نفسها.','في التحويل الذكي شريط جديد لاختيار اليوم: اضغطه أو اسحبه إلى اليوم أو الأمس. يصبح كهرمانيًا عند الأمس لتعرف دائمًا أي يوم تسجّل.','الصفحات المكتوبة تعمل من جديد: الصفحات المضافة تظهر عند فتح القائمة، وصور الآيفون تُفتح بثبات، وتظهر الصفحة بجانب التحويل اليدوي أيضًا.'],
  }},
  {id:'2026-12-15-rico-app', date:'2026-12-15', notes:{
    en:['Rico can now use the app for you. Ask him to turn a setting off, open something or fill it in, and he does it on your screen with his own cursor. On a phone he works behind a short "Rico is working" panel. He always asks before anything that sends or deletes, and Stop ends it.','Talk to Rico from any screen: Ask in the top bar opens a small chat over what you are doing. He knows which screen you are on and tells you straight away if one of his tools is not working.','Receipts: add a photo of the paper receipt. When Rico fills the receipt in Ricotta Restaurant, he uploads the photo too.','Smart Transfer reads a photo of a written page, out of stock items move to the bottom, and amounts can be added up, like 9.26+11.','The Shift workspace has clearer names and is in Rico\'s sidebar. Rico is on the team and you can message each other. Profiles without a photo are grey with your first letter. Chats can be filtered by person.'],
    ku:['ئێستا ریکۆ دەتوانێت ئەپەکە بۆت بەکاربهێنێت. پێی بڵێ ڕێکخستنێک بکوژێنێتەوە، شتێک بکاتەوە یان پڕی بکاتەوە، و لەسەر شاشەکەت بە نیشاندەری خۆی دەیکات. لە مۆبایلدا لە پشت پەڕەی «ریکۆ کار دەکات» کار دەکات. پێش هەر شتێک کە دەنێرێت یان دەسڕێتەوە هەمیشە دەپرسێت، و وەستان کۆتایی پێدەهێنێت.','لە هەر پەڕەیەکەوە قسە لەگەڵ ریکۆ بکە: پرسیار لە شریتی سەرەوە گفتوگۆیەکی بچووک دەکاتەوە. دەزانێت لە کام پەڕەیت و ڕاستەوخۆ پێت دەڵێت ئەگەر ئامرازێکی باش کار نەکات.','پسووڵەکان: وێنەی پسووڵە کاغەزییەکە زیاد بکە. کاتێک ریکۆ پسووڵەکە لە ریکۆتا ڕێستورانت پڕ دەکاتەوە، وێنەکەش بار دەکات.','گواستنەوەی زیرەک وێنەی پەڕەیەکی نووسراو دەخوێنێتەوە، کاڵا تەواوبووەکان دەچنە خوارەوە، و بڕەکان کۆ دەکرێنەوە، وەک 9.26+11.','شوێنی کاری شەفت ناوی ڕوونتری هەیە و لە لای ریکۆدایە. ریکۆ لە تیمەکەدایە و دەتوانن نامە بۆ یەکتر بنێرن. پرۆفایلی بێ وێنە خۆڵەمێشییە بە پیتی یەکەمی ناوت. گفتوگۆکان بە کەس جیا دەکرێنەوە.'],
    ar:['يستطيع ريكو الآن استخدام التطبيق نيابةً عنك. اطلب منه إيقاف إعداد أو فتح شيء أو تعبئته، فيفعل ذلك على شاشتك بمؤشره الخاص. على الهاتف يعمل خلف لوحة "ريكو يعمل". يسأل دائمًا قبل أي شيء يرسل أو يحذف، وزر الإيقاف ينهي العمل.','تحدث مع ريكو من أي شاشة: زر اسأل في الشريط العلوي يفتح محادثة صغيرة فوق ما تفعله. يعرف الشاشة التي أنت فيها ويخبرك فورًا إذا كانت إحدى أدواته لا تعمل جيدًا.','الإيصالات: أضف صورة الإيصال الورقي. عندما يعبئ ريكو الإيصال في نظام ريكوتا للمطعم، يرفع الصورة أيضًا.','النقل الذكي يقرأ صورة صفحة مكتوبة، والمواد النافدة تنتقل إلى الأسفل، ويمكن جمع الكميات مثل 9.26+11.','مساحة الوردية بأسماء أوضح وهي في الشريط الجانبي لريكو. ريكو ضمن الفريق ويمكنكم مراسلة بعضكم. الملفات بدون صورة رمادية بالحرف الأول. يمكن تصفية المحادثات حسب الشخص.']
  }},
  {id:'2026-12-13-shift', date:'2026-12-13', notes:{
    en:["Rico’s shift tools have more room. Stock Detective shows stock movements and discrepancies more clearly, and Prep Planner highlights missing ingredients.","Create one-time or repeating tasks in Schedules. Supplier order reminders now come through notifications instead of showing in Rico.","On phones, Rico suggests messages you can tap and gives you a clearer button to remove an attached photo. The monthly report and usual-order preview also have new layouts."],
    ku:["ئامرازەکانی شەفتی ریکۆ شوێنی زیاتریان هەیە. پشکنینی کۆگا جووڵە و جیاوازییەکانی کۆگا ڕوونتر پیشان دەدات و پلانی ئامادەکاری پێکهاتە کەمەکان دەردەخات.","لە خشتەکاندا کاری یەکجارەیی یان دووبارەبووەوە دروست بکە. بیرخستنەوەی داواکاریی دابینکەر ئێستا بە ئاگادارکردنەوە دێت، نەک لە ناو ریکۆ.","لە مۆبایلدا ریکۆ پەیامی ئامادە پێشنیار دەکات و دوگمەی لابردنی وێنەی هاوپێچ ڕوونترە. ڕاپۆرتی مانگانە و پێشبینینی داواکاریی ئاسایی شێوازی نوێیان هەیە."],
    ar:["أدوات الوردية في ريكو أصبحت أوسع. يعرض فحص المخزون الحركات والفروقات بوضوح أكبر، ويبرز مخطط التحضير المكونات الناقصة.","أنشئ مهام لمرة واحدة أو مهام متكررة من الجداول. تذكيرات طلبات الموردين أصبحت تصل عبر الإشعارات بدلًا من ظهورها في ريكو.","على الهاتف، يعرض ريكو رسائل مقترحة يمكنك الضغط عليها وزرًا أوضح لإزالة الصورة المرفقة. كما تغيّر تصميم التقرير الشهري ومعاينة الطلب المعتاد."],
  }},
  {id:'2026-12-11-attribution', date:'2026-12-11', notes:{
    en:['Profile photos stay visible after saving. Orders, receipts, transfers, scheduled tasks and activity show the name and photo for the person recorded on each action.'],
    ku:['وێنەی پرۆفایل دوای پاشەکەوتکردن دەمێنێتەوە. داواکارییەکان، پسووڵەکان، گواستنەوەکان، کارە خشتەکراوەکان و چالاکییەکان ناو و وێنەی ئەو کەسە پیشان دەدەن کە کارەکەی کردووە.'],
    ar:['تبقى صور الملف الشخصي ظاهرة بعد الحفظ. تعرض الطلبات والإيصالات والتحويلات والمهام المجدولة وسجل النشاط اسم وصورة الشخص المسجّل لكل إجراء.'],
  }},
  {id:'2026-12-10-rico', date:'2026-12-10', notes:{
    en:['Rico is back, with a calm new home in Ricotta green: a greeting, one line saying what needs you, and a short list of order requests and late orders.','Notes on each other\'s screens: ask Rico to write Ahmad that you miss him, with hearts, confetti or stars. It stays on his screen until he puts it away, and he can send one back. Rico asks who may see it if you don\'t say.','Order requests: Ahmad can ask Rico to remind Yunis to order things. Only items Yunis can order are allowed, and the request waits on his Order screen with Add to basket and Send to supplier.','Settings, Phone number: link your number with a 6-digit code sent by WhatsApp or SMS.','Admin, Connections: connect Google (Calendar, Sheets, Drive, Gmail) and websites, so Rico can use them. Anything that adds or sends shows a card first.','The shift tools are tidier, with day buttons for supplier cutoffs and every message in your language. The send button is a small circle again.'],
    ku:['ریکۆ گەڕایەوە، لەگەڵ ماڵێکی نوێی ئارام بە سەوزی ریکۆتا: سڵاوێک، دێڕێک کە دەڵێت چی پێویستی بە تۆیە، و لیستێکی کورتی داواکارییەکان و داواکارییە دواکەوتووەکان.','تێبینی لەسەر شاشەی یەکتر: داوا لە ریکۆ بکە بۆ ئەحمەد بنووسێت کە بیرت کردووە، بە دڵ یان کاغەزی ڕەنگاوڕەنگ یان ئەستێرە. لەسەر شاشەکەی دەمێنێتەوە تا لای دەبات، و دەتوانێت یەکێک بنێرێتەوە. ئەگەر نەڵێیت کێ بیبینێت، ریکۆ دەپرسێت.','داواکاری داواکردن: ئەحمەد دەتوانێت داوا لە ریکۆ بکات یونس ئاگادار بکاتەوە شتێک داوا بکات. تەنها ئەو کاڵایانەی یونس دەتوانێت داوایان بکات، و داواکارییەکە لەسەر شاشەی داواکاری چاوەڕێ دەکات لەگەڵ زیادکردن بۆ سەبەتە و ناردن بۆ دابینکەر.','ڕێکخستنەکان، ژمارەی مۆبایل: ژمارەکەت ببەستە بە کۆدێکی 6 ژمارەیی کە بە واتسئاپ یان SMS دێت.','بەڕێوەبەر، پەیوەندییەکان: Google (ساڵنامە، شیت، درایڤ، جیمەیڵ) و ماڵپەڕەکان ببەستە، بۆ ئەوەی ریکۆ بەکاریان بهێنێت. هەر شتێک زیاد بکات یان بنێرێت سەرەتا کارتێک پیشان دەدات.','ئامرازەکانی شەفت ڕێکترن، بە دوگمەی ڕۆژ بۆ کاتی داواکردنی دابینکەران و هەموو نامەیەک بە زمانی خۆت. دوگمەی ناردن دیسان بازنەیەکی بچووکە.'],
    ar:['عاد ريكو بصفحة رئيسية هادئة جديدة بأخضر ريكوتا: تحية، وسطر يقول ما يحتاجك، وقائمة قصيرة بطلبات الطلب والطلبات المتأخرة.','ملاحظات على شاشات بعضكم: اطلب من ريكو أن يكتب لأحمد أنك تفتقده، بقلوب أو قصاصات ملونة أو نجوم. تبقى على شاشته حتى يزيلها، ويمكنه أن يرسل واحدة بالمقابل. يسأل ريكو من يمكنه رؤيتها إن لم تقل.','طلبات الطلب: يمكن لأحمد أن يطلب من ريكو تذكير يونس بطلب أشياء. المواد التي يستطيع يونس طلبها فقط، وينتظر الطلب في شاشة الطلب لديه مع أضف إلى السلة وأرسل إلى المورّد.','الإعدادات، رقم الهاتف: اربط رقمك برمز من 6 أرقام يصلك عبر واتساب أو SMS.','الإدارة، الاتصالات: اربط Google (التقويم وجداول البيانات وDrive وGmail) والمواقع ليستخدمها ريكو. أي إضافة أو إرسال يظهر في بطاقة أولاً.','أدوات الوردية أرتب، بأزرار أيام لمواعيد المورّدين وكل رسالة بلغتك. زر الإرسال دائرة صغيرة من جديد.'],
  }},
  {id:'2026-12-08-gemini', date:'2026-12-08', notes:{
    en:['The assistant is now Gemini, with a new clean look: a rainbow sparkle, Hello with your name, a simple message box with a + button for photos and tools, a calmer sidebar, and Temporary chat and New chat at the top. It still runs on Claude Haiku.','Drag a recipe onto another category to move it, or hold it and choose Move to. Gemini can move recipes too.','Profit by recipe shows a bar for each recipe: what it costs and what you keep.','Sharing a recipe is easier to read and copies its photo too.','Cost over time is a clean step chart, with each price change listed plainly under it.','Last prices now look back 6 months, so items bought only now and then still have a price.'],
    ku:['یاریدەدەرەکە ئێستا Geminiیە، بە ڕووکارێکی نوێ و پاک: ئەستێرەیەکی ڕەنگاوڕەنگ، سڵاو بە ناوی خۆت، سندوقێکی سادەی نامە لەگەڵ دوگمەی + بۆ وێنە و ئامرازەکان، لایەنێکی ئارامتر، و گفتوگۆی کاتی و گفتوگۆی نوێ لە سەرەوە. هێشتا بە Claude Haiku کار دەکات.','ڕێسیپییەک ڕابکێشە بۆ سەر پۆلێکی تر بۆ گواستنەوەی، یان دایبگرە و گواستنەوە بۆ هەڵبژێرە. Gemini دەتوانێت ڕێسیپی بگوازێتەوە.','قازانج بەپێی ڕێسیپی بۆ هەر ڕێسیپییەک هێڵێک پیشان دەدات: تێچوو و ئەوەی بۆت دەمێنێتەوە.','ناردنی ڕێسیپی خوێندنەوەی ئاسانترە و وێنەکەشی کۆپی دەکات.','تێچوو بە درێژایی کات هێڵکارییەکی پلەیی پاکە، و هەر گۆڕانێکی نرخ بە ڕوونی لە ژێریدا نووسراوە.','دوایین نرخەکان ئێستا ٦ مانگ بۆ دواوە دەڕوانن، بۆیە ئەو کاڵایانەی جارجار دەکڕدرێن هێشتا نرخیان هەیە.'],
    ar:['المساعد الآن Gemini بمظهر جديد ونظيف: نجمة ملونة، ومرحبًا باسمك، وصندوق رسائل بسيط مع زر + للصور والأدوات، وشريط جانبي أهدأ، ومحادثة مؤقتة ومحادثة جديدة في الأعلى. ما زال يعمل بـ Claude Haiku.','اسحب وصفة إلى فئة أخرى لنقلها، أو اضغط عليها مطولًا واختر نقل إلى. يمكن لـ Gemini نقل الوصفات أيضًا.','الربح لكل وصفة يعرض شريطًا لكل وصفة: تكلفتها وما يبقى لك.','مشاركة الوصفة أسهل قراءة وتنسخ صورتها أيضًا.','التكلفة عبر الوقت مخطط درجات نظيف، مع كل تغيير في السعر مكتوب بوضوح تحته.','آخر الأسعار تعود الآن 6 أشهر، فالمواد التي تُشترى أحيانًا يبقى لها سعر.'],
  }},
  {id:'2026-12-08-polish', date:'2026-12-08', notes:{
    en:['Rico names chats like other AI apps: a short topic such as Greeting or Cheese orders, never a copy of your message. Old chats are renamed by themselves.','Items in Recipes can have their own price: write what you pay and how it is bought (one carton has 24 pieces, one piece is 20 grams) and the cost is worked out for you.','Ask Rico which measure fits an item; it suggests, asks when unsure and saves the ones you tick.','Profit by recipe has a new page, opened from the chart button beside Search.','Switches change only when you tap them. Manage, Record and History have tidier tops, and the order cards and the Monthly report have a new look.','Hold a photo for Copy image. Menus fit in narrow windows, and holding is quicker.','Edit recipe has its Back button again, and Back from a recipe returns to the same place in the list.'],
    ku:['ریکۆ ناوی گفتوگۆکان وەک ئەپە زیرەکەکانی تر دادەنێت: بابەتێکی کورت وەک سڵاوکردن یان داواکاری پەنیر، هەرگیز نامەکەت کۆپی ناکات. گفتوگۆ کۆنەکان خۆیان ناویان دەگۆڕدرێت.','کاڵاکانی ڕێسیپی دەتوانن نرخی خۆیان هەبێت: ئەوەی دەیدەیت و چۆن دەکڕدرێت بنووسە (کارتۆنێک ٢٤ دانەیە، دانەیەک ٢٠ گرامە) و تێچووەکە بۆت حیساب دەکرێت.','لە ریکۆ بپرسە کام پێوانە بۆ کاڵایەک دەگونجێت؛ پێشنیار دەکات، کاتێک دڵنیا نییە دەپرسێت و ئەوانەی نیشانەت لێداون پاشەکەوت دەکات.','قازانجی هەر ڕێسیپییەک لاپەڕەیەکی نوێی هەیە، لە دوگمەی هێڵکاری تەنیشت گەڕان دەکرێتەوە.','سویچەکان تەنها بە لێدان دەگۆڕێن. سەرەوەی بەڕێوەبردن، تۆمار و مێژوو ڕێکترن، و کارتی داواکارییەکان و ڕاپۆرتی مانگانە ڕووکاری نوێیان هەیە.','وێنەیەک بگرە بۆ کۆپیکردنی وێنە. لیستەکان لە پەنجەرەی تەسکدا جێیان دەبێتەوە، و گرتن خێراترە.','دەستکاریکردنی ڕێسیپی دووبارە دوگمەی گەڕانەوەی هەیە، و گەڕانەوە لە ڕێسیپییەک دەتباتەوە هەمان شوێنی لیستەکە.'],
    ar:['يسمّي ريكو المحادثات كتطبيقات الذكاء الأخرى: موضوع قصير مثل تحية أو طلبات الجبن، ولا ينسخ رسالتك أبدًا. تُعاد تسمية المحادثات القديمة تلقائيًا.','يمكن لمواد الوصفات أن يكون لها سعرها الخاص: اكتب ما تدفعه وكيف يُشترى (كرتونة فيها ٢٤ قطعة، والقطعة ٢٠ غرامًا) وتُحسب التكلفة لك.','اسأل ريكو عن وحدة القياس المناسبة لمادة؛ يقترح، ويسأل عندما لا يكون متأكدًا، ويحفظ ما تختاره.','للربح لكل وصفة صفحة جديدة، تُفتح من زر الرسم البياني بجانب البحث.','المفاتيح تتغير بالنقر فقط. أعلى الإدارة والسجل والتاريخ أكثر ترتيبًا، ولبطاقات الطلبات والتقرير الشهري شكل جديد.','اضغط مطولًا على صورة لنسخ الصورة. القوائم تتسع في النوافذ الضيقة، والضغط المطول أسرع.','عاد زر الرجوع إلى تعديل الوصفة، والرجوع من وصفة يعيدك إلى المكان نفسه في القائمة.']
  }},
  {id:'2026-12-07-recipes', date:'2026-12-07', notes:{
    en:['Ahmad\'s top bar shows Ricotta\'s recipes in place of the dollar rate.','Recipes: square photos, and three looks in Settings (Big, Two a row, Small rows). Card stack shows one big card at a time.','Margin board: every recipe with its margin, lowest first, and the menu price that would keep enough.','Cost over time on each recipe, with the price changes that moved it.','Send a recipe on WhatsApp for a new barista: what you need, the steps and allergies, no prices.','Allergy labels (nuts, dairy, gluten, eggs and more) are found from item names and can be changed.','Items: easier to read, only the units each item comes in, ml for items bought by weight, and a price by hand when Ricotta Restaurant has none. Prices are read once a day, with Check now.'],
    ku:['شریتی سەرەوەی ئەحمەد لە جیاتی نرخی دۆلار ڕێسیپییەکانی ریکۆتا پیشان دەدات.','ڕێسیپییەکان: وێنەی چوارگۆشە، و سێ شێوە لە ڕێکخستنەکاندا (گەورە، دوو لە ڕیزێک، ڕیزی بچووک). کارتی سەریەک هەر جارە یەک کارتی گەورە پیشان دەدات.','تەختەی قازانج: هەموو ڕێسیپییەکان بە قازانجەکەیانەوە، کەمترین سەرەتا، و ئەو نرخەی قازانجی تەواو دەهێڵێتەوە.','تێچوو بە درێژایی کات لەسەر هەر ڕێسیپییەک، لەگەڵ ئەو گۆڕانکارییانەی نرخ کە جووڵاندوویانە.','ناردنی ڕێسیپی بە واتسئاپ بۆ باریستایەکی نوێ: چی پێویستە، هەنگاوەکان و هەستیارییەکان، بێ نرخ.','هەستیارییەکان (چەرەز، شیرەمەنی، گلوتین، هێلکە و زیاتر) لە ناوی کاڵاکانەوە دەزانرێن و دەتوانرێن بگۆڕدرێن.','کاڵاکان: ئاسانتر بۆ خوێندنەوە، تەنها ئەو یەکانەی هەر کاڵایەک پێیان دێت، مل بۆ ئەوانەی بە کێش دەکڕدرێن، و نرخی دەستی کاتێک ریکۆتا ڕێستۆرانت نرخی نییە. نرخەکان ڕۆژی جارێک دەخوێندرێنەوە.'],
    ar:['يعرض الشريط العلوي لأحمد وصفات ريكوتا بدل سعر الدولار.','الوصفات: صور مربعة، وثلاثة أشكال في الإعدادات (كبيرة، اثنتان في الصف، صفوف صغيرة). كومة البطاقات تعرض بطاقة كبيرة واحدة في كل مرة.','لوحة الهوامش: كل الوصفات مع هامشها، الأقل أولًا، وسعر القائمة الذي يحقق الهامش الكافي.','التكلفة عبر الوقت في كل وصفة، مع تغيّرات الأسعار التي حرّكتها.','إرسال وصفة عبر واتساب لباريستا جديد: المكونات والخطوات والحساسية، بلا أسعار.','علامات الحساسية (مكسرات، ألبان، غلوتين، بيض وغيرها) تُعرف من أسماء المواد ويمكن تغييرها.','المواد: أسهل قراءة، فقط الوحدات التي تأتي بها كل مادة، والمل للمواد التي تُشترى بالوزن، وسعر يدوي عندما لا يوجد سعر في ريكوتا ريستورانت. تُقرأ الأسعار مرة في اليوم.'],
  }},
  {id:'2026-12-07-native', date:'2026-12-07', notes:{
    en:['Ricotta has a new look made for iPhone: glass bars at the top and bottom, grey pages with white rows, and solid tab icons.','Hold a tab and slide along the bar to move between tabs. The tab opens when you let go.','One look for everyone: the theme and app icon choices are gone.','Signing in starts on a calm green welcome page.'],
    ku:['ریکۆتا ڕووکارێکی نوێی هەیە کە بۆ ئایفۆن دروستکراوە: شریتی شووشەیی لە سەرەوە و خوارەوە، لاپەڕەی خۆڵەمێشی لەگەڵ ڕیزی سپی، و ئایکۆنی پڕی تابەکان.','تابێک بگرە و بە درێژایی شریتەکە بیخلیسکێنە بۆ گواستنەوە لە نێوان تابەکاندا. تابەکە کاتێک دەکرێتەوە کە پەنجەت هەڵدەگریت.','یەک ڕووکار بۆ هەمووان: هەڵبژاردنی ڕووکار و ئایکۆنی ئەپ لابراون.','چوونەژوورەوە بە لاپەڕەیەکی بەخێرهاتنی سەوزی ئارام دەست پێدەکات.'],
    ar:['لريكوتا مظهر جديد مصمم للآيفون: أشرطة زجاجية في الأعلى والأسفل، وصفحات رمادية بصفوف بيضاء، وأيقونات تبويب ممتلئة.','اضغط مطولًا على تبويب واسحب على الشريط للتنقل بين التبويبات. يُفتح التبويب عندما ترفع إصبعك.','مظهر واحد للجميع: أُزيلت خيارات السمة وأيقونة التطبيق.','يبدأ تسجيل الدخول بصفحة ترحيب خضراء هادئة.'],
  }},
  {id:'2026-12-05-fixes', date:'2026-12-05', notes:{
    en:['Tapping Send via WhatsApp marks the supplier as sent right away again, with no extra step.','Orders that could not be saved stay in Settings until they are saved. An order from a month that has ended can be exported, then removed from the phone.','Receipts from Ricotta Restaurant are no longer removed after one short read. Reports, exports and Rico say when a month is only partly read, and a dollar price without a rate on its receipt is marked as an estimate.','Wrong PINs typed somewhere else no longer lock the phones the kitchen uses every day.','Tools search finds a tool by its full name, the monthly report counts everyone who sent orders, and the morning check in Rico\'s messages now covers Cloud Rico too.'],
    ku:['دانانی ناردن لە ڕێگەی واتسئاپ دیسان دابینکەرەکە یەکسەر وەک نێردراو دیاری دەکات، بێ هەنگاوی زیادە.','ئەو داواکارییانەی پاشەکەوت نەکران لە ڕێکخستنەکاندا دەمێننەوە تا پاشەکەوت دەکرێن. داواکاری مانگێکی تەواوبوو دەتوانرێت هەناردە بکرێت و پاشان لە مۆبایلەکە لاببرێت.','پسوولەکانی ریکۆتا ڕێستۆرانت ئیتر دوای یەک خوێندنەوەی کورت لانابرێن. ڕاپۆرت، هەناردە و ریکۆ دەڵێن کە مانگێک تەنها بەشێکی خوێندراوەتەوە، و نرخی دۆلارێک کە پسوولەکەی نرخی دۆلاری تێدا نییە وەک نزیکەیی نیشان دەدرێت.','ئەو PINە هەڵانەی لە شوێنێکی تر دەنووسرێن ئیتر ئەو مۆبایلانە داناخەن کە چێشتخانە ڕۆژانە بەکاریان دەهێنێت.','گەڕان لە ئامرازەکاندا ئامرازێک بە ناوی تەواوی دەدۆزێتەوە، ڕاپۆرتی مانگانە هەموو ئەوانە دەژمێرێت کە داواکارییان ناردووە، و پشکنینی بەیانیان لە نامەکانی ریکۆدا ئێستا ریکۆی هەوریش دەگرێتەوە.'],
    ar:['الضغط على إرسال عبر واتساب يعلّم المورّد كمُرسل فورًا من جديد، دون خطوة إضافية.','تبقى الطلبات التي تعذّر حفظها في الإعدادات حتى تُحفظ. ويمكن تصدير طلب من شهر انتهى ثم حذفه من الهاتف.','لم تعد إيصالات ريكوتا ريستورانت تُحذف بعد قراءة واحدة ناقصة. تذكر التقارير والتصدير وريكو متى قُرئ الشهر جزئيًا فقط، ويُعلَّم سعر الدولار الذي لا سعر صرف على إيصاله بأنه تقديري.','لم تعد أرقام PIN الخاطئة المكتوبة في مكان آخر تقفل الهواتف التي يستخدمها المطبخ كل يوم.','يجد البحث في الأدوات الأداة باسمها الكامل، ويحسب التقرير الشهري كل من أرسل طلبات، وأصبح الفحص الصباحي في رسائل ريكو يشمل ريكو السحابي أيضًا.'],
  }},
  {id:'2026-12-04-report-assistant', date:'2026-12-04', notes:{
    en:['History has a small Monthly report button. Open it to see the redesigned full-screen report, change periods, check activity and compare orders.','Rico’s quick questions are easier to scan, and the message and Tools controls have aligned icons and clearer labels.'],
    ku:['لە مێژوودا دوگمەیەکی بچووک بۆ ڕاپۆرتی مانگانە هەیە. بیکەرەوە بۆ بینینی ڕاپۆرتی نوێ بە شاشەی پڕ، گۆڕینی ماوە، بینینی چالاکی و بەراوردکردنی داواکارییەکان.','پرسیارە خێراکان لە ریکۆ ئاسانتر دەخوێندرێنەوە، و ئایکۆن و ناونیشانەکانی خانەی نامە و ئامرازەکان ڕێکخراوترن.'],
    ar:['في السجل زر صغير للتقرير الشهري. افتحه لرؤية التقرير الجديد بملء الشاشة وتغيير الفترة ومراجعة النشاط ومقارنة الطلبات.','أصبحت الأسئلة السريعة في ريكو أسهل قراءة، مع محاذاة الأيقونات ووضوح التسميات في صندوق الرسائل وقائمة الأدوات.']} },
  {id:'2026-12-04-polish', date:'2026-12-04', notes:{
    en:['The report card in History has a new look: a ring that fills as more days have orders, the whole month as a strip of days, what was ordered most, the usual time orders go out, the busiest day and how this month compares with last month by the same day.','The report card also points out items that were regular last month and not ordered yet, or what is new this month.','Rico\'s message box is clean and calm: no green frame and no line on top. On a computer you type on top and the buttons sit below.','Tools has a new look: a search with an icon, three small groups and a round tick on the tools you picked. Searching for a tool works now.','Picked tools show as a small quiet line above your message instead of pills beside it.','Sources under an answer show each website\'s own icon and the page title.','The sidebar notch stretches more softly, with rounded ends.','Mac app: the icons in the floating pill beside the window show again.'],
    ku:['کارتی ڕاپۆرت لە مێژوودا ڕووکارێکی نوێی هەیە: بازنەیەک کە بە زیادبوونی ڕۆژانی داواکاری پڕ دەبێت، هەموو مانگەکە وەک ڕیزێک ڕۆژ، زۆرترین داواکراو، کاتی ئاسایی ناردن، قەرەباڵغترین ڕۆژ و بەراوردی ئەم مانگە بە مانگی پێشوو تا هەمان ڕۆژ.','کارتی ڕاپۆرت ئەو کاڵایانەش نیشان دەدات کە مانگی پێشوو بەردەوام بوون و هێشتا داوا نەکراون، یان ئەوەی ئەم مانگە نوێیە.','خانەی نامەی ریکۆ پاک و ئارامە: بێ چوارچێوەی سەوز و بێ دێڕ لە سەرەوە. لە کۆمپیوتەردا لە سەرەوە دەنووسیت و دوگمەکان لە خوارەوەن.','ئامرازەکان ڕووکارێکی نوێیان هەیە: گەڕانێک لەگەڵ ئایکۆن، سێ گرووپی بچووک و نیشانەیەکی بازنەیی لەسەر ئەو ئامرازانەی هەڵتبژاردوون. گەڕان بۆ ئامراز ئێستا کار دەکات.','ئامرازە هەڵبژێردراوەکان وەک دێڕێکی بچووکی هێمن لە سەرووی نامەکەتەوە دەردەکەون لە جیاتی دوگمە لە تەنیشتیەوە.','سەرچاوەکانی ژێر وەڵامێک ئایکۆنی خودی هەر ماڵپەڕێک و ناونیشانی پەڕەکە نیشان دەدەن.','کەوانەی لیستی لاتەنیشت نەرمتر درێژ دەبێتەوە، بە سەرە خڕەکان.','ئەپی ماک: ئایکۆنەکانی ناو حەبە سەرئاوکەوتووەکەی تەنیشت پەنجەرەکە دیسان دەردەکەون.'],
    ar:['بطاقة التقرير في السجل بمظهر جديد: حلقة تمتلئ كلما زادت الأيام التي فيها طلبات، والشهر كله كشريط من الأيام، والأكثر طلبًا، ووقت الإرسال المعتاد، وأكثر الأيام ازدحامًا، ومقارنة هذا الشهر بالشهر الماضي حتى اليوم نفسه.','تشير بطاقة التقرير أيضًا إلى المواد التي كانت معتادة الشهر الماضي ولم تُطلب بعد، أو إلى الجديد هذا الشهر.','صندوق رسائل ريكو نظيف وهادئ: بلا إطار أخضر وبلا سطر في الأعلى. على الحاسوب تكتب في الأعلى والأزرار في الأسفل.','للأدوات مظهر جديد: بحث مع أيقونة، وثلاث مجموعات صغيرة، وعلامة دائرية على الأدوات التي اخترتها. البحث عن أداة يعمل الآن.','تظهر الأدوات المختارة كسطر صغير هادئ فوق رسالتك بدلًا من أزرار بجانبها.','تعرض المصادر تحت الإجابة أيقونة كل موقع وعنوان الصفحة.','يتمدد تجويف الشريط الجانبي بنعومة أكبر، بأطراف مستديرة.','تطبيق Mac: تظهر الأيقونات في الحبة العائمة بجانب النافذة من جديد.']}},
  {id:'2026-12-04-tools', date:'2026-12-04', notes:{
    en:['Dark mode is black again. Green stays in the sidebar, the order card and small accents.','The sidebar notch now moves like a drop of water: it stretches toward the new tab, then pulls in behind it.','Rico has Tools, like other AI apps: press Tools to browse or search them, or type @ and a name in your message. Picked tools show as small pills and go with that message.','On a computer a new chat has the message box right under "How can I help today?". On a phone it stays at the bottom.','Mac app: when the window is not full screen, folding the sidebar sends its icons into a floating pill right next to the window.'],
    ku:['دۆخی تاریک دیسان ڕەشە. سەوز لە لیستی لاتەنیشت، کارتی داواکاری و شوێنە بچووکەکاندا دەمێنێتەوە.','کەوانەی لیستی لاتەنیشت ئێستا وەک دڵۆپێک ئاو دەجووڵێت: بەرەو تابە نوێیەکە درێژ دەبێتەوە و پاشان لە دوایدا کۆ دەبێتەوە.','ریکۆ ئامرازی هەیە وەک ئەپەکانی تری زیرەکی دەستکرد: ئامرازەکان دابگرە بۆ گەڕان تێیاندا، یان لە نامەکەتدا @ و ناوێک بنووسە. ئامرازە هەڵبژێردراوەکان وەک نیشانەی بچووک دەردەکەون و لەگەڵ ئەو نامەیە دەچن.','لە کۆمپیوتەر گفتوگۆیەکی نوێ خانەی نووسینی ڕاستەوخۆ لە ژێر «ئەمڕۆ چۆن یارمەتیت بدەم؟» هەیە. لە مۆبایل لە خوارەوە دەمێنێتەوە.','ئەپی ماک: کاتێک پەنجەرەکە پڕ شاشە نییە، بچووککردنەوەی لیستی لاتەنیشت ئایکۆنەکانی دەنێرێتە حەبێکی سەرئاو لە تەنیشت پەنجەرەکە.'],
    ar:['الوضع الداكن أسود من جديد. يبقى الأخضر في الشريط الجانبي وبطاقة الطلب واللمسات الصغيرة.','تجويف الشريط الجانبي يتحرك الآن كقطرة ماء: يمتد نحو التبويب الجديد ثم ينسحب خلفه.','لريكو أدوات مثل تطبيقات الذكاء الاصطناعي الأخرى: اضغط الأدوات لتصفحها أو البحث فيها، أو اكتب @ واسمها في رسالتك. تظهر الأدوات المختارة كحبات صغيرة وترسل مع تلك الرسالة.','على الحاسوب تبدأ المحادثة الجديدة وصندوق الرسالة تحت "كيف يمكنني المساعدة اليوم؟" مباشرة. على الهاتف يبقى في الأسفل.','تطبيق ماك: عندما لا تكون النافذة بملء الشاشة، طي الشريط الجانبي يرسل أيقوناته إلى حبة عائمة بجانب النافذة.']}},
  {id:'2026-12-04-green', date:'2026-12-04', notes:{
    en:['Ricotta\'s own colours are fresher: deep forest greens with soft sage, in light and dark.','Rico has a new look: a darker glass orb, a grey hello above "How can I help today?", and a message box with a tinted strip on top.','On a computer the sidebar is dark green and the chosen tab joins the page with a smooth curved notch that glides when you switch tabs. Fold it with the arrow to keep round icons only.','Mac app: a new Deep Blue theme.'],
    ku:['ڕەنگەکانی ریکۆتا زیندووترن: سەوزی تۆخی دارستان لەگەڵ سەوزی کاڵ، لە ڕووناک و تاریکدا.','ریکۆ ڕووکارێکی نوێی هەیە: گۆیەکی شووشەیی تۆختر، سڵاوێکی خۆڵەمێشی لە سەرووی «ئەمڕۆ چۆن یارمەتیت بدەم؟» و خانەی نووسین بە هێڵێکی ڕەنگاوی لە سەرەوە.','لە کۆمپیوتەر لیستی لاتەنیشت سەوزی تۆخە و تابی هەڵبژێردراو بە کەوانەیەکی نەرم بە پەڕەکەوە دەلکێت و کاتی گۆڕینی تاب بە نەرمی دەخزێت. بە تیرەکە بچووکی بکەرەوە بۆ ئەوەی تەنها ئایکۆنی خڕ بمێنێت.','ئەپی ماک: ڕووکاری نوێی شینی قووڵ.'],
    ar:['ألوان ريكوتا الأساسية أكثر حيوية: أخضر غابة داكن مع أخضر مريمي ناعم، في الوضعين الفاتح والداكن.','لريكو مظهر جديد: كرة زجاجية أغمق، وتحية رمادية فوق "كيف يمكنني المساعدة اليوم؟"، وصندوق رسالة بشريط ملون في أعلاه.','على الحاسوب الشريط الجانبي أخضر داكن، والتبويب المختار يتصل بالصفحة بتجويف منحنٍ ناعم ينزلق عند تبديل التبويبات. اطوه بالسهم لتبقى الأيقونات الدائرية فقط.','تطبيق ماك: سمة جديدة باسم أزرق عميق.']}},
  {id:'2026-12-03-holo', date:'2026-12-03', notes:{
    en:['Rico\'s question cards have a thin neon rim in your theme\'s colours, with a neon icon and no arrow.','The streak is a warm flame coin in a glass pill. It stays grey until today\'s order is sent.','The glass orb now shows for Rico everywhere, including the Mac theme preview, search and Admin.'],
    ku:['کارتەکانی پرسیاری ریکۆ لێوارێکی نیۆنی باریکیان هەیە بە ڕەنگەکانی ڕووکارەکەت، لەگەڵ ئایکۆنی نیۆن و بێ تیر.','زنجیرەکە سکەیەکی گەرمی بڵێسەیە لە ناو حەبێکی شووشەیی. تا داواکاری ئەمڕۆ نەنێردرێت خۆڵەمێشی دەمێنێتەوە.','گۆی شووشەیی ئێستا لە هەموو شوێنێک بۆ ریکۆ دەردەکەوێت، لەوانە پیشاندانی ڕووکاری ماک، گەڕان و بەڕێوەبەر.'],
    ar:['بطاقات أسئلة ريكو لها إطار نيون رفيع بألوان سمتك، مع أيقونة نيون وبدون سهم.','السلسلة الآن عملة لهب دافئة داخل حبة زجاجية. تبقى رمادية حتى يُرسل طلب اليوم.','الكرة الزجاجية تظهر الآن لريكو في كل مكان، ومنها معاينة سمة ماك والبحث والإدارة.']}},
  {id:'2026-12-03-assistant', date:'2026-12-03', notes:{
    en:['Rico is now Rico, everywhere: the app, Rico Live, Telegram and the Mac app.','A new look: a glass orb, "How can I help you today?" with question cards, coloured message bubbles, sources as small chips and a glass message box.','Mac app: a new Glass theme in soft lavender, with frosted glass cards and a blue-violet orb.'],
    ku:['ریکۆ ئێستا ناوی ریکۆیە لە هەموو شوێنێک: ئەپەکە، ریکۆ Live، تێلێگرام و ئەپی ماک.','ڕووکارێکی نوێ: گۆیەکی شووشەیی، «ئەمڕۆ چۆن یارمەتیت بدەم؟» لەگەڵ کارتی پرسیار، نامەی ڕەنگاوڕەنگ، سەرچاوەکان وەک نیشانەی بچووک و خانەی نووسینی شووشەیی.','ئەپی ماک: ڕووکاری نوێی شووشە بە مۆری کاڵ، کارتی شووشەیی و گۆیەکی شین و مۆر.'],
    ar:['أصبح ريكو الآن ريكو في كل مكان: التطبيق وريكو Live وتيليجرام وتطبيق ماك.','مظهر جديد: كرة زجاجية، «كيف يمكنني مساعدتك اليوم؟» مع بطاقات أسئلة، فقاعات رسائل ملونة، المصادر كشارات صغيرة وصندوق كتابة زجاجي.','تطبيق ماك: سمة زجاج جديدة بلون الخزامى الهادئ، مع بطاقات زجاجية وكرة زرقاء بنفسجية.']}},
  {id:'2026-12-03-report', date:'2026-12-03', notes:{
    en:['The report card opens full screen. Pick this month, any past month or all time at the top.','Mac app: Theme and app icon is full screen with a bigger, real preview of the app. Light and Dark there only change the preview. The Ricotta R icon is removed.'],
    ku:['کارتی ڕاپۆرت بە شاشەی پڕ دەکرێتەوە. لە سەرەوە ئەم مانگە، هەر مانگێکی ڕابردوو یان هەموو کات هەڵبژێرە.','ئەپی ماک: ڕووکار و ئایکۆنی ئەپ بە شاشەی پڕە لەگەڵ پیشاندانێکی گەورەتر و ڕاستەقینەی ئەپەکە. ڕووناک و تاریک لەوێ تەنها پیشاندانەکە دەگۆڕن. ئایکۆنی Ricotta R لابرا.'],
    ar:['تفتح بطاقة التقرير بملء الشاشة. اختر هذا الشهر أو أي شهر سابق أو كل الوقت من الأعلى.','تطبيق Mac: السمة وأيقونة التطبيق بملء الشاشة مع معاينة أكبر وحقيقية للتطبيق. الفاتح والداكن هناك يغيّران المعاينة فقط. أُزيلت أيقونة Ricotta R.']}},
  {id:'2026-12-03-live', date:'2026-12-03', notes:{
    en:['Rico Live opens attached to Smart Transfer on Transfers and to the top of Receipts on Receipts, looks like part of the page, and glides when you attach, detach or make it bigger. Full screen dims the page behind it. Dropdowns open over it.','New keys: G hides Rico Live and shows it again. L switches the language.'],
    ku:['ریکۆ ڕاستەوخۆ لە گواستنەوەکان بە گواستنەوەی زیرەکەوە و لە وەسڵەکان لە سەرەوەی پەڕەکە دەبەسترێتەوە، وەک بەشێک لە پەڕەکە دەردەکەوێت، و بە نەرمی دەجوڵێت کاتێک دەیبەستیتەوە، جیای دەکەیتەوە یان گەورەی دەکەیت. شاشەی پڕ پەڕەکەی پشتەوە تاریک دەکات. لیستە کراوەکان لەسەری دەکرێنەوە.','کلیلی نوێ: G ریکۆ ڕاستەوخۆ دەشارێتەوە و دووبارە پیشانی دەداتەوە. L زمان دەگۆڕێت.'],
    ar:['يفتح ريكو مباشر مرسى في التحويل الذكي في التحويلات وأعلى صفحة الإيصالات في الإيصالات، ويبدو جزءًا من الصفحة، وينزلق بسلاسة عند الإرساء أو الفصل أو التكبير. الشاشة الكاملة تعتّم الصفحة خلفه. القوائم المنسدلة تفتح فوقه.','مفاتيح جديدة: G يخفي ريكو مباشر ويظهره مجددًا. L يغيّر اللغة.']}},
  {id:'2026-12-03-access', date:'2026-12-03', notes:{
    en:['Rico’s message box glows with the same neon edge as Send today’s orders while you type, in every theme. His first screen lines up neatly.','Admin, Who can open what shows each person clearly: their initial, name and role, with room from the switch above.','The dollar rate and the countdown show the last ones this device saw when there is no connection.'],
    ku:['خانەی نامەی ریکۆ لە کاتی نووسیندا هەمان لێواری درەوشاوەی دوگمەی ناردنی داواکارییەکانی ئەمڕۆی هەیە، لە هەموو ڕووکارەکاندا. شاشەی یەکەمی ڕێکتر بووە.','لە بەڕێوەبەر، «کێ چی دەکاتەوە» هەر کەسێک بە ڕوونی پیشان دەدات: پیتی یەکەم، ناو و ڕۆڵ، بە بۆشاییەک لە سویچەکەی سەرەوە.','نرخی دۆلار و ژماردنەوە کاتێک ئینتەرنێت نییە دوایین ئەوانە پیشان دەدەن کە ئەم ئامێرە بینیونی.'],
    ar:['يتوهج مربع رسائل ريكو بنفس الحافة المضيئة لزر إرسال طلبات اليوم أثناء الكتابة، في كل السمات. وأصبحت شاشته الأولى مرتبة.','في الإدارة، «من يفتح ماذا» تعرض كل شخص بوضوح: الحرف الأول والاسم والدور، مع مسافة عن المفتاح أعلاه.','يعرض سعر الدولار والعد التنازلي آخر ما رآه هذا الجهاز عند انقطاع الاتصال.']}},
  {id:'2026-12-03-board', date:'2026-12-03', notes:{
    en:['The What’s New countdown is a departure board on Ricotta’s green, and each update has Ask Rico: he explains what it does and how to use it.','Admin, Release countdown is simpler: pick how long it runs (1 day, 3 days, 1 week, 2 weeks or an exact date), see when it ends, and start it with one button.'],
    ku:['ژماردنەوەی «چی نوێیە؟» ئێستا تابلۆیەکی گەیشتنە لەسەر سەوزی ریکۆتا، و هەر نوێکردنەوەیەک دوگمەی پرسیار لە ریکۆی هەیە: ڕوونی دەکاتەوە چی دەکات و چۆن بەکاری بهێنیت.','لە بەڕێوەبەر، ژماردنەوەی بڵاوکردنەوە ئاسانترە: هەڵبژێرە چەند بخایەنێت (ڕۆژێک، 3 ڕۆژ، هەفتەیەک، دوو هەفتە یان بەروارێکی دیاریکراو)، کاتی کۆتایی ببینە، و بە یەک دوگمە دەستی پێبکە.'],
    ar:['أصبح العد التنازلي في «ما الجديد» لوحة وصول على أخضر ريكوتا، ولكل تحديث زر اسأل ريكو: يشرح ما يفعله وكيف تستخدمه.','صار العد التنازلي للإصدار في الإدارة أبسط: اختر المدة (يوم، 3 أيام، أسبوع، أسبوعان أو تاريخ محدد)، وشاهد موعد الانتهاء، وابدأ بزر واحد.']}},
  {id:'2026-12-03-rico', date:'2026-12-03', notes:{
    en:['Rico Live can open receipts from past months or a specific date. Rico keeps the same item and dates when you narrow a question to one supplier.','Ask Rico to check kilo conversions in Stock. He checks the saved Buying and Counting formats against 1,000 g, not how much is on the shelf. You can also ask which items have no last purchase price.','Spending answers say which records they use. If Rico can’t verify a figure, he says so instead of guessing zero.','If a reply was interrupted, reopening the chat shows what happened and lets you try again when it’s safe.'],
    ku:['ریکۆ ڕاستەوخۆ دەتوانێت پسوولەکانی مانگەکانی ڕابردوو یان ڕۆژێکی دیاریکراو بکاتەوە. ئەگەر پرسیارەکە تەنها بۆ یەک دابینکەر بێت، کاڵا و بەروارەکان ناگۆڕێن.','لە ریکۆ داوا بکە گۆڕینی کیلۆ لە کۆگا بپشکنێت. یەکەکانی کڕین و ژماردن لەگەڵ 1,000 گرام بەراورد دەکات، نەک بڕی کاڵای ماوە. دەتوانیت بپرسیت کام کاڵا نرخی دوا کڕینی نییە.','وەڵامی خەرجی سەرچاوەی تۆمارەکان دەڵێت. ئەگەر ریکۆ نەیتوانی بڕەکە بسەلمێنێت، لە جیاتی سفر دەڵێت دڵنیا نییە.','ئەگەر وەڵامێک پچڕا، دووبارە چاتەکە بکەرەوە بۆ بینینی هۆکارەکە و هەوڵدانەوە ئەگەر سەلامەت بێت.'],
    ar:['يمكن لريكو مباشر فتح إيصالات من أشهر سابقة أو من يوم محدد. ويحتفظ بالصنف والتواريخ عند حصر السؤال في مورد واحد.','اطلب من ريكو فحص تحويلات الكيلو في المخزون. يقارن وحدات الشراء والجرد المحفوظة بـ 1,000 غرام، ولا يراجع الكمية الموجودة على الرف لهذا الفحص. يمكنك أيضًا السؤال عن المواد التي ليس لها سعر شراء أخير.','تذكر إجابات الإنفاق مصدر السجلات. إذا لم يتمكن ريكو من التحقق من الرقم، يقول ذلك بدلًا من تخمين الصفر.','إذا انقطع الرد، ستعرف ما حدث عند إعادة فتح المحادثة ويمكنك إعادة المحاولة عندما يكون ذلك آمنًا.']}},
  {id:'2026-12-03-news', date:'2026-12-03', notes:{
    en:['What’s New opens as a full page and shows a live countdown when one is scheduled. Rozh manages it in Admin.','Smart Transfer has a smaller typing bar and a dock for Rico Live. /yesterday keeps yesterday selected in Smart Transfer; Manual resets after each transfer.','Smart and Manual Transfer show out-of-stock items when you search, so you can find them without adding them to a transfer.','Admin shows a name for each account’s role without changing permissions.'],
    ku:['«چی نوێیە؟» وەک پەڕەیەکی تەواو دەکرێتەوە و ژماردنەوەی ڕاستەوخۆ پیشان دەدات ئەگەر دانرابێت. ڕۆژ لە بەڕێوەبەر بەڕێوەی دەبات.','لە گواستنەوەی زیرەک خانەی نووسین بچووکترە و شوێنێک بۆ ریکۆ ڕاستەوخۆ هەیە. فرمانی /yesterday بۆ دوێنێ چالاک دەکات؛ لە گواستنەوەی دەستی دوای هەر گواستنەوەیەک دەکوژێتەوە.','لە گواستنەوەی زیرەک و دەستیدا کاڵای نەماو پیشان دەدرێت کاتێک دەیگەڕێیت، بەڵام ناتوانیت زیادی بکەیت.','بەڕێوەبەر ناوی ڕۆڵی هەر هەژمارێک پیشان دەدات بێ گۆڕینی مۆڵەتەکان.'],
    ar:['تفتح صفحة «ما الجديد» بملء الشاشة وتعرض العد التنازلي المباشر عند جدولته. تديره روز من قسم الإدارة.','في النقل الذكي حقل كتابة أصغر ومكان مخصص لريكو مباشر. يبقي الأمر /yesterday خيار التسجيل للأمس مفعّلًا في النقل الذكي، ويُعاد ضبطه بعد كل نقل يدوي.','يظهر الصنف النافد عند البحث في النقل الذكي أو اليدوي، لكن لا يمكن إضافته إلى التحويل.','تعرض الإدارة اسم دور كل حساب دون تغيير الصلاحيات.']}},

  {id:'2026-12-03a', date:'2026-12-03', notes:{
    en:['Rico Live reconnects after a brief connection drop.','Order drafts keep syncing after a slow save, and a stalled update check no longer blocks later checks.'],
    ku:['ریکۆ ڕاستەوخۆ دووبارە پەیوەندی دەبەستێتەوە ئەگەر پەیوەندییەکە بۆ ماوەیەکی کورت بپچڕێت.','ڕەشنووسی داواکارییەکان دوای پاشەکەوتکردنێکی هێواش هەر هاوکات دەکرێن، و پشکنینێکی وەستاو ڕێ لە پشکنینەکانی دواتر ناگرێت.'],
    ar:['يعيد ريكو مباشر الاتصال بعد انقطاع قصير.','تستمر مزامنة مسودات الطلبات بعد الحفظ البطيء، ولن يمنع فحص تحديث متوقف عمليات الفحص اللاحقة.']}},
  {id:'2026-12-02f', date:'2026-12-02', notes:{
    en:['Rico is fast again while you watch him. In Rico Live his pointer moves like a hand, presses right on the button he clicks, and is a little smaller.'],
    ku:['ریکۆ دیسان خێرایە کاتێک سەیری دەکەیت. لە ریکۆ ڕاستەوخۆدا نیشاندەرەکەی وەک دەست دەجوڵێت، ڕێک لەسەر ئەو دوگمەیەی کلیکی لێدەکات دادەگرێت، و کەمێک بچووکترە.'],
    ar:['ريكو سريع من جديد وأنت تشاهده. في ريكو مباشر يتحرك مؤشره مثل اليد، ويضغط على الزر الذي ينقره تمامًا، وهو أصغر قليلًا.']}},
  {id:'2026-12-02e', date:'2026-12-02', notes:{
    en:['Excel files open with a dark green band at the top: a bigger white Ricotta Restaurant, the title and what the file holds.'],
    ku:['فایلەکانی Excel بە شریتێکی سەوزی تاریک لە سەرەوە دەکرێنەوە: ریکۆتا ڕێستۆرانتێکی گەورەتری سپی، ناونیشان و ئەوەی فایلەکە تێیدایە.'],
    ar:['تفتح ملفات Excel بشريط أخضر داكن في الأعلى: ريكوتا ريستورانت أكبر باللون الأبيض، والعنوان وما يحتويه الملف.']}},
  {id:'2026-12-02d', date:'2026-12-02', notes:{
    en:['Invoice research: Rico starts Rico on the Mac by himself, the live window waits for him, and the answer shows only after he has gone through every receipt.','Watch Rico from any device: on your PC or phone the live window shows Rico on the Mac too, through the server, only while you watch.'],
    ku:['گەڕان لە پسوولەکان: ریکۆ خۆی ریکۆ لەسەر ماک دەست پێدەکات، پەنجەرە ڕاستەوخۆکە چاوەڕێی دەکات، و وەڵامەکە تەنها دوای ئەوە دەردەکەوێت کە هەموو پسوولەکانی پشکنی.','سەیری ریکۆ بکە لە هەر ئامێرێکەوە: لەسەر کۆمپیوتەر یان مۆبایل پەنجەرە ڕاستەوخۆکە ریکۆ لەسەر ماک پیشان دەدات، لە ڕێگەی سێرڤەرەوە، تەنها کاتێک سەیر دەکەیت.'],
    ar:['البحث في الفواتير: يشغّل ريكو ريكو على Mac بنفسه، وتنتظره النافذة المباشرة، ولا تظهر الإجابة إلا بعد أن يفحص كل الإيصالات.']}},
  {id:'2026-12-02c', date:'2026-12-02', notes:{
    en:['Ask Rico about invoices receipt by receipt, like November\u2019s Corner Cake receipts and how many Sebastian cheesecakes were on each. He can start Rico on the Mac and go through them while you watch inside the chat, then gives every receipt with its date, number and total, with Excel and PDF.','Every Excel file has a new look: the ricotta logo, centred text, borders on every cell, and bold rows for each supplier or receipt, in your language.'],
    ku:['دەتوانیت پرسیار لە ریکۆ بکەیت دەربارەی پسوولەکان یەک بە یەک، وەک پسوولەکانی Corner Cake لە تشرینی دووەم و چەند Sebastian cheesecake لە هەر یەکێکیاندا بوو. دەتوانێت ریکۆ لەسەر ماک دەست پێبکات و لە کاتێکدا تۆ لەناو چاتەکەدا سەیر دەکەیت پێیاندا بڕوات، پاشان هەموو پسوولەیەک بە بەروار و ژمارە و کۆی گشتییەوە دەدات، لەگەڵ Excel و PDF.','هەموو فایلێکی Excel شێوەیەکی نوێی هەیە: لۆگۆی ریکۆتا، نووسینی ناوەڕاست، هێڵ بە دەوری هەموو خانەیەک، و ڕیزی تۆخ بۆ هەر دابینکەر یان پسوولەیەک، بە زمانەکەی خۆت.'],
    ar:['اسأل ريكو عن الفواتير إيصالًا إيصالًا، مثل إيصالات Corner Cake في تشرين الثاني وكم Sebastian cheesecake في كل واحد. يستطيع تشغيل ريكو على Mac والمرور عليها وأنت تشاهد داخل المحادثة، ثم يعطي كل إيصال بتاريخه ورقمه ومجموعه، مع Excel وPDF.','لكل ملفات Excel شكل جديد: شعار ريكوتا، ونص في الوسط، وحدود لكل خانة، وصفوف عريضة لكل مورد أو إيصال، بلغتك.']}},
  {id:'2026-12-02b', date:'2026-12-02', notes:{
    en:['The dollar rate compares with the rate before it: back up from 165,000 to 166,000 shows a green ▲ +1,000.','Recipe photos download once and stay on this device, so they open instantly, even offline.','The streak has a new look: the fire is inside a ring that fills toward the next goal, with a colour for every stage.','Rico Live shows Rico\u2019s pointer moving to each box as he works, on the Mac app too, with a yellow sign while he controls Ricotta Restaurant.','Order and Stock show when the stock was really last read, even when nothing changed.'],
    ku:['نرخی دۆلار لەگەڵ نرخی پێشووی بەراورد دەکرێت: گەڕانەوە لە 165,000 بۆ 166,000 ▲ +1,000ی سەوز پیشان دەدات.','وێنەی ڕێسیپییەکان یەک جار دادەبەزن و لەسەر ئەم ئامێرە دەمێننەوە، بۆیە یەکسەر دەکرێنەوە، تەنانەت بێ ئینتەرنێتیش.','زنجیرەی ڕۆژان شێوەیەکی نوێی هەیە: ئاگرەکە لەناو بازنەیەکدایە کە بەرەو ئامانجی داهاتوو پڕ دەبێتەوە، بە ڕەنگێک بۆ هەر قۆناغێک.','ریکۆ ڕاستەوخۆ نیشاندەری ماوسی ریکۆ پیشان دەدات کە بۆ هەر خانەیەک دەچێت لە کاتی کارکردندا، لە ئەپی ماکیشدا، لەگەڵ نیشانەیەکی زەرد کاتێک ریکۆتا ڕێستۆرانت کۆنترۆڵ دەکات.','داواکاری و کۆگا پیشان دەدەن کۆگا بە ڕاستی کەی دوایین جار خوێندرایەوە، تەنانەت کاتێک هیچ نەگۆڕاوە.'],
    ar:['يُقارن سعر الدولار بالسعر الذي قبله: العودة من 165,000 إلى 166,000 تظهر ▲ +1,000 باللون الأخضر.','صور الوصفات تُحمَّل مرة واحدة وتبقى على هذا الجهاز، فتفتح فورًا حتى بدون إنترنت.','للسلسلة شكل جديد: النار داخل حلقة تمتلئ نحو الهدف التالي، بلون لكل مرحلة.','ريكو مباشر يعرض مؤشر ريكو وهو يتحرك إلى كل خانة أثناء عمله، في تطبيق Mac أيضًا، مع علامة صفراء أثناء تحكمه بريكوتا ريستورانت.','الطلب والمخزون يعرضان متى قُرئ المخزون فعلًا آخر مرة، حتى عندما لا يتغير شيء.']}},
  {id:'2026-12-02a', date:'2026-12-02', notes:{
    en:['Same as last time is removed from Order.','Mac app: the send button\u2019s arrow is gold in Shayda Beauty and black on white in Shayda Cosmetic, in light and dark.'],
    ku:['وەک جاری پێشوو لە داواکاری لابرا.','ئەپی ماک: تیری دوگمەی ناردن لە شەیدا بیوتی زێڕینە و لە شەیدا کۆسمەتیک ڕەش لەسەر سپییە، لە دۆخی ڕووناک و تاریکدا.'],
    ar:['أُزيل خيار مثل المرة السابقة من الطلب.','تطبيق Mac: سهم زر الإرسال ذهبي في شيدا بيوتي وأسود على أبيض في شيدا كوزمتك، في الوضع الفاتح والداكن.']}},
  {id:'2026-11-30e', date:'2026-11-30', notes:{
    en:['Rico can look things up on the web and shows his sources as links you can open, with photos when they help. He also converts dollars at today\u2019s rate, works out what a recipe would cost with other prices, sums up your day, and checks stock before an order.','Numbers get commas as you type in every money and amount box, like 10,000 IQD, and Arabic and Kurdish digits are read too.','Switching tabs is lighter and smoother.','Search finds every screen your account can open, and its Dark mode action works again.','Many small fixes: Order counts leave out items turned off, Telegram is fully in Kurdish and Arabic, readable fields in the Cosmetic and Beauty themes, and right-to-left arrows that read the right way.'],
    ku:['ریکۆ دەتوانێت لە ئینتەرنێت بگەڕێت و سەرچاوەکانی وەک بەستەر پیشان دەدات کە دەتوانیت بیانکەیتەوە، لەگەڵ وێنە کاتێک یارمەتی دەدات. هەروەها دۆلار بە نرخی ئەمڕۆ دەگۆڕێت، تێچووی ڕێسیپی بە نرخی تر دەژمێرێت، پوختەی ڕۆژەکەت دەدات، و پێش داواکاری کۆگا دەپشکنێت.','ژمارەکان لە کاتی نووسیندا فاریزەیان بۆ زیاد دەبێت لە هەموو خانەکانی پارە و بڕ، وەک 10,000 دینار، و ژمارەی عەرەبی و کوردیش دەخوێنرێنەوە.','گۆڕینی تابەکان سووکتر و نەرمترە.','گەڕان هەموو ئەو شاشانە دەدۆزێتەوە کە هەژمارەکەت دەتوانێت بیکاتەوە، و کرداری دۆخی تاریکی دیسان کار دەکات.','زۆر چاککردنی بچووک: ژمارەکانی داواکاری ئەو کاڵایانەی کوژاونەتەوە ناژمێرن، تێلێگرام بە تەواوی بە کوردی و عەرەبییە، خانەی ڕوون لە ڕووکاری کۆسمەتیک و بیوتی، و تیرەکان لە ڕاستەوە بۆ چەپ بە دروستی دەخوێنرێنەوە.'],
    ar:['يستطيع ريكو البحث في الإنترنت ويعرض مصادره كروابط يمكنك فتحها، مع صور عندما تفيد. ويحوّل الدولار بسعر اليوم، ويحسب تكلفة وصفة بأسعار أخرى، ويلخّص يومك، ويتحقق من المخزون قبل الطلب.','تظهر الفواصل في الأرقام أثناء الكتابة في كل خانات المال والكمية، مثل 10,000 دينار، وتُقرأ الأرقام العربية والكردية أيضًا.','التنقل بين التبويبات أخف وأنعم.','البحث يجد كل شاشة يفتحها حسابك، وإجراء الوضع الداكن يعمل من جديد.','إصلاحات صغيرة كثيرة: أعداد الطلب لا تشمل المواد المتوقفة، وتيليغرام بالكامل بالكردية والعربية، وخانات واضحة في سمتي كوزمتك وبيوتي، وأسهم من اليمين لليسار بالاتجاه الصحيح.']}},
  {id:'2026-11-30d', date:'2026-11-30', notes:{
    en:['The dollar rate is in the top bar on every screen: $100 in IQD, the same rate Ricotta Restaurant uses, checked every 5 minutes. Green with ▲ when it went up since yesterday, red with ▼ when it went down, and by how much. Tap it for $1, the last 7 days and when it was read.','A dollar receipt suggests today’s rate.'],
    ku:['نرخی دۆلار لە شریتی سەرەوەیە لە هەموو شاشەکان: $100 بە دینار، هەمان نرخی ریکۆتا ڕێستۆرانت، هەر 5 خولەک دەپشکنرێت. سەوز لەگەڵ ▲ کاتێک لە دوێنێوە بەرزبووەتەوە، سوور لەگەڵ ▼ کاتێک دابەزیوە، و بە چەند. دەستی لێبدە بۆ $1، 7 ڕۆژی ڕابردوو و کاتی خوێندنەوە.','وەسڵی دۆلار نرخی ئەمڕۆ پێشنیار دەکات.'],
    ar:['سعر الدولار في الشريط العلوي في كل الشاشات: $100 بالدينار، نفس سعر ريكوتا ريستورانت، ويُفحص كل 5 دقائق. أخضر مع ▲ عند الارتفاع منذ أمس، وأحمر مع ▼ عند الانخفاض، وبكم. اضغط عليه لترى $1 وآخر 7 أيام ووقت القراءة.','إيصال الدولار يقترح سعر اليوم.']}},
  {id:'2026-11-30c', date:'2026-11-30', notes:{
    en:['Recipes: an item can be Free, like water. It has no cost and needs no stock item, and still goes in any recipe.','Rico writes your reminders as a proper message in your language, and Scheduled shows when each task runs next.','Telegram: /language switches Ricotta Helper to English, Kurdish or Arabic, with its command list.','Rico suggests the right name for a Ricotta Restaurant item with a mistake, written English - Kurdish.','Keyboard shortcuts work again, with Mac and Windows key names and new keys. The language menu switches with one tap.','Mac app: new Shayda Cosmetic (black and white, a yin and yang Rico) and Shayda Beauty (true gold, a golden Rico) themes, a cleaner theme page, and Notifications shows if Mac alerts are on.','Kitchen milestones are removed.'],
    ku:['ڕێسیپییەکان: کاڵایەک دەتوانێت بەخۆڕایی بێت، وەک ئاو. تێچووی نییە و کاڵای کۆگای ناوێت، و هێشتا لە هەر ڕێسیپییەکدا بەکاردێت.','ریکۆ بیرخەرەوەکانت وەک نامەیەکی جوان بە زمانەکەت دەنووسێت، و خشتەکراوەکان دەڵێن هەر کارێک کەی دووبارە دەبێتەوە.','تێلێگرام: /language یارمەتیدەری ریکۆتا دەگۆڕێت بۆ ئینگلیزی، کوردی یان عەرەبی، لەگەڵ لیستی فەرمانەکانی.','ریکۆ ناوی دروست بۆ کاڵایەکی ریکۆتا ڕێستۆرانت کە هەڵەی تێدایە پێشنیار دەکات، بە شێوەی ئینگلیزی - کوردی.','کورتبڕەکانی کیبۆرد دیسان کار دەکەن، بە ناوی دوگمەکانی ماک و ویندۆز و کورتبڕی نوێ. لیستی زمان بە یەک دەستلێدان دەگۆڕێت.','ئەپی ماک: ڕووکاری نوێی شەیدا کۆسمەتیک (ڕەش و سپی، ریکۆی یین و یانگ) و شەیدا بیوتی (زێڕی ڕاستەقینە، ریکۆی زێڕین)، پەڕەی ڕووکاری ڕێکتر، و ئاگادارکردنەوەکان دەڵێن ئاگاداری ماک هەڵکراوە یان نا.','دەستکەوتەکانی چێشتخانە لابران.'],
    ar:['الوصفات: يمكن أن تكون المادة مجانية، مثل الماء. بلا تكلفة ولا تحتاج مادة مخزون، ويمكن إضافتها إلى أي وصفة.','يكتب ريكو تذكيراتك كرسالة لائقة بلغتك، ويعرض المجدول موعد تشغيل كل مهمة التالي.','تيليغرام: ‎/language يغيّر لغة ريكو إلى الإنجليزية أو الكردية أو العربية، مع قائمة أوامره.','يقترح ريكو الاسم الصحيح لمادة في ريكوتا ريستورانت فيها خطأ، بصيغة إنجليزي - كردي.','اختصارات لوحة المفاتيح تعمل من جديد، بأسماء مفاتيح الماك وويندوز واختصارات جديدة. قائمة اللغة تتغير بنقرة واحدة.','تطبيق Mac: سمات جديدة لشيدا كوزمتك (أبيض وأسود، ريكو بالين واليانغ) وشيدا بيوتي (ذهب حقيقي، ريكو ذهبي)، وصفحة سمات أنظف، والإشعارات تبيّن إن كانت تنبيهات الماك مفعّلة.','أُزيلت إنجازات المطبخ.']}},
  {id:'2026-11-30b', date:'2026-11-30', notes:{
    en:['Watch Rico is now called Rico Live.','Smart Transfer: /supplier, /related and /find open a small list right at the box, with a quick search that forgives typos.','Stock: the top card looks like the Order card, and the search box has one clear button and lines up with the buttons next to it.'],
    ku:['سەیرکردنی ریکۆ ئێستا ناوی ریکۆ ڕاستەوخۆیە.','گواستنەوەی زیرەک: /supplier و /related و /find لیستێکی بچووک لە تەنیشت خانەکە دەکەنەوە، لەگەڵ گەڕانێکی خێرا کە هەڵەی نووسین دەبەخشێت.','کۆگا: کارتی سەرەوە وەک کارتی داواکاری دەردەکەوێت، و خانەی گەڕان یەک دوگمەی سڕینەوەی هەیە و لەگەڵ دوگمەکانی تەنیشتی ڕێکە.'],
    ar:['مشاهدة ريكو اسمها الآن ريكو مباشر.','التحويل الذكي: ‎/supplier و‎/related و‎/find تفتح قائمة صغيرة عند الخانة، مع بحث سريع يتسامح مع الأخطاء الإملائية.','المخزون: البطاقة العلوية تشبه بطاقة الطلب، وخانة البحث فيها زر مسح واحد ومحاذاة مع الأزرار بجانبها.']}},
  {id:'2026-11-30a', date:'2026-11-30', notes:{
    en:['Watch Rico: one click always makes the window bigger or smaller, the pointer stays a normal arrow over it, and it closes by itself when Rico stops.','Watch Rico shows a Mac-style pointer that glides to where Rico is working, and turns into a text cursor while he types.','Receipts: Delivery fee and Calculate unit cost are back to Off and On buttons, and From a photo is removed.'],
    ku:['سەیرکردنی ریکۆ: یەک کلیک هەمیشە پەنجەرەکە گەورە یان بچووک دەکات، نیشاندەری ماوس لەسەری وەک تیرێکی ئاسایی دەمێنێتەوە، و کاتێک ریکۆ دەوەستێت خۆی دادەخرێت.','سەیرکردنی ریکۆ نیشاندەرێکی وەک ماک پیشان دەدات کە بە نەرمی دەچێت بۆ ئەو شوێنەی ریکۆ کاری تێدا دەکات، و کاتێک دەنووسێت دەبێتە نیشاندەری نووسین.','وەسڵەکان: کرێی گەیاندن و ژماردنی نرخی یەکە دیسان دوگمەی ناچالاک و چالاکن، و لە وێنەوە لابرا.'],
    ar:['مشاهدة ريكو: نقرة واحدة تكبّر النافذة أو تصغّرها دائمًا، ويبقى المؤشر سهمًا عاديًا فوقها، وتُغلق وحدها عندما يتوقف ريكو.','تعرض مشاهدة ريكو مؤشرًا مثل Mac ينتقل بسلاسة إلى حيث يعمل ريكو، ويصبح مؤشر كتابة أثناء الكتابة.','الإيصالات: أجرة التوصيل وحساب سعر الوحدة عادت أزرار إيقاف وتشغيل، وأُزيل خيار من صورة.']}},
  {id:'2026-11-29a', date:'2026-11-29', notes:{
    en:['Receipts and transfers are safer. Rico saves a receipt only after a person approves it with the latest photo, checks Ricotta Restaurant first so nothing is saved twice, and stops and tells you if anything looks wrong.','Calmer screens: plain switches on the receipt form, one Export button and a simple summary in Stock, a small Watch Rico player you can move, and no empty grey block on recipes without a photo.','Rico asks before he saves or changes a scheduled task.','Mac app: a new theme and icon picker, new widgets, and Rico reminders show again.'],
    ku:['وەسڵ و گواستنەوەکان سەلامەتترن. ریکۆ وەسڵێک تەنها دوای ئەوە پاشەکەوت دەکات کە کەسێک بە دوایین وێنەوە پەسەندی کرد، سەرەتا ریکۆتا ڕێستۆرانت دەپشکنێت بۆ ئەوەی هیچ شتێک دوو جار پاشەکەوت نەکرێت، و ئەگەر شتێک هەڵە دەرکەوت دەوەستێت و پێت دەڵێت.','شاشەی هێمنتر: سویچی سادە لە فۆرمی وەسڵدا، یەک دوگمەی هەناردە و پوختەیەکی سادە لە کۆگادا، لێدەرێکی بچووکی سەیرکردنی ریکۆ کە دەتوانیت بیجوڵێنیت، و ڕێسیپی بێ وێنە ئیتر بۆشاییەکی خۆڵەمێشی نییە.','ریکۆ پێش پاشەکەوتکردن یان گۆڕینی کارێکی کاتدیاریکراو لێت دەپرسێت.','ئەپی ماک: هەڵبژێرێکی نوێی ڕووکار و ئایکۆن، ویجێتی نوێ، و بیرخەرەوەکانی ریکۆ دیسان دەردەکەون.'],
    ar:['الإيصالات والتحويلات أكثر أمانًا. يحفظ ريكو الإيصال فقط بعد أن يوافق عليه شخص مع أحدث صورة، ويتحقق من ريكوتا ريستورانت أولًا حتى لا يُحفظ شيء مرتين، ويتوقف ويخبرك إذا بدا شيء خاطئًا.','شاشات أهدأ: مفاتيح بسيطة في نموذج الإيصال، وزر تصدير واحد وملخص بسيط في المخزون، ومشغل صغير لمشاهدة ريكو يمكنك تحريكه، ولا مساحة رمادية فارغة في الوصفات بلا صورة.','يسألك ريكو قبل أن يحفظ أو يغيّر مهمة مجدولة.','تطبيق Mac: منتقٍ جديد للسمة والأيقونة، وأدوات جديدة، وتذكيرات ريكو تظهر من جديد.']}},
  {id:'2026-11-22c', date:'2026-11-22', notes:{
    en:['Supplier reminders and Rico\u2019s Scheduled tasks ask for the time as hour, minutes and AM or PM, on any phone or computer.','Times in notifications and in Rico\u2019s messages use AM and PM, Erbil time.'],
    ku:['بیرخەرەوەی دابینکەران و کارە کاتدیاریکراوەکانی ریکۆ کات بە کاتژمێر و خولەک و پ.ن یان د.ن دەپرسن، لەسەر هەر مۆبایل و کۆمپیوتەرێک.','کاتەکان لە ئاگادارکردنەوەکان و نامەکانی ریکۆدا پ.ن و د.ن بەکاردێنن، بە کاتی هەولێر.'],
    ar:['تذكيرات الموردين ومهام ريكو المجدولة تطلب الوقت بالساعة والدقائق وص أو م، على أي هاتف أو كمبيوتر.','الأوقات في الإشعارات ورسائل ريكو بنظام ص وم، بتوقيت أربيل.']}},
  {id:'2026-11-22a', date:'2026-11-22', notes:{
    en:['Mac app: Always see-through now looks like frosted glass. The window is smoky glass over your desktop, groups are soft glass panels with darker tiles inside, the main buttons are solid, and the send button glows.'],
    ku:['ئەپی ماک: هەمیشە شەفاف ئێستا وەک شووشەی تەماوی دەردەکەوێت. پەنجەرەکە شووشەیەکی دووکەڵاوییە لەسەر باکگراوندی ماکەکەت، گرووپەکان پانێڵی شووشەی نەرمن و خانەی تاریکتریان تێدایە، دوگمە سەرەکییەکان پڕن، و دوگمەی ناردن دەدرەوشێتەوە.'],
    ar:['تطبيق Mac: الشفافية الدائمة تبدو الآن مثل الزجاج المصنفر. النافذة زجاج دخاني فوق سطح المكتب، والمجموعات ألواح زجاجية ناعمة بداخلها خانات أغمق، والأزرار الرئيسية صلبة، وزر الإرسال يتوهج.']}},
  {id:'2026-11-21a', date:'2026-11-21', notes:{
    en:['Mac app: the Ricotta theme looks like the app again, green and plain, with no extra artwork.','Mac app: new themes with gentle moving artwork: Pumpkin Moon (Halloween), Winter Lights (Christmas), Silver Moon, Google and Cupid’s Blush. They move only now and then, stop while the window is hidden, and stay still when Reduce Motion is on.','Mac app: twelve new app icons, with each theme’s own icon first.'],
    ku:['ئەپی ماک: ڕووکاری ریکۆتا دیسان وەک ئەپەکە دەردەکەوێت، سەوز و سادە، بێ وێنەی زیادە.','ئەپی ماک: ڕووکاری نوێ لەگەڵ وێنەی جوڵاوی نەرم: مانگی کەدوو (هالۆوین)، چراکانی زستان (کریسمس)، مانگی زیوین، گووگڵ و پەمەیی کیوپید. تەنها جار جار دەجوڵێن، کاتێک پەنجەرەکە شاراوەیە دەوەستن، و کاتێک کەمکردنەوەی جوڵە هەڵکراوە ناجوڵێن.','ئەپی ماک: دوازدە ئایکۆنی نوێی ئەپ، ئایکۆنی هەر ڕووکارێک لە سەرەتادا.'],
    ar:['تطبيق Mac: سمة ريكوتا تبدو مثل التطبيق مجددًا، خضراء وبسيطة، بلا رسومات إضافية.','تطبيق Mac: سمات جديدة برسومات تتحرك بهدوء: قمر اليقطين (الهالوين)، أضواء الشتاء (عيد الميلاد)، القمر الفضي، جوجل ووردي كيوبيد. تتحرك بين حين وآخر فقط، وتتوقف عندما تكون النافذة مخفية، وتبقى ساكنة عند تشغيل تقليل الحركة.','تطبيق Mac: اثنتا عشرة أيقونة جديدة للتطبيق، وأيقونة كل سمة أولًا.']}},
  {id:'2026-11-20b', date:'2026-11-20', notes:{
    en:['On a computer, the row under the mouse in lists and dropdowns turns grey, and the arrow keys move the same highlight.','Menus and dropdowns open from where you clicked, and the app feels smoother.','Mac app: new themes (Halloween, Christmas, Discord, Google and Pink), new app icons, and see-through is off unless you turn it on.'],
    ku:['لە کۆمپیوتەر، ئەو ڕیزەی ماوسەکەی لەسەرە لە لیست و لیستە کراوەکاندا خۆڵەمێشی دەبێت، و دوگمەکانی تیر هەمان دیاریکردن دەجوڵێنن.','مێنیو و لیستە کراوەکان لەو شوێنەوە دەکرێنەوە کە کلیکت کرد، و ئەپەکە نەرمتر هەست دەکرێت.','ئەپی ماک: ڕەنگی نوێ (هالۆوین، کریسمس، Discord، Google و پەمەیی)، ئایکۆنی نوێی ئەپ، و ڕوونی کوژاوەیە تا خۆت هەڵیبکەیت.'],
    ar:['على الكمبيوتر، يصبح الصف تحت الماوس في القوائم والقوائم المنسدلة رماديًا، وتحرّك مفاتيح الأسهم التحديد نفسه.','تُفتح القوائم والقوائم المنسدلة من مكان النقر، والتطبيق أكثر سلاسة.','تطبيق الماك: سمات جديدة (هالوين، عيد الميلاد، Discord، Google ووردي)، وأيقونات جديدة للتطبيق، والشفافية متوقفة ما لم تشغّلها.']}},
  {id:'2026-11-20a', date:'2026-11-20', notes:{
    en:['Ricotta has its own Mac app: a see-through window, a choice of themes and app icons, and the usual Mac shortcuts. On phones and in browsers nothing changes.'],
    ku:['ریکۆتا ئەپی تایبەتی خۆی بۆ ماک هەیە: پەنجەرەیەکی ڕوون، هەڵبژاردنی ڕووکار و ئایکۆنی ئەپ، و کورتبڕە ئاساییەکانی ماک. لە مۆبایل و وێبگەڕ هیچ ناگۆڕێت.'],
    ar:['لريكوتا تطبيق خاص على الماك: نافذة شفافة، واختيار السمات وأيقونات التطبيق، واختصارات الماك المعتادة. لا شيء يتغير على الهواتف والمتصفحات.']}},
  {id:'2026-11-19b', date:'2026-11-19', notes:{
    en:['Every tab opens without internet, with what this phone saved last time. A line at the top says from when.','Settings, an item\u2019s low stock level, recipes and recipe items you change offline are kept on this phone and sent by themselves when you are back online. If someone changed the same recipe meanwhile, yours is kept and you choose.','What needs the internet right away, like Rico, approving, deleting, Admin and Check now, is grayed out while offline.'],
    ku:['هەموو تابەکان بێ ئینتەرنێت دەکرێنەوە، بەوەی ئەم مۆبایلە دوایین جار پاشەکەوتی کرد. هێڵێک لە سەرەوە دەڵێت لە کەیەوە.','ڕێکخستنەکان، ئاستی کەمبوونی کاڵایەک، ڕێسیپی و کاڵاکانی ڕێسیپی کە بە ئۆفلاین دەیانگۆڕیت لەسەر ئەم مۆبایلە دەمێننەوە و کە هێڵ هاتەوە خۆیان دەنێردرێن. ئەگەر کەسێک لەو کاتەدا هەمان ڕێسیپی گۆڕیبێت، هی تۆ دەمێنێتەوە و تۆ هەڵدەبژێریت.','ئەوەی یەکسەر ئینتەرنێتی پێویستە، وەک ریکۆ، پەسەندکردن، سڕینەوە، ئەدمین و ئێستا بپشکنە، لە کاتی ئۆفلایندا کاڵ دەبێتەوە.'],
    ar:['كل التبويبات تفتح دون إنترنت، بما حفظه هذا الهاتف آخر مرة. سطر في الأعلى يقول منذ متى.','الإعدادات، وحد النقص لمادة، والوصفات ومواد الوصفات التي تغيّرها دون اتصال تُحفظ على هذا الهاتف وتُرسل وحدها عند عودة الاتصال. وإن غيّر أحد الوصفة نفسها في الأثناء، تبقى نسختك وتختار أنت.','ما يحتاج الإنترنت فورًا، مثل ريكو والموافقة والحذف والإدارة والفحص الآن، يظهر باهتًا أثناء انقطاع الاتصال.']}},
  {id:'2026-11-19a', date:'2026-11-19', notes:{
    en:['Changing tabs is much faster.','Linking several stock items to one item works with quick taps, and every link is saved.','Recipes: Save waits for your last change, Remove takes out only that ingredient, and amounts like 0,125 stay as they are.','Rico: Undo after deleting a chat still works if you switch apps for a moment.'],
    ku:['گۆڕینی تابەکان زۆر خێراترە.','بەستنەوەی چەند کاڵایەکی کۆگا بە یەک کاڵاوە بە دەستلێدانی خێرا کار دەکات، و هەموو بەستنەوەیەک پاشەکەوت دەکرێت.','ڕێسیپییەکان: پاشەکەوتکردن چاوەڕێی دوایین گۆڕانکاریت دەکات، لابردن تەنها ئەو پێکهاتەیە لادەبات، و بڕی وەک 0,125 وەک خۆی دەمێنێتەوە.','ریکۆ: گەڕاندنەوەی گفتوگۆی سڕاوە هێشتا کار دەکات ئەگەر بۆ ساتێک بچیتە ئەپێکی تر.'],
    ar:['تبديل التبويبات أسرع بكثير.','ربط عدة مواد مخزون بمادة واحدة يعمل مع النقر السريع، وكل ربط يُحفظ.','الوصفات: الحفظ ينتظر آخر تعديل، والإزالة تحذف هذا المكوّن فقط، والكميات مثل 0,125 تبقى كما هي.','ريكو: التراجع بعد حذف محادثة يعمل حتى لو انتقلت إلى تطبيق آخر للحظة.']}},
  {id:'2026-11-18a', date:'2026-11-18', notes:{
    en:['A recipe\u2019s page has a soft coloured banner at the top, in the colours of its photo or its category, with the photo or letter on it.',
      'Writing a recipe: Save and Delete recipe sit side by side at the end. Steps and notes grow as you write, so the whole text always shows.',
      'Items: prices are in plain gray, with small Out, Low and No price yet labels. A price paid in USD now shows in IQD, at the rate on its receipt.',
      'Adding an item: choose its unit any time, and the stock item list opens as soon as you tap its search box.',
      'On the Order screen, Food and Expenses have the same green card, and it turns over like a card when you switch.',
      'Text is no longer selected by mistake when you hold something. Rico\u2019s answers can still be copied.',
      'Rico can now compare this month with last month (orders and spending), work out exact sums, tell you how often you order something and how much will last a few days, and show a supplier\u2019s Call and WhatsApp buttons. You can also send him a photo, like a price list, to read. Deleting a chat is now instant, with Undo.'],
    ku:['پەڕەی هەر ڕێسیپییەک لە سەرەوە بەنەرێکی ڕەنگی نەرمی هەیە، بە ڕەنگی وێنەکەی یان جۆرەکەی، و وێنەکە یان پیتەکەی لەسەرە.',
      'نووسینی ڕێسیپی: پاشەکەوتکردن و سڕینەوەی ڕێسیپی لە کۆتاییدا لە تەنیشت یەکترن. هەنگاوەکان و تێبینییەکان لەگەڵ نووسیندا گەورە دەبن، بۆیە هەموو دەقەکە هەمیشە دیارە.',
      'کاڵاکان: نرخەکان بە خۆڵەمێشی سادەن، لەگەڵ نیشانەی بچووکی نەماوە، کەمە و هێشتا نرخی نییە. نرخێک کە بە دۆلار دراوە ئێستا بە دینار پیشان دەدرێت، بە نرخی دۆلاری سەر پسوولەکەی.',
      'زیادکردنی کاڵا: هەر کاتێک یەکەکەی هەڵبژێرە، و لیستی کاڵاکانی کۆگا هەر کە دەست لە خانەی گەڕانەکەی دەدەیت دەکرێتەوە.',
      'لە شاشەی داواکردن، خواردن و خەرجییەکان هەمان کارتی سەوزیان هەیە، و کاتێک دەیگۆڕیت وەک کارتێک وەردەگەڕێت.',
      'ئیتر کاتێک شتێک ڕادەگریت دەق بە هەڵە هەڵنابژێردرێت. وەڵامەکانی ریکۆ هێشتا کۆپی دەکرێن.',
      'ریکۆ ئێستا دەتوانێت ئەم مانگە بەراورد بکات بە مانگی ڕابردوو (داواکاری و خەرجی)، حیسابی ورد بکات، پێت بڵێت چەند جار کاڵایەک داوا دەکەیت و چەندێک بەشی چەند ڕۆژێک دەکات، و دوگمەی پەیوەندی و واتسئاپی دابینکەر نیشان بدات. دەتوانیت وێنەیەکیشی بۆ بنێریت، وەک لیستی نرخ، بۆ ئەوەی بیخوێنێتەوە. سڕینەوەی گفتوگۆ ئێستا یەکسەرە، لەگەڵ گەڕاندنەوە.'],
    ar:['لصفحة كل وصفة شريط ملوّن هادئ في أعلاها، بألوان صورتها أو فئتها، وعليه الصورة أو الحرف.',
      'كتابة وصفة: زرّا حفظ وحذف الوصفة متجاوران في النهاية. الخطوات والملاحظات تكبر مع الكتابة، فيظهر النص كله دائمًا.',
      'المواد: الأسعار بالرمادي العادي، مع علامات صغيرة: نفد، قليل، لا سعر بعد. السعر المدفوع بالدولار يظهر الآن بالدينار، بسعر الصرف المكتوب على فاتورته.',
      'إضافة مادة: اختر وحدتها في أي وقت، وتفتح قائمة مواد المخزن بمجرد الضغط على خانة البحث.',
      'في شاشة الطلب، للطعام والمصاريف البطاقة الخضراء نفسها، وتنقلب مثل بطاقة عند التبديل.',
      'لم يعد النص يُحدَّد بالخطأ عند الضغط المطوّل. ويمكن نسخ إجابات ريكو كما كان.',
      'يستطيع ريكو الآن مقارنة هذا الشهر بالشهر الماضي (الطلبات والمصروف)، وإجراء حسابات دقيقة، وإخبارك كم مرة تطلب مادة وكم يكفي لعدة أيام، وعرض زرَّي الاتصال وواتساب للمورّد. ويمكنك أيضًا إرسال صورة له، مثل قائمة أسعار، ليقرأها. حذف المحادثة الآن فوري، مع إمكانية التراجع.']}},
  {id:'2026-11-17a', date:'2026-11-17', notes:{
    en:['Recipes, Items and Ahmad\u2019s Stock now look like the rest of the app: plain lists, normal buttons, no bright tiles. The amount box is easy to read and has no arrows.',
      'Recipe categories come from a list. Ask Rico to add, rename or delete one, or to change its soft colour; he can show you the colours to pick from.',
      'Adding an item: search the Ricotta Restaurant stock by name or other names. An item can\u2019t be deleted while a recipe uses it.',
      'Admin is simpler: one line says if everything is working, then what needs you, then the pages in plain words.',
      'Rico asks each person their own kind of questions, can find any screen or setting and take you there, and asks before deleting a chat.',
      'Many small fixes on every screen, in all three languages.'],
    ku:['ڕێسیپییەکان، کاڵاکان و کۆگای ئەحمەد ئێستا وەک باقی ئەپەکە دەردەکەون: لیستی سادە، دوگمەی ئاسایی، بێ چوارگۆشەی ڕەنگاوڕەنگ. خانەی بڕ ئاسان دەخوێندرێتەوە و تیری تێدا نییە.',
      'جۆرەکانی ڕێسیپی لە لیستێکەوە دێن. بە ریکۆ بڵێ یەکێک زیاد بکات، ناوی بگۆڕێت، بیسڕێتەوە یان ڕەنگە نەرمەکەی بگۆڕێت؛ دەتوانێت ڕەنگەکانت نیشان بدات بۆ هەڵبژاردن.',
      'زیادکردنی کاڵا: لە کۆگای ریکۆتا ڕێستۆرانت بە ناو یان ناوەکانی تر بگەڕێ. کاڵایەک ناسڕدرێتەوە کاتێک ڕێسیپییەک بەکاری دەهێنێت.',
      'ئەدمین سادەترە: دێڕێک دەڵێت هەموو شت کار دەکات یان نا، پاشان ئەوەی چاوەڕێی تۆیە، پاشان پەڕەکان بە وشەی سادە.',
      'ریکۆ پرسیاری تایبەت بە هەر کەسێک دەکات، دەتوانێت هەر شاشە یان ڕێکخستنێک بدۆزێتەوە و بتباتە ئەوێ، و پێش سڕینەوەی گفتوگۆیەک دەپرسێت.',
      'چەندین چاککردنی بچووک لە هەموو شاشەکان، بە هەر سێ زمانەکە.'],
    ar:['تبدو الوصفات والمواد ومخزون أحمد الآن مثل بقية التطبيق: قوائم بسيطة وأزرار عادية بلا مربعات ملونة. خانة الكمية سهلة القراءة وبلا أسهم.',
      'فئات الوصفات تأتي من قائمة. اطلب من ريكو إضافة فئة أو إعادة تسميتها أو حذفها أو تغيير لونها الهادئ؛ ويمكنه أن يريك الألوان لتختار.',
      'إضافة مادة: ابحث في مخزون ريكوتا ريستورانت بالاسم أو بالأسماء الأخرى. لا تُحذف مادة ما دامت وصفة تستخدمها.',
      'الإدارة أبسط: سطر يقول إن كان كل شيء يعمل، ثم ما ينتظرك، ثم الصفحات بكلمات بسيطة.',
      'يسأل ريكو كل شخص أسئلته الخاصة، ويجد أي شاشة أو إعداد ويأخذك إليه، ويسأل قبل حذف محادثة.',
      'إصلاحات صغيرة كثيرة في كل الشاشات وباللغات الثلاث.']}},
  {id:'2026-11-16f', date:'2026-11-16', notes:{
    en:['Ahmad\u2019s screens are new and brighter: Recipes and Items are two tabs, like Order and History. Recipes sit in groups Ahmad makes himself, A to Z inside each group; Items are one A to Z list.',
      'A recipe shows its cost, menu price and what we keep at the top, with a clear sheet for where the numbers come from. Done saves it at the end. Tap a photo to view or delete it, and hold and drag to change the order.',
      'Ahmad has a Stock tab: the minibar items Rozh picks, with how much is in Main Storage. Rozh picks them by holding an item on the Order screen. At 3:30 PM Rico reminds Ahmad to get his minibar supplies.',
      'Every time in the app is on the 12-hour clock.'],
    ku:['شاشەکانی ئەحمەد نوێ و گەشترن: ڕێسیپییەکان و کاڵاکان دوو تابی جیان، وەک داواکردن و مێژوو. ڕێسیپییەکان لە ناو ئەو گروپانەدان کە ئەحمەد خۆی دروستیان دەکات، لە ناو هەر گروپێک بە ڕیزی ئەلفوبێ؛ کاڵاکان یەک لیستی ئەلفوبێن.',
      'هەر ڕێسیپییەک لە سەرەوە تێچوو، نرخی مینیو و ئەوەی بۆمان دەمێنێتەوە پیشان دەدات، لەگەڵ پەڕەیەکی ڕوون بۆ ئەوەی ژمارەکان لە کوێوە دێن. تەواو لە کۆتاییدا هەڵیدەگرێت. دەست لە وێنەیەک بدە بۆ بینین یان سڕینەوە، و ڕایبگرە و ڕایبکێشە بۆ گۆڕینی ڕیزبەندی.',
      'ئەحمەد تابی کۆگای هەیە: ئەو کاڵایانەی مینیبار کە ڕۆژ هەڵیاندەبژێرێت، لەگەڵ ئەوەی چەندیان لە کۆگای سەرەکی ماوە. ڕۆژ بە ڕاگرتنی کاڵایەک لە شاشەی داواکردن هەڵیاندەبژێرێت. کاتژمێر 3:30ی دوای نیوەڕۆ ریکۆ بیری ئەحمەد دەخاتەوە کە کەلوپەلی مینیبار بهێنێت.',
      'هەموو کاتەکانی ناو ئەپەکە بە کاتژمێری 12 کاتژمێرین.'],
    ar:['شاشات أحمد جديدة وأكثر إشراقًا: الوصفات والمواد تبويبان منفصلان، مثل الطلب والسجل. الوصفات في مجموعات يصنعها أحمد بنفسه، أبجديًا داخل كل مجموعة؛ والمواد قائمة أبجدية واحدة.',
      'تعرض كل وصفة في أعلاها التكلفة وسعر القائمة وما يبقى لنا، مع صفحة واضحة لمصدر الأرقام. زر تم في النهاية يحفظها. اضغط على صورة لعرضها أو حذفها، واضغط مطولًا واسحب لتغيير الترتيب.',
      'لأحمد تبويب المخزون: مواد الميني بار التي يختارها روژ، مع الكمية الموجودة في المخزن الرئيسي. يختارها روژ بالضغط المطوّل على مادة في شاشة الطلب. وفي الساعة 3:30 مساءً يذكّر ریکۆ أحمد بجلب مستلزمات الميني بار.',
      'كل الأوقات في التطبيق بنظام 12 ساعة.']}},
  {id:'2026-11-16e', date:'2026-11-16', notes:{
    en:['Recipes is simpler: one switch for Recipes and Items and ingredients. Each ingredient shows its last price, like 1 kg = 4,000 IQD, with the day and the supplier.',
      'Costs, profit and suggested prices are rounded to the nearest 250 IQD. A recipe with an ingredient that has no price yet says which one instead of showing a cost. Where do these numbers come from? shows the working.',
      'Hold a recipe or an ingredient (right-click on a computer) to edit or delete it. Rico can read the recipes too.'],
    ku:['ڕێسیپییەکان سادەترن: یەک سویچ بۆ ڕێسیپییەکان و کاڵا و پێکهاتەکان. هەر پێکهاتەیەک دوایین نرخەکەی پیشان دەدات، وەک 1 کیلۆ = 4,000 IQD، لەگەڵ ڕۆژ و دابینکەر.',
      'تێچوو، قازانج و نرخی پێشنیارکراو بۆ نزیکترین 250 دینار خڕ دەکرێنەوە. ڕێسیپییەک کە پێکهاتەیەکی بێ نرخی هەبێت دەڵێت کامەیە لە جیاتی پیشاندانی تێچوو. ئەم ژمارانە لە کوێوە دێن؟ حسابەکە پیشان دەدات.',
      'پەنجە لەسەر ڕێسیپییەک یان پێکهاتەیەک ڕابگرە (کلیکی ڕاست لە کۆمپیوتەر) بۆ دەستکاری یان سڕینەوە. ریکۆش دەتوانێت ڕێسیپییەکان بخوێنێتەوە.'],
    ar:['أصبحت الوصفات أبسط: مفتاح واحد للوصفات والمواد والمكونات. يعرض كل مكوّن آخر سعر له، مثل 1 كغ = 4,000 IQD، مع اليوم والمورّد.',
      'تُقرَّب التكلفة والربح والسعر المقترح إلى أقرب 250 دينارًا. الوصفة التي فيها مكوّن بلا سعر بعد تذكر أي مكوّن هو بدل عرض تكلفة. من أين تأتي هذه الأرقام؟ يعرض الحساب.',
      'اضغط مطولًا على وصفة أو مكوّن (أو انقر بالزر الأيمن على الكمبيوتر) لتعديله أو حذفه. ويستطيع ريكو قراءة الوصفات أيضًا.']}},
  {id:'2026-11-16d', date:'2026-11-16', notes:{
    en:['Admin tells you when Ricotta Restaurant\u2019s item names have mistakes: a line under Needs you, and a message when a new one appears. Fix them there little by little; Admin, Stock names shows what is left and how many you fixed.'],
    ku:['ئەدمین پێت دەڵێت کاتێک ناوی کاڵاکانی ریکۆتا ڕێستۆرانت هەڵەیان تێدایە: دێڕێک لە ژێر چاوەڕێی تۆیە، و نامەیەک کاتێک هەڵەیەکی نوێ دەردەکەوێت. وردە وردە لەوێ ڕاستیان بکەرەوە؛ ئەدمین، ناوی کاڵاکانی کۆگا پیشان دەدات چی ماوە و چەندت ڕاستکردۆتەوە.'],
    ar:['تخبرك الإدارة عندما تكون في أسماء مواد ريكوتا ريستورانت أخطاء: سطر تحت بانتظارك، ورسالة عند ظهور خطأ جديد. صحّحها هناك شيئًا فشيئًا؛ وتعرض الإدارة، أسماء مواد المخزون ما تبقى وكم صحّحت.']}},
  {id:'2026-11-16c', date:'2026-11-16', notes:{
    en:['Recipes has a Check all last prices button. Rico reads Ricotta Restaurant\u2019s invoices and the costs update with the last price paid. He also reads them by himself every 15 minutes.',
      'Rico on the Mac reads the stock every 5 minutes instead of every 10.'],
    ku:['ڕێسیپییەکان دوگمەی پشکنینی هەموو دوایین نرخەکانی هەیە. ریکۆ وەسڵەکانی ریکۆتا ڕێستۆرانت دەخوێنێتەوە و تێچووەکان بە دوایین نرخی پێدراو نوێ دەبنەوە. هەروەها خۆی هەموو 15 خولەک جارێک دەیانخوێنێتەوە.',
      'ریکۆ لەسەر ماک هەموو 5 خولەک جارێک کۆگا دەخوێنێتەوە لە جیاتی 10.'],
    ar:['في الوصفات زر لفحص كل آخر الأسعار. يقرأ ريكو فواتير ريكوتا ريستورانت وتتحدّث التكاليف بآخر سعر مدفوع. ويقرأها بنفسه كل 15 دقيقة أيضًا.',
      'يقرأ ريكو على الماك المخزون كل 5 دقائق بدلًا من 10.']}},
  {id:'2026-11-16b', date:'2026-11-16', notes:{
    en:['Recipes work out their own cost from the last price paid for each ingredient, with the profit and margin next to the menu price, all in IQD. A missing amount or price says so.',
      'Recipes has a cleaner list grouped by category (Cakes, Drinks and so on), a one-page editor that saves as you type, an ingredients page linked to stock, and a cooking view that keeps the screen on.',
      'An ordering item can be linked to several stock items, each with its own amount. Manage, Items has a Food and Expenses switch.',
      'Rico can read Ricotta Restaurant from the server every few minutes, without the Mac. In Rico\u2019s menu you can pin chats and see scheduled tasks.'],
    ku:['ڕێسیپییەکان خۆیان تێچوویان لە دوایین نرخی پێدراوی هەر پێکهاتەیەک دەردەهێنن، لەگەڵ قازانج و ڕێژەی قازانج لە تەنیشت نرخی مینیو، هەمووی بە دینار. ئەگەر بڕێک یان نرخێک نەبێت، دەیڵێت.',
      'ڕێسیپییەکان لیستێکی ڕێکتری هەیە کە بە پۆل ڕیز کراوە (کێک، خواردنەوە و هتد)، دەستکارییەک لە یەک پەڕەدا کە لە کاتی نووسیندا پاشەکەوت دەکات، پەڕەی پێکهاتەکان کە بە کۆگاوە بەستراوە، و شاشەی چێشتلێنان کە شاشەکە بە کراوەیی دەهێڵێتەوە.',
      'کاڵایەکی داواکاری دەتوانرێت بە چەند کاڵایەکی کۆگاوە ببەسترێت، هەر یەکە بە بڕی خۆی. بەڕێوەبردن، کاڵاکان گۆڕینێکی خواردن و خەرجییەکانی هەیە.',
      'ریکۆ دەتوانێت هەموو چەند خولەکێک لە سێرڤەرەوە ریکۆتا ڕێستۆرانت بخوێنێتەوە، بێ ماک. لە لیستی ریکۆ دەتوانیت گفتوگۆکان هەڵبواسیت و ئەرکە خشتەکراوەکان ببینیت.'],
    ar:['تحسب الوصفات تكلفتها بنفسها من آخر سعر مدفوع لكل مكوّن، مع الربح وهامش الربح بجانب سعر القائمة، وكلها بالدينار. وإذا نقصت كمية أو سعر تقول ذلك.',
      'للوصفات قائمة أنظف مرتبة حسب الفئة (كيك، مشروبات وغيرها)، ومحرر في صفحة واحدة يحفظ أثناء الكتابة، وصفحة مكونات مرتبطة بالمخزون، وعرض للطهي يبقي الشاشة مضاءة.',
      'يمكن ربط مادة الطلب بعدة مواد في المخزون، لكل منها كميته. وفي الإدارة، المواد، يوجد مفتاح للطعام والمصاريف.',
      'يستطيع ريكو قراءة ريكوتا ريستورانت من الخادم كل بضع دقائق، دون الماك. وفي قائمة ريكو يمكنك تثبيت المحادثات ورؤية المهام المجدولة.']}},
  {id:'2026-11-15a', date:'2026-11-15', notes:{
    en:['On a phone, Rico looks like ChatGPT: a round Chats button, his name at the top (tap it for his settings) and a rounder message box.',
      'The questions on Rico\u2019s first screen are small buttons now. Scroll them up and down just above the message box.',
      'Settings: clearer pictures of what each setting does (each sound has its own), icons in the middle of their rows, and the i right after the setting\u2019s name.'],
    ku:['لە مۆبایل، ریکۆ وەک ChatGPT دەردەکەوێت: دوگمەیەکی خڕی گفتوگۆکان، ناوی لە سەرەوە (دایبگرە بۆ ڕێکخستنەکانی) و سندوقی نامەی خڕتر.',
      'پرسیارەکانی شاشەی یەکەمی ریکۆ ئێستا دوگمەی بچووکن. لە سەرووی سندوقی نامەکە بەرەو سەرەوە و خوارەوە بیانجووڵێنە.',
      'ڕێکخستنەکان: وێنەی ڕوونتر بۆ ئەوەی هەر ڕێکخستنێک چی دەکات (هەر دەنگێک وێنەی خۆی هەیە)، ئایکۆنەکان لە ناوەڕاستی دێڕەکانیانن، و i ڕاستەوخۆ دوای ناوی ڕێکخستنەکەیە.'],
    ar:['في الهاتف يبدو ريكو مثل ChatGPT: زر دائري للمحادثات، واسمه في الأعلى (اضغطه لإعداداته) ومربع رسائل أكثر استدارة.',
      'الأسئلة في شاشة ريكو الأولى أصبحت أزرارًا صغيرة. مرّرها للأعلى والأسفل فوق مربع الرسائل مباشرة.',
      'الإعدادات: صور أوضح لما يفعله كل إعداد (ولكل صوت صورته)، والأيقونات في وسط صفوفها، وزر i بعد اسم الإعداد مباشرة.']}},
  {id:'2026-11-14e', date:'2026-11-14', notes:{
    en:['Rico opens without any jump, with a calmer sidebar: New chat, Search, your chats and a small settings button.',
      'Right-click a chat (or hold it on a phone) to rename or delete it. Rico names each chat by its topic.',
      'Right-click an item on the Order screen (or hold it on a phone) to edit it or link it to its stock item.',
      'Linking is quicker: the best stock items are suggested right away, and Manage, Items has a list of everything not linked yet.',
      'The stock line under an item is green when there is enough, yellow when it is running low and red when it is empty.',
      'Check now updates the app the moment Rico has read Ricotta Restaurant.',
      'Rest the pointer on a setting (or tap its i on a phone) to see what it does.'],
    ku:['ریکۆ بێ هیچ جووڵەیەک دەکرێتەوە، لەگەڵ لیستێکی لاتەنیشتی ئارامتر: گفتوگۆی نوێ، گەڕان، گفتوگۆکانت و دوگمەیەکی بچووکی ڕێکخستن.',
      'کلیکی ڕاست لە گفتوگۆیەک بکە (یان لە مۆبایل دایبگرە) بۆ ناوگۆڕین یان سڕینەوە. ریکۆ هەر گفتوگۆیەک بە بابەتەکەی ناو دەنێت.',
      'کلیکی ڕاست لە کاڵایەک لە شاشەی داواکاری بکە (یان لە مۆبایل دایبگرە) بۆ دەستکاریکردن یان بەستنەوەی بە کاڵای کۆگا.',
      'بەستنەوە خێراترە: باشترین کاڵاکانی کۆگا ڕاستەوخۆ پێشنیار دەکرێن، و بەڕێوەبردن، کاڵاکان لیستێکی هەموو ئەوانەی نەبەستراون هەیە.',
      'دێڕی کۆگا لە ژێر کاڵادا سەوزە کاتێک بەس هەیە، زەردە کاتێک کەم دەبێتەوە و سوورە کاتێک بەتاڵە.',
      'پشکنینی ئێستا ئەپەکە نوێ دەکاتەوە هەر کە ریکۆ ریکۆتا ڕێستۆرانتی خوێندەوە.',
      'نیشاندەر لەسەر ڕێکخستنێک ڕابگرە (یان لە مۆبایل i ـەکەی دابگرە) بۆ بینینی ئەوەی چی دەکات.'],
    ar:['يفتح ريكو دون أي اهتزاز، مع شريط جانبي أهدأ: محادثة جديدة، بحث، محادثاتك وزر إعدادات صغير.',
      'انقر بزر الفأرة الأيمن على محادثة (أو اضغط عليها مطولًا في الهاتف) لإعادة تسميتها أو حذفها. يسمّي ريكو كل محادثة بموضوعها.',
      'انقر بزر الفأرة الأيمن على مادة في شاشة الطلب (أو اضغط عليها مطولًا في الهاتف) لتعديلها أو ربطها بمادة المخزون.',
      'الربط أسرع: تُقترح أفضل مواد المخزون فورًا، وفي الإدارة، المواد قائمة بكل ما لم يُربط بعد.',
      'سطر المخزون تحت المادة أخضر عندما يكفي، وأصفر عندما يقل، وأحمر عندما يكون فارغًا.',
      'زر الفحص الآن يحدّث التطبيق فور أن يقرأ ريكو ريكوتا ريستورانت.',
      'أبقِ المؤشر على إعداد (أو اضغط i في الهاتف) لترى ما يفعله.']}},
  {id:'2026-11-14d', date:'2026-11-14', notes:{
    en:['Rico answers "show me the stock of all cheese" (or any kind of item) with a card: each item, how much is in Main Storage and where else there is some.',
      'Rico no longer fails on longer questions, tries once more by himself when the AI is busy, and Retry always asks your question again.'],
    ku:['ریکۆ وەڵامی «بڕی هەموو پەنیرەکانم پیشان بدە» (یان هەر جۆرە کاڵایەک) بە کارتێک دەداتەوە: هەر کاڵایەک، چەند لە کۆگای سەرەکی هەیە و لە کوێی تر هەیە.',
      'ریکۆ ئیتر لە پرسیارە درێژەکاندا شکست ناهێنێت، کاتێک زیرەکی دەستکرد سەرقاڵە خۆی جارێکی تر هەوڵ دەداتەوە، و دووبارەکردنەوە هەمیشە پرسیارەکەت دەپرسێتەوە.'],
    ar:['يجيب ريكو عن «أرني مخزون كل الأجبان» (أو أي نوع من المواد) ببطاقة: كل مادة، وكم منها في المخزن الرئيسي، وأين توجد أيضًا.',
      'لم يعد ريكو يفشل في الأسئلة الطويلة، ويحاول مرة أخرى بنفسه عندما يكون الذكاء الاصطناعي مشغولًا، وزر إعادة المحاولة يعيد سؤالك دائمًا.']}},
  {id:'2026-11-14c', date:'2026-11-14', notes:{
    en:['Rico looks like a chat app now. On a computer his chats replace the tabs, with a back arrow to the app.',
      'Ask Rico what is low, what needs you, which prices went up or what you spent: he answers with a clear card and a button to act.',
      'Rico can remind you at a time ("in 10 minutes", "every day at 9") and prepare a supplier\u2019s order every morning for you to check. He never sends it himself.',
      'Rico remembers what he learns about how you like things. See and delete it in Rico settings, What Rico remembers.',
      'Rico settings are in his tab (the sliders button). Let Rico fill my order stays off unless you turn it on.',
      'Devices stay signed in for 30 days after they were last used.',
      'Admin, Devices: when each sign-in ends and where each device signed in from.',
      'Settings are in a clearer order, never jump, and only the switch itself changes a setting.',
      'Manage, Items: link an item to its stock item. The Order screen then shows how much is in Main Storage.',
      'Transfers: your other drafts hold their amounts, and an item that is in another draft says how much and to where.',
      'Notifications are one short line, with the supplier as the title. Admin has a Stock names check with the correct names to copy.'],
    ku:['ریکۆ ئێستا وەک ئەپێکی گفتوگۆیە. لە کۆمپیوتەر گفتوگۆکانی شوێنی تابەکان دەگرنەوە، لەگەڵ تیرێک بۆ گەڕانەوە.',
      'لە ریکۆ بپرسە چی کەمە، چی پێویستی بە تۆیە، نرخی چی بەرز بووەتەوە یان چەندت خەرج کردووە: بە کارتێکی ڕوون و دوگمەیەک وەڵام دەداتەوە.',
      'ریکۆ دەتوانێت لە کاتێکدا بیرت بخاتەوە («لە 10 خولەکدا»، «هەموو ڕۆژێک کاتژمێر 9») و هەموو بەیانییەک داواکاریی دابینکەرێک ئامادە بکات بۆ ئەوەی بیپشکنیت. هەرگیز خۆی نایناردێت.',
      'ریکۆ ئەوەی فێری دەبێت دەربارەی ئەوەی چۆن شتەکانت پێ خۆشە لەبیری دەمێنێت. لە ڕێکخستنەکانی ریکۆ، ئەوەی ریکۆ لەبیریەتی، بیبینە و بیسڕەوە.',
      'ڕێکخستنەکانی ریکۆ لە تابەکەی خۆیدان. با ریکۆ داواکارییەکەم پڕ بکاتەوە کوژاوە دەمێنێت تا خۆت هەڵیبکەیت.',
      'ئامێرەکان 30 ڕۆژ دوای دوایین بەکارهێنان لە ژوورەوە دەمێننەوە.',
      'ئەدمین، ئامێرەکان: کەی هەر چوونەژوورەوەیەک کۆتایی دێت و هەر ئامێرێک لە کوێوە هاتووەتە ژوورەوە.',
      'ڕێکخستنەکان ڕێکترن، هەرگیز ناجووڵێن، و تەنها خودی دوگمەکە ڕێکخستنێک دەگۆڕێت.',
      'بەڕێوەبردن، کاڵاکان: کاڵایەک بە کاڵای کۆگاکەی ببەستەوە. ئینجا شاشەی داواکاری پیشان دەدات چەند لە کۆگای سەرەکی هەیە.',
      'گواستنەوە: ڕەشنووسەکانی ترت بڕەکانیان دەگرن، و کاڵایەک کە لە ڕەشنووسێکی تردایە دەڵێت چەند و بۆ کوێ.',
      'ئاگادارکردنەوەکان یەک دێڕی کورتن و ناوی دابینکەر سەردێڕە. ئەدمین پشکنینی ناوەکانی کۆگای هەیە لەگەڵ ناوی دروست بۆ کۆپیکردن.'],
    ar:['ريكو الآن مثل تطبيق محادثة. على الكمبيوتر تحل محادثاته محل التبويبات، مع سهم للعودة.',
      'اسأل ريكو عمّا ينقص، وما يحتاجك، وأي الأسعار ارتفعت، وكم أنفقت: يجيب ببطاقة واضحة وزر.',
      'يستطيع ريكو تذكيرك في وقت معيّن («بعد 10 دقائق»، «كل يوم الساعة 9») وتجهيز طلب مورّد كل صباح لتراجعه. لا يرسله بنفسه أبدًا.',
      'يتذكر ريكو ما يتعلمه عن طريقتك. اعرضه واحذفه من إعدادات ريكو، ما يتذكره ريكو.',
      'إعدادات ريكو في تبويبه. خيار دع ريكو يملأ طلبي يبقى مطفأ ما لم تشغّله.',
      'تبقى الأجهزة مسجّلة 30 يومًا بعد آخر استخدام.',
      'الإدارة، الأجهزة: متى ينتهي كل تسجيل دخول ومن أين سجّل كل جهاز.',
      'الإعدادات بترتيب أوضح، لا تتحرك أبدًا، والمفتاح نفسه فقط يغيّر الإعداد.',
      'الإدارة، المواد: اربط مادة بمادة المخزون. تُظهر شاشة الطلب عندها الكمية في المخزن الرئيسي.',
      'التحويلات: مسوداتك الأخرى تحجز كمياتها، والمادة الموجودة في مسودة أخرى تذكر الكمية وإلى أين.',
      'الإشعارات سطر قصير واحد واسم المورّد عنوانها. وفي الإدارة فحص لأسماء المخزون مع الأسماء الصحيحة للنسخ.']}},
  {id:'2026-11-14b', date:'2026-11-14', notes:{
    en:['Stock is easier to read: each item on one line with its amount, like 12 kg (12,000 g), and an eye button for details.',
      'Hold the pointer on an item for a second to see a bigger card with last bought and last moved.',
      'Choices in Settings open as a small menu right under the box on a computer.',
      'Hide or show the sidebar with Cmd/Ctrl + \\. You can change this key in Shortcuts.'],
    ku:['کۆگا ئاسانتر دەخوێندرێتەوە: هەر کاڵایەک لە یەک دێڕدا لەگەڵ بڕەکەی، وەک 12 کیلۆ (12,000 غرام)، و دوگمەی چاو بۆ وردەکاری.',
      'ماوەی یەک چرکە نیشاندەر لەسەر کاڵایەک ڕابگرە بۆ بینینی کارتێکی گەورەتر لەگەڵ دوایین کڕین و دوایین گواستنەوە.',
      'هەڵبژاردنەکانی ڕێکخستنەکان لە کۆمپیوتەر وەک لیستێکی بچووک ڕاست لە ژێر خانەکە دەکرێنەوە.',
      'لیستی لاتەنیشت بە Cmd/Ctrl + \\ بشارەوە یان پیشانی بدە. دەتوانیت ئەم دوگمەیە لە کورتەڕێگاکان بگۆڕیت.'],
    ar:['المخزون أسهل قراءة: كل مادة في سطر واحد مع كميتها، مثل 12 كغ (12,000 غرام)، وزر عين للتفاصيل.',
      'أبقِ المؤشر على مادة ثانية واحدة لترى بطاقة أكبر فيها آخر شراء وآخر نقل.',
      'الخيارات في الإعدادات تفتح كقائمة صغيرة تحت الخانة مباشرة على الكمبيوتر.',
      'أخفِ الشريط الجانبي أو أظهره بـ Cmd/Ctrl + \\. يمكنك تغيير هذا المفتاح في الاختصارات.']}},
  {id:'2026-11-14', date:'2026-11-14', notes:{
    en:['Rico can now tell you what is in stock, what you paid for an item and how its price changed, what you spent by supplier or item, and what went to each storage.',
      'Ask Rico what needs you: stopped, waiting or stuck receipts and transfers, most important first.',
      'Rico can prepare a transfer for you as a draft. You open it in Transfers, check it and send it yourself. He never makes receipts.',
      'Rico is calm now: plain reminders, no moods.'],
    ku:['ریکۆ ئێستا دەتوانێت پێت بڵێت چی لە کۆگا هەیە، نرخی کاڵایەک چەند بووە و چۆن گۆڕاوە، چەندت خەرج کردووە بە پێی دابینکەر یان کاڵا، و چی چووە بۆ هەر کۆگایەک.',
      'لە ریکۆ بپرسە چی چاوەڕێی تۆیە: پسوولە و گواستنەوەی وەستاو، چاوەڕوان یان گیراو، گرنگترینیان یەکەم.',
      'ریکۆ دەتوانێت گواستنەوەیەک وەک ڕەشنووس ئامادە بکات. خۆت لە گواستنەوەدا دەیکەیتەوە، دەیپشکنیت و دەینێریت. هەرگیز پسوولە دروست ناکات.',
      'ریکۆ ئێستا ئارامە: بیرخستنەوەی سادە، بێ هەست و سۆز.'],
    ar:['يستطيع ريكو الآن أن يخبرك بما في المخزون، وبكم اشتريت مادة وكيف تغيّر سعرها، وبما أنفقت حسب المورد أو المادة، وبما ذهب إلى كل مخزن.',
      'اسأل ريكو عمّا يحتاجك: الإيصالات والتحويلات المتوقفة أو المنتظرة أو العالقة، الأهم أولًا.',
      'يستطيع ريكو تجهيز تحويل لك كمسودة. تفتحها أنت في التحويلات وتراجعها وترسلها بنفسك. لا ينشئ إيصالات أبدًا.',
      'ريكو هادئ الآن: تذكيرات بسيطة، بلا مزاج.']}},
  {id:'2026-11-13', date:'2026-11-13', notes:{
    en:['Transfers show what is really left: amounts already being moved, and the same item on lines above, are taken off.',
      'New Stock screen: what is left in Main Storage, read only, with Excel, PDF and Numbers.',
      'The Order screen stays still when you press + or -.',
      'Receipts: "Fix these first" names the item and outlines the box to fix. A tap on Add item or Send is never lost.',
      'Transfers: Send all drafts sends them one by one, the oldest first. Receipts still go one at a time.',
      'Rico is a calm, simple helper now, with your chats listed on the left on a computer.',
      'Settings: Simple view hides small extras. The sidebar can be hidden with its button or Cmd/Ctrl + \\.',
      'Admin has a new, calmer dashboard, with a page for each person.'],
    ku:['گواستنەوە ئەوە پیشان دەدات کە بەڕاستی ماوە: ئەو بڕانەی خەریکی گواستنەوەن و هەمان کاڵا لە دێڕەکانی سەرەوە لێی دەردەکرێن.',
      'شاشەی نوێی کۆگا: ئەوەی لە کۆگای سەرەکی ماوە، تەنها بۆ بینین، لەگەڵ Excel و PDF و Numbers.',
      'شاشەی داواکاری کاتێک + یان - دادەگریت ناجووڵێت.',
      'پسوولە: «سەرەتا ئەمانە چاک بکە» ناوی کاڵاکە دەڵێت و ئەو خانەیەی پێویستی بە چاککردنە دیاری دەکات. دەستلێدان لەسەر زیادکردن یان ناردن هەرگیز ون نابێت.',
      'گواستنەوە: ناردنی هەموو ڕەشنووسەکان یەک بە یەک دەیاننێرێت، کۆنترینیان یەکەم. پسوولەکان هێشتا یەک بە یەک دەچن.',
      'ریکۆ ئێستا یارمەتیدەرێکی ئارام و سادەیە، گفتوگۆکانت لەسەر کۆمپیوتەر لە لای چەپ ڕیز کراون.',
      'ڕێکخستنەکان: دیمەنی سادە زیادە بچووکەکان دەشارێتەوە. لیستی لاتەنیشت بە دوگمەکەی یان Cmd/Ctrl + \\ دەشاردرێتەوە.',
      'بەڕێوەبەر داشبۆردێکی نوێ و ئارامتری هەیە، لەگەڵ پەڕەیەک بۆ هەر کەسێک.'],
    ar:['التحويلات تُظهر ما تبقى فعلًا: تُطرح الكميات التي يجري نقلها ونفس المادة في الأسطر السابقة.',
      'شاشة المخزون الجديدة: ما تبقى في المخزن الرئيسي، للاطلاع فقط، مع Excel وPDF وNumbers.',
      'شاشة الطلب لا تتحرك عند الضغط على + أو -.',
      'الإيصالات: «صحّح هذه أولًا» تذكر اسم المادة وتحدد الخانة التي تحتاج تصحيحًا. لا تضيع أي نقرة على إضافة مادة أو إرسال.',
      'التحويلات: «إرسال كل المسودات» يرسلها واحدة تلو الأخرى، الأقدم أولًا. الإيصالات ما زالت تُرسل واحدًا تلو الآخر.',
      'ريكو الآن مساعد هادئ وبسيط، ومحادثاتك مرتبة على اليسار في الكمبيوتر.',
      'الإعدادات: «عرض مبسّط» يخفي الإضافات الصغيرة. يمكن إخفاء الشريط الجانبي بزره أو بـ Cmd/Ctrl + \\.',
      'لوحة الإدارة أصبحت أهدأ، مع صفحة لكل شخص.']}},
];
const newsUnread = ()=> WHATS_NEW.length > 0 && lget('newsSeen') !== WHATS_NEW[0].id;
let newsBack = null;
function openWhatsNew(){
  if(!state.account || state.view === 'news') return;
  newsBack = state.view;
  goView('news');
}
const newsDay = day => formatIraqDateTime(day + 'T12:00:00Z', {day:'numeric', month:'long', year:'numeric'});
const newsNotes = n => n.notes[state.lang] || n.notes.en;
/* Ask Rico about one update: a fresh chat with the update's own notes, so Rico explains exactly these. */
function askRicoAboutUpdate(id){
  const n = WHATS_NEW.find(x=>x.id === id);
  if(!n || !canOpen('assistant')) return;
  const text = nw('askPrompt')(newsDay(n.date), newsNotes(n).map(x=>'- ' + x).join('\n'));
  stopNewsPage();
  goView('assistant');
  ricoNewChat();
  ricoAsk(text);
}
function renderWhatsNew(){
  // Each update has Ask Rico: a new chat where Rico explains what it does and how to use it.
  const ask = canOpen('assistant');
  const list = WHATS_NEW.map(n=>`<section class="news-entry"><h3>${esc(newsDay(n.date))}</h3>
      <ul>${newsNotes(n).map(x=>`<li dir="auto">${esc(x)}</li>`).join('')}</ul>
      ${ask ? `<button type="button" class="news-ask" data-news-ask="${esc(n.id)}">${ICON_ORB}<span>${esc(nw('ask'))}</span></button>` : ''}</section>`).join('');
  return `<div class="news-page" id="newsPage">
    <header class="news-head"><button type="button" class="page-back" id="newsBack">${ICON_BACK}<span>${esc(t('recipe_back'))}</span></button>
      <h1 tabindex="-1">${esc(t('whatsNew'))}</h1><span class="news-mark" aria-hidden="true">${RICO_MARK}</span></header>
    <div id="newsCountdown" hidden>${renderNewsCountdown()}</div>
    <section class="news-history" aria-label="${esc(nw('history'))}"><h2>${esc(nw('history'))}</h2><div class="news-list">${list}</div></section>
  </div>`;
}
const NEWS_COUNTDOWN_PATH = 'whats-new/countdown';
const NEWS_COUNTDOWN_MAX_MS = 366 * 86400000;
const NEWS_COPY = {
  en:{none:'No countdown is showing.', start:'Start countdown', pick:'Pick how long it should run.', askRico:'Ask Rico', ricoSets:'For an exact day and hour, tell Rico.', ricoStart:'Set a countdown that ends on', cardSet:'Set countdown', cardStop:'Stop countdown', cardEnds:'Ends', cardNow:'Showing now, ends', cardGone:'No countdown is showing.', howLong:'How long should it run?', formChange:'Change the end time', formStart:'Start a countdown', endsOn:d=>'Ends '+d, showing:'Showing to everyone', nextIn:'Next update lands in', quick:'Quick pick', inDays:n=>n===1?'In 1 day':n===7?'In 1 week':n===14?'In 2 weeks':'In '+n+' days', left:(d,h,m)=>(d?d+(d===1?' day, ':' days, '):'')+h+(h===1?' hour':' hours')+(d?'':', '+m+(m===1?' minute':' minutes'))+' left', ask:'Ask Rico about this update', askPrompt:(day, notes)=>'Explain the '+day+' update to me: what each part does and how I use it.\n'+notes, history:'Release notes', teaser:'Coming soon', title:'Rozh is building something new', days:'Days', hours:'Hours', minutes:'Minutes', seconds:'Seconds',
    manage:'Release countdown', summary:'A countdown to the next update, at the top of What’s New, for everyone.', end:'Ends at (Baghdad time)', start:'Start countdown',
    replace:'Update the end time', reset:'Start over, same length', remove:'Stop countdown', none:'No countdown is showing to users.',
    active:'Visible to users until', ended:'Countdown ended', loading:'Loading countdown…', invalid:'Choose a future date no more than 366 days away.',
    conflict:'The countdown changed on another device. Check the latest countdown and try again.',
    removeAsk:'Stop the countdown? It disappears from What’s New for everyone.', done:'Countdown updated.', unavailable:'Countdown unavailable. Try again.'},
  ku:{none:'هیچ ژماردنەوەیەک پیشان نادرێت.', start:'دەستپێکردنی ژماردنەوە', pick:'هەڵبژێرە چەند بخایەنێت.', askRico:'پرسیار لە ریکۆ بکە', ricoSets:'بۆ ڕۆژ و کاتژمێرێکی دیاریکراو، بە ریکۆ بڵێ.', ricoStart:'ژماردنەوەیەک دابنێ کە کۆتایی بێت لە', cardSet:'دانانی ژماردنەوە', cardStop:'وەستاندنی ژماردنەوە', cardEnds:'کۆتایی دێت', cardNow:'ئێستا پیشان دەدرێت، کۆتایی دێت', cardGone:'هیچ ژماردنەوەیەک پیشان نادرێت.', howLong:'چەند بخایەنێت؟', formChange:'گۆڕینی کاتی کۆتایی', formStart:'دەستپێکردنی ژماردنەوە', endsOn:d=>'کۆتایی دێت: '+d, showing:'بۆ هەمووان پیشان دەدرێت', nextIn:'نوێکردنەوەی داهاتوو دەگات لە ماوەی', quick:'هەڵبژاردنی خێرا', inDays:n=>n===7?'دوای هەفتەیەک':n===14?'دوای دوو هەفتە':'دوای '+n+' ڕۆژ', left:(d,h,m)=>(d?d+' ڕۆژ و ':'')+h+' کاتژمێر'+(d?'':' و '+m+' خولەک')+' ماوە', ask:'پرسیار لە ریکۆ بکە دەربارەی ئەم نوێکردنەوەیە', askPrompt:(day, notes)=>'نوێکردنەوەی '+day+'م بۆ ڕوون بکەرەوە: هەر بەشێک چی دەکات و چۆن بەکاری بهێنم.\n'+notes, history:'تێبینییەکانی نوێکردنەوە', teaser:'بەم زووانە', title:'ڕۆژ شتێکی نوێ دروست دەکات', days:'ڕۆژ', hours:'کاتژمێر', minutes:'خولەک', seconds:'چرکە',
    manage:'ژماردنەوەی بڵاوکردنەوە', summary:'ژماردنەوەیەک بۆ نوێکردنەوەی داهاتوو، لە سەرەوەی «چی نوێیە؟»، بۆ هەمووان.', end:'کاتی کۆتایی (بە کاتی بەغدا)', start:'دەستپێکردنی ژماردنەوە',
    replace:'نوێکردنەوەی کاتی کۆتایی', reset:'دەستپێکردنەوە، هەمان ماوە', remove:'وەستاندنی ژماردنەوە', none:'هیچ ژماردنەوەیەک بۆ بەکارهێنەران پیشان نادرێت.',
    active:'بۆ بەکارهێنەران دیارە تا', ended:'ژماردنەوە تەواو بوو', loading:'ژماردنەوە بار دەکرێت…', invalid:'بەروارێکی داهاتوو هەڵبژێرە کە زیاتر لە 366 ڕۆژ نەبێت.',
    conflict:'ژماردنەوە لە ئامێرێکی تر گۆڕدرا. دووبارە سەیری بکە و هەوڵ بدەوە.',
    removeAsk:'ژماردنەوەکە بوەستێنرێت؟ لە «چی نوێیە؟» بۆ هەمووان نامێنێت.', done:'ژماردنەوە نوێ کرایەوە.', unavailable:'ژماردنەوە بەردەست نییە. دووبارە هەوڵ بدەوە.'},
  ar:{none:'لا يظهر أي عد تنازلي.', start:'بدء العد التنازلي', pick:'اختر المدة.', askRico:'اسأل ريكو', ricoSets:'ليوم وساعة محددين، أخبر ريكو.', ricoStart:'اضبط عدًا تنازليًا ينتهي في', cardSet:'ضبط العد التنازلي', cardStop:'إيقاف العد التنازلي', cardEnds:'ينتهي', cardNow:'ظاهر الآن، ينتهي', cardGone:'لا يظهر أي عد تنازلي.', howLong:'كم المدة؟', formChange:'تغيير وقت الانتهاء', formStart:'بدء عد تنازلي', endsOn:d=>'ينتهي '+d, showing:'ظاهر للجميع', nextIn:'التحديث القادم يصل خلال', quick:'اختيار سريع', inDays:n=>n===1?'بعد يوم':n===7?'بعد أسبوع':n===14?'بعد أسبوعين':'بعد '+n+' أيام', left:(d,h,m)=>'باقي '+(d?d+' يوم و':'')+h+' ساعة'+(d?'':' و'+m+' دقيقة'), ask:'اسأل ريكو عن هذا التحديث', askPrompt:(day, notes)=>'اشرح لي تحديث '+day+': ماذا يفعل كل جزء وكيف أستخدمه.\n'+notes, history:'ملاحظات التحديث', teaser:'قريبًا', title:'روز تبني شيئًا جديدًا', days:'أيام', hours:'ساعات', minutes:'دقائق', seconds:'ثوانٍ',
    manage:'العد التنازلي للإصدار', summary:'عد تنازلي للتحديث القادم، أعلى صفحة «ما الجديد»، للجميع.', end:'وقت الانتهاء (بتوقيت بغداد)', start:'بدء العد التنازلي',
    replace:'تحديث وقت الانتهاء', reset:'البدء من جديد، بنفس المدة', remove:'إيقاف العد التنازلي', none:'لا يظهر أي عد تنازلي للمستخدمين.',
    active:'ظاهر للمستخدمين حتى', ended:'انتهى العد التنازلي', loading:'جارٍ تحميل العد التنازلي…', invalid:'اختر موعدًا مستقبليًا لا يبعد أكثر من 366 يومًا.',
    conflict:'تغيّر العد التنازلي على جهاز آخر. راجع آخر تغيير وحاول مرة أخرى.',
    removeAsk:'إيقاف العد التنازلي؟ سيختفي من «ما الجديد» للجميع.', done:'تم تحديث العد التنازلي.', unavailable:'العد التنازلي غير متاح. حاول مرة أخرى.'}
};
const nw = key => (NEWS_COPY[state.lang] || NEWS_COPY.en)[key];
const newsUnits = ['days','hours','minutes','seconds'];
/* The countdown, as a departure board (Option A, chosen 2026-12-03): split-flap tiles on Ricotta's deep
   green, the way a station board counts down to the next arrival. Used on What's New and, small, in Admin. */
const newsBoard = (units = true)=>`<div class="news-flaps" role="timer" aria-live="off">${newsUnits.map(k=>`<div class="news-flap"><b data-news-unit="${k}">00</b>${units ? `<span>${esc(nw(k))}</span>` : ''}</div>`).join('')}</div>`;
function renderNewsCountdown(){
  return `<section class="news-countdown news-board" aria-labelledby="newsTeaser"><small class="news-kicker">${esc(nw('nextIn'))}</small>
    ${newsBoard()}<h2 id="newsTeaser">${esc(nw('title'))}</h2><time class="news-deadline" data-news-deadline></time></section>`;
}
/* Fills a board with the time left; a tile whose number changed turns over once (not with Reduce Motion). */
function paintNewsBoard(root, ms, fmt){
  const secs = Math.max(0, Math.ceil(ms / 1000));
  const values = [Math.floor(secs / 86400), Math.floor(secs / 3600) % 24, Math.floor(secs / 60) % 60, secs % 60];
  root.querySelectorAll('[data-news-unit]').forEach((el, i)=>{
    const v = fmt.format(values[i]);
    if(el.textContent === v) return;
    el.textContent = v;
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){ el.classList.remove('turn'); void el.offsetWidth; el.classList.add('turn'); }
  });
}
const newsFmt = ()=>new Intl.NumberFormat('en',{minimumIntegerDigits:2,useGrouping:false,numberingSystem:'latn'});
function parseNewsSnapshot(data, midpoint){
  if(!data || typeof data.canManage !== 'boolean' || !Number.isFinite(Date.parse(data.serverNow))) return null;
  const c = data.countdown;
  if(c !== null && (!c || !Number.isFinite(Date.parse(c.endsAt)) || typeof c.version !== 'string' ||
    !Number.isFinite(c.durationMs) || c.durationMs <= 0)) return null;
  return {item:c, canManage:data.canManage, offset:Date.parse(data.serverNow) - midpoint};
}
const newsRemaining = (item, offset = 0)=> item ? Date.parse(item.endsAt) - (Date.now() + offset) : 0;
const newsDateLabel = value => formatIraqDateTime(value, {month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit'});
const newsLongDate = value => formatIraqDateTime(value, {weekday:'long', month:'long', day:'numeric', hour:'numeric', minute:'2-digit'});
let stopNewsPage = ()=>{};
function attachWhatsNew(){
  stopNewsPage();
  const page = document.getElementById('newsPage');
  if(!page) return;
  if(WHATS_NEW[0]) lset('newsSeen', WHATS_NEW[0].id);
  document.getElementById('accountBtn')?.classList.remove('has-news');
  const hero = page.querySelector('#newsCountdown');
  const deadline = page.querySelector('[data-news-deadline]');
  const back = ()=>goView(newsBack && canOpen(newsBack) ? newsBack : state.tabs[0] || 'order');
  const account = state.account, control = new AbortController();
  const current = ()=> !control.signal.aborted && page.isConnected && state.account === account && state.view === 'news';
  let snapshot = null, busy = false, lastSecond = null, lastEnd = null;
  const fmt = newsFmt();
  const tick = ()=>{
    if(!current()) return;
    const remaining = newsRemaining(snapshot?.item, snapshot?.offset);
    hero.hidden = remaining <= 0;
    if(hero.hidden) return;
    if(lastEnd !== snapshot.item.endsAt){ lastEnd = snapshot.item.endsAt; deadline.dateTime = lastEnd; deadline.textContent = newsDateLabel(lastEnd); }
    const secs = Math.ceil(remaining / 1000);
    if(secs === lastSecond) return;
    lastSecond = secs;
    paintNewsBoard(hero, remaining, fmt);
  };
  const refresh = async ()=>{
    if(!current() || !isVisible() || busy) return;
    busy = true;
    const sent = Date.now();
    const r = await api(NEWS_COUNTDOWN_PATH, {signal:control.signal,quiet:true});
    busy = false;
    if(!current()) return;
    if(!r.ok){
      // No connection: the countdown this device last saw keeps counting (its end time is fixed).
      if(!snapshot){ const kept = lget('newsCountdown'); if(kept?.countdown) snapshot = parseNewsSnapshot({...kept, serverNow:new Date().toISOString()}, Date.now()); tick(); }
      return;
    }
    snapshot = parseNewsSnapshot(r.data, (sent + Date.now()) / 2) || snapshot;
    try{ lset('newsCountdown', {countdown:r.data.countdown ?? null, canManage:false, serverNow:r.data.serverNow}); }catch(_){}
    tick();
  };
  page.querySelector('#newsBack').onclick = back;
  page.querySelectorAll('[data-news-ask]').forEach(b=>b.onclick = ()=>askRicoAboutUpdate(b.dataset.newsAsk));
  page.addEventListener('keydown',e=>{ if(e.key === 'Escape'){ e.preventDefault(); back(); } });
  document.addEventListener('visibilitychange',()=>{ tick(); refresh(); },{signal:control.signal});
  const ticks = setInterval(tick,250), polls = setInterval(refresh,30000);
  stopNewsPage = ()=>{ control.abort(); clearInterval(ticks); clearInterval(polls); stopNewsPage = ()=>{}; };
  requestAnimationFrame(()=>{ if(current() && (document.activeElement === document.body || document.activeElement?.id === 'accountBtn')) page.querySelector('h1').focus({preventScroll:true}); });
  refresh();
}

/* Rico's card for the countdown: the person taps it, and only then it is set or stopped, on top of
   whatever is showing at that moment. */
function ricoCountdownCard(p, actions){
  const stop = p.stop === true;
  const fields = stop ? [[nw('cardNow'), p.currentEndsAt ? newsLongDate(p.currentEndsAt) : '']] : [[nw('cardEnds'), newsLongDate(p.endsAt)], ...(p.currentEndsAt ? [[nw('cardNow'), newsLongDate(p.currentEndsAt)]] : [])];
  return ricoCard(NAV_ICONS.history, nw('manage'), ricoFields(fields), actions(esc(nw(stop ? 'cardStop' : 'cardSet'))), p);
}
async function ricoCountdownApply(p){
  const now = await api(NEWS_COUNTDOWN_PATH, {quiet:true}), seen = now.ok ? parseNewsSnapshot(now.data, Date.now()) : null;
  if(!seen || !seen.canManage){ await showAlert(nw('unavailable')); return false; }
  const version = seen.item?.version ?? null;
  if(p.stop && !version){ await showAlert(nw('cardGone')); return false; }
  const res = await api(NEWS_COUNTDOWN_PATH, {method:'PUT', body:p.stop ? {action:'remove', expectedVersion:version} : {action:'set', expectedVersion:version, endsAt:p.endsAt}});
  if(!res.ok){ await showAlert(nw(res.status === 409 ? 'conflict' : res.status === 400 ? 'invalid' : 'unavailable')); return false; }
  p.doneLabel = nw('done');
  return true;
}

/* All write controls live in Admin. A server-issued version prevents one admin
   session from silently overwriting another's change. */
function renderCountdownAdminRow(){
  return `<button type="button" class="adh-row" data-admin-open="countdown">${adSquare('time')}<span class="adh-main"><b>${esc(nw('manage'))}</b><small>${esc(nw('summary'))}</small></span><i class="sheet-chevron" aria-hidden="true"></i></button>`;
}
/* Admin, Release countdown, made simple (2026-12-03): while one is running, the live board with Start over
   and Stop; then "How long should it run?" as quick picks, the end in plain words, and one button.
   An exact day and hour is told to Rico, who shows it on a card (Rozh, 2026-12-22). */
function renderCountdownAdmin(){
  return `<header class="page-heading admin-heading">${adminBack()}
    <div class="page-title-row"><h1>${esc(nw('manage'))}</h1></div><p class="ad-intro">${esc(nw('summary'))}</p></header>
    <section class="news-admin form-card" id="newsAdmin">
      <div class="news-admin-live" data-news-live hidden>
        <span class="news-admin-pill"><i aria-hidden="true"></i>${esc(nw('showing'))}</span>
        <div class="news-board news-board-mini">${newsBoard()}</div>
        <p class="news-admin-until" data-news-until></p>
        <div class="news-admin-more"><button type="button" class="btn btn-ghost" data-news-reset>${esc(nw('reset'))}</button>
          <button type="button" class="btn btn-ghost news-remove" data-news-remove>${esc(nw('remove'))}</button></div>
      </div>
      <p id="newsAdminStatus" class="news-admin-status" role="status">${esc(nw('loading'))}</p>
      <form hidden>
        <h2 class="news-admin-title" data-news-form-title>${esc(nw('formStart'))}</h2>
        <span class="news-admin-label" id="newsHowLong">${esc(nw('howLong'))}</span>
        <div class="news-admin-quick" role="group" aria-labelledby="newsHowLong">${[1, 3, 7, 14].map(d=>`<button type="button" class="chip" aria-pressed="false" data-news-days="${d}">${esc(nw('inDays')(d))}</button>`).join('')}</div>
        <input type="hidden" id="newsEnd">
        ${canOpen('assistant') ? `<p class="news-admin-rico"><span>${esc(nw('ricoSets'))}</span><button type="button" class="btn btn-ghost" data-news-rico>${RICO_MARK}<span>${esc(nw('askRico'))}</span></button></p>` : ''}
        <p class="news-admin-preview" data-news-preview>${esc(nw('pick'))}</p>
        <button type="submit" class="btn btn-primary news-admin-go" data-news-set disabled>${esc(nw('start'))}</button>
      </form>
      <button type="button" class="btn btn-ghost" data-news-retry hidden>${esc(t('retry'))}</button>
    </section>`;
}
// Baghdad uses UTC+03:00. The displayed format, unlike datetime-local's host timezone, stays in Iraq.
const newsBaghdadField = value => new Date(value + 3 * 3600000).toISOString().slice(0,16);
let stopCountdownAdmin = ()=>{};
function leaveCountdownAdmin(){ stopCountdownAdmin(); countdownAdminDraft = ''; }
let countdownAdminDraft = '';
function attachCountdownAdmin(slot){
  const root = slot.querySelector('#newsAdmin');
  if(!root || !isRozha()) return;
  const form = root.querySelector('form'), input = root.querySelector('#newsEnd');
  const retry = root.querySelector('[data-news-retry]'), set = root.querySelector('[data-news-set]');
  const reset = root.querySelector('[data-news-reset]'), remove = root.querySelector('[data-news-remove]');
  const status = root.querySelector('#newsAdminStatus'), live = root.querySelector('[data-news-live]');
  const until = root.querySelector('[data-news-until]'), preview = root.querySelector('[data-news-preview]');
  const formTitle = root.querySelector('[data-news-form-title]');
  const picks = [...root.querySelectorAll('[data-news-days]')];
  let snapshot = null, busy = false;
  const account = state.account, control = new AbortController(), fmt = newsFmt();
  const current = ()=> !control.signal.aborted && root.isConnected && state.account === account && state.view === 'admin' && state.adminPage === 'countdown';
  stopCountdownAdmin();
  const ticks = setInterval(()=>{ if(current() && snapshot?.item) paint(); }, 1000);
  stopCountdownAdmin = ()=>{ control.abort(); clearInterval(ticks); stopCountdownAdmin = ()=>{}; };
  // The chosen end, as a time (null when nothing is chosen yet, or the date is not a valid one).
  const chosen = ()=>{ const end = input.value ? Date.parse(input.value + ':00+03:00') : NaN; return Number.isFinite(end) ? end : null; };
  const paint = ()=>{
    const ms = snapshot?.item ? newsRemaining(snapshot.item, snapshot.offset) : 0;
    live.hidden = !(ms > 0);
    if(ms > 0){ paintNewsBoard(live, ms, fmt); until.textContent = nw('endsOn')(newsLongDate(snapshot.item.endsAt)); }
  };
  const showPreview = ()=>{
    const end = chosen();
    preview.textContent = end ? nw('endsOn')(newsLongDate(new Date(end).toISOString())) : nw('pick');
    preview.classList.toggle('set', !!end);
    set.disabled = busy || !end;
  };
  const controls = (message='')=>{
    const item = snapshot?.item, running = !!item && newsRemaining(item, snapshot.offset) > 0;
    paint();
    status.textContent = message || (running ? '' : item ? nw('ended') : nw('none'));
    status.hidden = !status.textContent;
    form.hidden = !snapshot?.canManage;
    retry.hidden = !!snapshot;
    formTitle.textContent = nw(running ? 'formChange' : 'formStart');
    set.textContent = nw(running ? 'replace' : 'start');
    reset.disabled = remove.disabled = input.disabled = busy;
    picks.forEach(b=>{ b.disabled = busy; });
    showPreview();
  };
  const choose = button=>{
    picks.forEach(b=>b.setAttribute('aria-pressed', String(b === button)));
    if(button){
      // On the hour, Baghdad time.
      const now = Date.now() + (snapshot?.offset || 0);
      input.value = newsBaghdadField(Math.ceil((now + Number(button.dataset.newsDays) * 86400000) / 3600000) * 3600000);
    }
    countdownAdminDraft = input.value;
    showPreview();
  };
  picks.forEach(b=>b.onclick = ()=>choose(b));
  if(countdownAdminDraft) input.value = countdownAdminDraft;
  root.querySelector('[data-news-rico]')?.addEventListener('click', ()=>{
    goView('assistant');
    if(rico.messages.length || rico.viewing) ricoNewChat();
    requestAnimationFrame(()=>{ const box = document.getElementById('ricoInput'); if(!box) return; box.value = nw('ricoStart') + ' '; box.dispatchEvent(new Event('input', {bubbles:true})); box.focus(); box.setSelectionRange(box.value.length, box.value.length); });
  });
  async function read(message=''){
    if(busy || !current()) return;
    busy = true;
    const sent = Date.now();
    const r = await api(NEWS_COUNTDOWN_PATH,{signal:control.signal,quiet:true});
    busy = false;
    if(!current()) return;
    snapshot = r.ok ? parseNewsSnapshot(r.data,(sent + Date.now()) / 2) : null;
    controls(snapshot ? message : nw('unavailable'));
  }
  async function save(action){
    if(busy || !current() || !snapshot?.canManage || !isRozha()) return;
    const expectedVersion = snapshot.item?.version ?? null;
    if(action !== 'set' && !expectedVersion) return;
    const body = {action,expectedVersion};
    if(action === 'set'){
      const end = chosen(), difference = end - (Date.now() + snapshot.offset);
      if(!end || difference <= 0 || difference > NEWS_COUNTDOWN_MAX_MS){ controls(nw('invalid')); return; }
      body.endsAt = new Date(end).toISOString();
    }
    if(action === 'remove' && !(await showConfirm(esc(nw('removeAsk')),{okLabel:nw('remove')}))) return;
    if(!current() || busy || (snapshot.item?.version ?? null) !== expectedVersion) return;
    busy = true; controls();
    const sent = Date.now();
    // Once dispatched a write may complete even after navigation; do not auto-retry it.
    const r = await api(NEWS_COUNTDOWN_PATH,{method:'PUT',body});
    busy = false;
    if(!current()) return;
    if(!r.ok){
      if(r.status === 409){ controls(nw('conflict')); await read(nw('conflict')); return; }
      if(r.status === 400){ controls(nw('invalid')); return; }
      await read(nw('unavailable')); return;
    }
    snapshot = parseNewsSnapshot(r.data,(sent + Date.now()) / 2);
    if(!snapshot){ await read(nw('unavailable')); return; }
    countdownAdminDraft = input.value = '';
    choose(null);
    controls(nw('done'));
  }
  form.onsubmit = e=>{ e.preventDefault(); save('set'); };
  reset.onclick = ()=>save('reset');
  remove.onclick = ()=>save('remove');
  retry.onclick = ()=>read();
  read();
}
