// Ricotta Helper in Kurdish and Arabic. The bot's own English sentences are written once in telegram.ts;
// here each one (and each button) is given in Kurdish and Arabic. A line is matched whole: first the
// exact sentences, then the ones with names or numbers in them (kept as they are). A line with no match
// stays English, so nothing is ever lost.
export type Lang = "en" | "ku" | "ar";
export const LANGS: Lang[] = ["en", "ku", "ar"];
export const LANG_NAMES: Record<Lang, string> = { en: "English", ku: "کوردی", ar: "العربية" };

type Row = [string | RegExp, string, string];

/* Buttons and whole messages, word for word. */
const EXACT: Row[] = [
  ["New receipt", "وەسڵی نوێ", "إيصال جديد"],
  ["New transfer", "گواستنەوەی نوێ", "تحويل جديد"],
  ["Rico on the Mac", "ریکۆ لەسەر ماک", "ريكو على الماك"],
  ["What is Rico doing?", "ریکۆ چی دەکات؟", "ماذا يفعل ريكو؟"],
  ["Start Rico", "ریکۆ دەستپێبکە", "شغّل ريكو"],
  ["Practice mode", "دۆخی تاقیکردنەوە", "وضع التجربة"],
  ["Stop Rico", "ریکۆ ڕابگرە", "أوقف ريكو"],
  ["Live screenshot", "وێنەی ڕاستەوخۆی شاشە", "لقطة شاشة مباشرة"],
  ["Refresh", "نوێکردنەوە", "تحديث"],
  ["What is he doing?", "چی دەکات؟", "ماذا يفعل؟"],
  ["Real (saves receipts)", "ڕاستەقینە (وەسڵ پاشەکەوت دەکات)", "حقيقي (يحفظ الإيصالات)"],
  ["Practice (nothing is saved)", "تاقیکردنەوە (هیچ پاشەکەوت ناکرێت)", "تجربة (لا يُحفظ شيء)"],
  ["‹ Back", "‹ گەڕانەوە", "‹ رجوع"],
  ["All items", "هەموو کاڵاکان", "كل المواد"],
  ["IQD", "دینار", "دينار"],
  ["USD $", "دۆلار $", "دولار $"],
  ["No delivery", "بێ گەیاندن", "بدون توصيل"],
  ["Add item", "کاڵا زیاد بکە", "أضف مادة"],
  ["Send to Rico", "بنێرە بۆ ریکۆ", "أرسل إلى ريكو"],
  ["Remove last item", "دوایین کاڵا لابە", "احذف آخر مادة"],
  ["Cancel", "هەڵوەشاندنەوە", "إلغاء"],
  ["Undo last", "دوایین گەڕاندنەوە", "تراجع عن الأخير"],
  ["Approve and save", "پەسەندکردن و پاشەکەوت", "موافقة وحفظ"],
  ["Yes, approve and save", "بەڵێ، پەسەند و پاشەکەوت بکە", "نعم، وافق واحفظ"],
  ["Cancel receipt", "هەڵوەشاندنەوەی وەسڵ", "إلغاء الإيصال"],
  ["They're right, send", "ڕاستن، بینێرە", "صحيحة، أرسل"],
  ["Cancel transfer", "هەڵوەشاندنەوەی گواستنەوە", "إلغاء التحويل"],
  ["Approve and move", "پەسەندکردن و گواستنەوە", "موافقة ونقل"],
  ["Yes, approve and move", "بەڵێ، پەسەند بکە و بیگوازەوە", "نعم، وافق وانقل"],
  ["Yes, for yesterday", "بەڵێ، بۆ دوێنێ", "نعم، لأمس"],
  ["No", "نەخێر", "لا"],
  ["Record for yesterday: off", "تۆمار بۆ دوێنێ: کوژاوە", "تسجيل لأمس: متوقف"],
  ["Record for yesterday: ON (turn off)", "تۆمار بۆ دوێنێ: هەڵکراوە (بیکوژێنەوە)", "تسجيل لأمس: مفعّل (أوقفه)"],
  ["This bot is private.", "ئەم بۆتە تایبەتە.", "هذا البوت خاص."],
  ["This link has expired. Open Settings in Ricotta Orders and tap Connect Telegram again.", "ئەم بەستەرە بەسەرچووە. ڕێکخستنەکان لە ریکۆتا ئۆردەرز بکەرەوە و دیسان پەیوەستکردنی تێلێگرام دابگرە.", "انتهت صلاحية هذا الرابط. افتح الإعدادات في ريكوتا أوردرز واضغط ربط تيليغرام مجددًا."],
  ["Hi, I'm Rico. This chat is now linked to Ricotta Orders.", "سڵاو، من ریکۆم. ئەم چاتە ئێستا بە ریکۆتا ئۆردەرزەوە بەستراوە.", "مرحبًا، أنا ريكو. هذه المحادثة مرتبطة الآن بريكوتا أوردرز."],
  ["I'll send you each receipt to approve, and tell you when it's saved. You can also make a receipt here.", "هەر وەسڵێک بۆت دەنێرم بۆ پەسەندکردن، و کاتێک پاشەکەوت کرا پێت دەڵێم. دەتوانیت لێرەش وەسڵ دروست بکەیت.", "سأرسل لك كل إيصال للموافقة عليه، وأخبرك عند حفظه. يمكنك أيضًا إنشاء إيصال هنا."],
  ["Stopped. Nothing was sent.", "ڕاگیرا. هیچ نەنێردرا.", "توقف. لم يُرسل شيء."],
  ["Tap New receipt to make one.", "وەسڵی نوێ دابگرە بۆ دروستکردنی یەکێک.", "اضغط إيصال جديد لإنشاء واحد."],
  ["Which one?", "کامیان؟", "أيّها؟"],
  ["Which item?", "کام کاڵا؟", "أي مادة؟"],
  ["Which supplier?", "کام دابینکەر؟", "أي مورّد؟"],
  ["All items, A to Z:", "هەموو کاڵاکان، بە ڕیزی پیت:", "كل المواد، أبجديًا:"],
  ["Usually from this supplier:", "بەزۆری لەم دابینکەرەوە:", "عادةً من هذا المورّد:"],
  ["Numbers only, please. What is the invoice number?", "تەنها ژمارە تکایە. ژمارەی پسوولە چەندە؟", "أرقام فقط من فضلك. ما رقم الفاتورة؟"],
  ["Type the rate as a number, for example 1500 or 1678.571.", "نرخی دۆلار وەک ژمارە بنووسە، بۆ نموونە 1500 یان 1678.571.", "اكتب سعر الصرف رقمًا، مثل 1500 أو 1678.571."],
  ["Type the delivery fee as a whole number, or 0 for none.", "کرێی گەیاندن وەک ژمارەیەکی تەواو بنووسە، یان 0 بۆ هیچ.", "اكتب أجرة التوصيل رقمًا صحيحًا، أو 0 إن لم توجد."],
  ["No delivery.", "بێ گەیاندن.", "بدون توصيل."],
  ["Type the quantity as a number, for example 4 or 2.5.", "بڕەکە وەک ژمارە بنووسە، بۆ نموونە 4 یان 2.5.", "اكتب الكمية رقمًا، مثل 4 أو 2.5."],
  ["Use the buttons above, or send /cancel to stop.", "دوگمەکانی سەرەوە بەکاربهێنە، یان /cancel بنێرە بۆ ڕاگرتن.", "استخدم الأزرار في الأعلى، أو أرسل ‎/cancel للإيقاف."],
  ["Use the buttons above, or type cancel.", "دوگمەکانی سەرەوە بەکاربهێنە، یان cancel بنووسە.", "استخدم الأزرار في الأعلى، أو اكتب cancel."],
  ["That receipt is no longer here.", "ئەو وەسڵە ئیتر لێرە نییە.", "هذا الإيصال لم يعد هنا."],
  ["This receipt was updated. Open the latest photo or check it in Orders.", "ئەم وەسڵە نوێکرایەوە. دوایین وێنە بکەرەوە یان لە ئۆردەرز بیپشکنە.", "تم تحديث هذا الإيصال. افتح أحدث صورة أو تحقق منه في أوردرز."],
  ["Too late: Rico already saved it.", "درەنگە: ریکۆ پێشتر پاشەکەوتی کرد.", "فات الأوان: حفظه ريكو بالفعل."],
  ["This receipt isn't waiting for approval any more.", "ئەم وەسڵە ئیتر چاوەڕێی پەسەندکردن نییە.", "هذا الإيصال لم يعد بانتظار الموافقة."],
  ["That didn't work. Try in the app.", "سەرکەوتوو نەبوو. لە ئەپەکەدا هەوڵ بدە.", "لم ينجح ذلك. جرّب في التطبيق."],
  ["Cancelled. Rico discards it; nothing was saved.", "هەڵوەشێنرایەوە. ریکۆ فڕێی دەدات؛ هیچ پاشەکەوت نەکرا.", "أُلغي. يتجاهله ريكو؛ لم يُحفظ شيء."],
  ["That receipt was finished or stopped. Tap New receipt to make one.", "ئەو وەسڵە تەواو بوو یان ڕاگیرا. وەسڵی نوێ دابگرە بۆ دروستکردنی یەکێک.", "انتهى هذا الإيصال أو توقف. اضغط إيصال جديد لإنشاء واحد."],
  ["USD. $1 = how many IQD?", "دۆلار. $1 = چەند دینار؟", "دولار. ‎$1 = كم دينارًا؟"],
  ["IQD. Delivery fee? Type it, or tap No delivery.", "دینار. کرێی گەیاندن؟ بینووسە، یان بێ گەیاندن دابگرە.", "دينار. أجرة التوصيل؟ اكتبها، أو اضغط بدون توصيل."],
  ["This receipt was already sent, so it can't be sent again from here.", "ئەم وەسڵە پێشتر نێردراوە، بۆیە لێرەوە دووبارە نانێردرێتەوە.", "أُرسل هذا الإيصال سابقًا، فلا يمكن إرساله مرة أخرى من هنا."],
  ["That didn't save. Try again in a moment.", "پاشەکەوت نەبوو. دوای کەمێک دووبارە هەوڵ بدە.", "لم يُحفظ. حاول مجددًا بعد قليل."],
  ["Check these first:", "سەرەتا ئەمانە بپشکنە:", "تحقق من هذه أولًا:"],
  ["This invoice from this supplier was already sent.", "ئەم پسوولەیە لەم دابینکەرەوە پێشتر نێردراوە.", "هذه الفاتورة من هذا المورّد أُرسلت سابقًا."],
  ["Which mode?", "کام دۆخ؟", "أي وضع؟"],
  ["Rico is off. The Mac is on, so you can start him.", "ریکۆ کوژاوەیە. ماکەکە هەڵکراوە، بۆیە دەتوانیت دەستی پێبکەیت.", "ريكو متوقف. الماك يعمل، فيمكنك تشغيله."],
  ["The Mac is off, or Rico's launcher isn't set up on it.", "ماکەکە کوژاوەیە، یان دەستپێکەری ریکۆ لەسەری ڕێکنەخراوە.", "الماك مطفأ، أو مشغّل ريكو غير مُعدّ عليه."],
  ["Rico is off. The Mac is on.", "ریکۆ کوژاوەیە. ماکەکە هەڵکراوە.", "ريكو متوقف. الماك يعمل."],
  ["Rico is off, and the Mac looks off too.", "ریکۆ کوژاوەیە، و ماکەکەش کوژاوە دیارە.", "ريكو متوقف، ويبدو الماك مطفأً أيضًا."],
  ["Rico is on but stopped in Settings, so he takes no receipts.", "ریکۆ هەڵکراوە بەڵام لە ڕێکخستنەکان ڕاگیراوە، بۆیە هیچ وەسڵێک وەرناگرێت.", "ريكو يعمل لكنه موقوف في الإعدادات، فلا يأخذ إيصالات."],
  ["Only Rozh can start or stop Rico.", "تەنها ڕۆژ دەتوانێت ریکۆ دەستپێبکات یان ڕایبگرێت.", "روژ وحدها يمكنها تشغيل ريكو أو إيقافه."],
  ["The Mac is off, or Rico's launcher isn't set up on it, so Rico can't be started from here.", "ماکەکە کوژاوەیە، یان دەستپێکەری ریکۆ لەسەری ڕێکنەخراوە، بۆیە لێرەوە دەست پێناکرێت.", "الماك مطفأ، أو مشغّل ريكو غير مُعدّ عليه، فلا يمكن تشغيله من هنا."],
  ["Stopping Rico on the Mac...", "ڕاگرتنی ریکۆ لەسەر ماک...", "إيقاف ريكو على الماك..."],
  ["Rico is off, so there is nothing to see. Start him first.", "ریکۆ کوژاوەیە، بۆیە هیچ نییە بیبینیت. سەرەتا دەستی پێبکە.", "ريكو متوقف، فلا يوجد ما يُرى. شغّله أولًا."],
  ["Taking a screenshot of Rico's screen...", "وێنەگرتنی شاشەی ریکۆ...", "التقاط صورة لشاشة ريكو..."],
  ["Rico's screen right now", "شاشەی ریکۆ ئێستا", "شاشة ريكو الآن"],
  ["Nothing waiting, and nothing saved today yet.", "هیچ چاوەڕێ ناکات، و ئەمڕۆ هێشتا هیچ پاشەکەوت نەکراوە.", "لا شيء بالانتظار، ولم يُحفظ شيء اليوم بعد."],
  ["Transfers aren't turned on for this account.", "گواستنەوە بۆ ئەم هەژمارە هەڵنەکراوە.", "التحويلات غير مفعّلة لهذا الحساب."],
  ["Rico hasn't read the stock from Ricotta Restaurant yet. Start Rico on the Mac first.", "ریکۆ هێشتا کۆگای ریکۆتا ڕێستۆرانتی نەخوێندووەتەوە. سەرەتا ریکۆ لەسەر ماک دەستپێبکە.", "لم يقرأ ريكو المخزون من ريكوتا ريستورانت بعد. شغّل ريكو على الماك أولًا."],
  ["New transfer. From which storage?", "گواستنەوەی نوێ. لە کام کۆگاوە؟", "تحويل جديد. من أي مخزن؟"],
  ["No items yet.", "هێشتا هیچ کاڵایەک نییە.", "لا مواد بعد."],
  ["Nothing found. Try other letters.", "هیچ نەدۆزرایەوە. پیتی تر تاقی بکەرەوە.", "لم يُعثر على شيء. جرّب أحرفًا أخرى."],
  ["Type the amount as a number, for example 3 or 2.5.", "بڕەکە وەک ژمارە بنووسە، بۆ نموونە 3 یان 2.5.", "اكتب الكمية رقمًا، مثل 3 أو 2.5."],
  ["That transfer was finished or stopped. Tap New transfer to make one.", "ئەو گواستنەوەیە تەواو بوو یان ڕاگیرا. گواستنەوەی نوێ دابگرە بۆ دروستکردنی یەکێک.", "انتهى هذا التحويل أو توقف. اضغط تحويل جديد لإنشاء واحد."],
  ["This transfer was already sent, so it can't be sent again from here.", "ئەم گواستنەوەیە پێشتر نێردراوە، بۆیە لێرەوە دووبارە نانێردرێتەوە.", "أُرسل هذا التحويل سابقًا، فلا يمكن إرساله مرة أخرى من هنا."],
  ["That transfer is no longer here.", "ئەو گواستنەوەیە ئیتر لێرە نییە.", "هذا التحويل لم يعد هنا."],
  ["This transfer was updated. Open the latest photo or check it in Orders.", "ئەم گواستنەوەیە نوێکرایەوە. دوایین وێنە بکەرەوە یان لە ئۆردەرز بیپشکنە.", "تم تحديث هذا التحويل. افتح أحدث صورة أو تحقق منه في أوردرز."],
  ["Too late: Rico already moved it.", "درەنگە: ریکۆ پێشتر گواستیەوە.", "فات الأوان: نقله ريكو بالفعل."],
  ["This transfer isn't waiting for approval any more.", "ئەم گواستنەوەیە ئیتر چاوەڕێی پەسەندکردن نییە.", "هذا التحويل لم يعد بانتظار الموافقة."],
  ["Cancelled. Rico clears it; nothing was moved.", "هەڵوەشێنرایەوە. ریکۆ پاکی دەکاتەوە؛ هیچ نەگوازرایەوە.", "أُلغي. يمسحه ريكو؛ لم يُنقل شيء."],
  ["Rico filled this in Ricotta Restaurant. Nothing is saved yet.", "ریکۆ ئەمەی لە ریکۆتا ڕێستۆرانت پڕکردەوە. هێشتا هیچ پاشەکەوت نەکراوە.", "عبّأ ريكو هذا في ريكوتا ريستورانت. لم يُحفظ شيء بعد."],
  ["Rico filled in this transfer in Ricotta Restaurant. Nothing has moved yet.", "ریکۆ ئەم گواستنەوەیەی لە ریکۆتا ڕێستۆرانت پڕکردەوە. هێشتا هیچ نەگوازراوەتەوە.", "عبّأ ريكو هذا التحويل في ريكوتا ريستورانت. لم يُنقل شيء بعد."],
  ["Rico stopped.", "ریکۆ ڕاوەستا.", "توقف ريكو."],
  ["Rico stopped the transfer.", "ریکۆ گواستنەوەکەی ڕاگرت.", "أوقف ريكو التحويل."],
  ["Received · sent to finance", "وەرگیرا · نێردرا بۆ دارایی", "استُلم · أُرسل إلى المالية"],
  ["Recorded for yesterday", "بۆ دوێنێ تۆمارکرا", "سُجّل لأمس"],
  ["<b>Recorded for yesterday</b>", "<b>بۆ دوێنێ تۆمارکرا</b>", "<b>سُجّل لأمس</b>"],
  ["<b>Lately</b>", "<b>ئەم دواییە</b>", "<b>مؤخرًا</b>"],
  ["Checked in Ricotta Restaurant's stock record: every item moved once, in exactly these amounts.", "لە تۆماری کۆگای ریکۆتا ڕێستۆرانت پشکنرا: هەموو کاڵایەک یەک جار، بە هەمان بڕ گوازرایەوە.", "تم التحقق في سجل مخزون ريكوتا ريستورانت: نُقلت كل مادة مرة واحدة، بهذه الكميات تمامًا."],
  ["Rico couldn't confirm it in the stock record: please check Recent transfers.", "ریکۆ نەیتوانی لە تۆماری کۆگادا دڵنیای بکاتەوە: تکایە Recent transfers بپشکنە.", "لم يتمكن ريكو من تأكيده في سجل المخزون: يرجى التحقق من Recent transfers."],
  ["Everything was confirmed in Ricotta Restaurant's record.", "هەموو شتێک لە تۆماری ریکۆتا ڕێستۆرانت دڵنیاکرایەوە.", "تم تأكيد كل شيء في سجل ريكوتا ريستورانت."],
  ["Check these:", "ئەمانە بپشکنە:", "تحقق من هذه:"],
  ["<b>Today with Rico</b>", "<b>ئەمڕۆ لەگەڵ ریکۆ</b>", "<b>اليوم مع ريكو</b>"],
  ["<b>Type any of these</b> (or tap the buttons):", "<b>هەر یەکێک لەمانە بنووسە</b> (یان دوگمەکان دابگرە):", "<b>اكتب أيًّا من هذه</b> (أو اضغط الأزرار):"],
  ["• <b>rico on</b>: start Rico (I ask which mode)", "• <b>rico on</b>: ریکۆ دەستپێبکە (دەپرسم کام دۆخ)", "• <b>rico on</b>: شغّل ريكو (أسأل عن الوضع)"],
  ["• <b>practice</b>: start Rico in practice mode, nothing is saved", "• <b>practice</b>: ریکۆ لە دۆخی تاقیکردنەوە، هیچ پاشەکەوت ناکرێت", "• <b>practice</b>: شغّل ريكو في وضع التجربة، لا يُحفظ شيء"],
  ["• <b>rico off</b>: stop Rico", "• <b>rico off</b>: ریکۆ ڕابگرە", "• <b>rico off</b>: أوقف ريكو"],
  ["• <b>status</b>: what Rico is doing right now", "• <b>status</b>: ریکۆ ئێستا چی دەکات", "• <b>status</b>: ماذا يفعل ريكو الآن"],
  ["• <b>screenshot</b>: a live picture of Rico's screen", "• <b>screenshot</b>: وێنەیەکی ڕاستەوخۆی شاشەی ریکۆ", "• <b>screenshot</b>: صورة مباشرة لشاشة ريكو"],
  ["• <b>receipts</b>: what is waiting for you and what was saved today", "• <b>receipts</b>: چی چاوەڕێتە و ئەمڕۆ چی پاشەکەوت کرا", "• <b>receipts</b>: ما ينتظرك وما حُفظ اليوم"],
  ["• <b>cancel</b>: stop the receipt you are making", "• <b>cancel</b>: ئەو وەسڵەی دروستی دەکەیت ڕابگرە", "• <b>cancel</b>: أوقف الإيصال الذي تنشئه"],
  ["• <b>/language</b>: English, Kurdish or Arabic", "• <b>/language</b>: ئینگلیزی، کوردی یان عەرەبی", "• <b>/language</b>: الإنجليزية أو الكردية أو العربية"],
  ["New receipt. Which supplier? Pick one, or type a few letters to search.", "وەسڵی نوێ. کام دابینکەر؟ یەکێک هەڵبژێرە، یان چەند پیتێک بنووسە بۆ گەڕان.", "إيصال جديد. أي مورّد؟ اختر واحدًا، أو اكتب بعض الأحرف للبحث."],
  ["Send /cancel to stop at any time.", "هەر کاتێک /cancel بنێرە بۆ ڕاگرتن.", "أرسل ‎/cancel للإيقاف في أي وقت."],
  ["Which language should I use?", "کام زمان بەکاربهێنم؟", "بأي لغة أتحدث؟"],
  ["Done. I'll talk to you in English.", "باشە. بە ئینگلیزی قسەت لەگەڵ دەکەم.", "تم. سأتحدث إليك بالإنجليزية."],
  ["Done. I'll talk to you in Kurdish.", "باشە. بە کوردی قسەت لەگەڵ دەکەم.", "تم. سأتحدث إليك بالكردية."],
  ["Done. I'll talk to you in Arabic.", "باشە. بە عەرەبی قسەت لەگەڵ دەکەم.", "تم. سأتحدث إليك بالعربية."],
];

/* Sentences with names, numbers or invoice numbers in them: the parts in brackets stay as they are. */
const PATTERNS: Row[] = [
  [/^I didn't get that\. (.*)$/, "تێنەگەیشتم. $1", "لم أفهم ذلك. $1"],
  [/^You can type: new receipt, rico on, practice, rico off, status, screenshot, receipts\.$/, "دەتوانیت بنووسیت: new receipt، rico on، practice، rico off، status، screenshot، receipts.", "يمكنك كتابة: new receipt، rico on، practice، rico off، status، screenshot، receipts."],
  [/^• <b>new receipt<\/b>: start one\. Add the supplier to skip a step: <i>(.+)<\/i>$/, "• <b>new receipt</b>: یەکێک دەستپێبکە. دابینکەرەکە زیاد بکە بۆ تێپەڕاندنی هەنگاوێک: <i>$1</i>", "• <b>new receipt</b>: ابدأ إيصالًا. أضف المورّد لتختصر خطوة: <i>$1</i>"],
  [/^Rico is already on( in practice mode)?\.$/, "ریکۆ پێشتر هەڵکراوە$1.", "ريكو يعمل بالفعل$1."],
  [/^Waiting for you: (.+)$/, "چاوەڕێتە: $1", "بانتظارك: $1"],
  [/^<b>With Rico \((\d+)\)<\/b>$/, "<b>لای ریکۆ ($1)</b>", "<b>مع ريكو ($1)</b>"],
  [/^<b>Stopped \((\d+)\)<\/b>, see the app$/, "<b>ڕاگیراو ($1)</b>، ئەپەکە ببینە", "<b>متوقف ($1)</b>، راجع التطبيق"],
  [/^<b>Saved today \((\d+)\)<\/b>$/, "<b>ئەمڕۆ پاشەکەوتکراو ($1)</b>", "<b>حُفظ اليوم ($1)</b>"],
  [/^Next › \((\d+)\/(\d+)\)$/, "دواتر › ($1/$2)", "التالي › ($1/$2)"],
  [/^Now the items\. Usually from (.+), or tap All items\. You can also type a few letters\.$/, "ئێستا کاڵاکان. بەزۆری لە $1، یان هەموو کاڵاکان دابگرە. دەتوانیت چەند پیتێکیش بنووسیت.", "الآن المواد. عادةً من $1، أو اضغط كل المواد. يمكنك أيضًا كتابة بعض الأحرف."],
  [/^Item (\d+)\. Usually from (.+), or tap All items\. You can also type a few letters\.$/, "کاڵای $1. بەزۆری لە $2، یان هەموو کاڵاکان دابگرە. دەتوانیت چەند پیتێکیش بنووسیت.", "المادة $1. عادةً من $2، أو اضغط كل المواد. يمكنك أيضًا كتابة بعض الأحرف."],
  [/^Now the items\. Pick one, or type a few letters to search\.$/, "ئێستا کاڵاکان. یەکێک هەڵبژێرە، یان چەند پیتێک بنووسە بۆ گەڕان.", "الآن المواد. اختر واحدة، أو اكتب بعض الأحرف للبحث."],
  [/^Item (\d+)\. Pick one, or type a few letters to search\.$/, "کاڵای $1. یەکێک هەڵبژێرە، یان چەند پیتێک بنووسە بۆ گەڕان.", "المادة $1. اختر واحدة، أو اكتب بعض الأحرف للبحث."],
  [/^Nothing matches "(.+)"\. Try other letters\.$/, "هیچ شتێک لەگەڵ \"$1\" ناگونجێت. پیتی تر تاقی بکەرەوە.", "لا شيء يطابق \"$1\". جرّب أحرفًا أخرى."],
  [/^Invoice <b>(.+)<\/b>\. Which currency\?$/, "پسوولە <b>$1</b>. کام دراو؟", "الفاتورة <b>$1</b>. أي عملة؟"],
  [/^Delivery ([\d,.]+)\.$/, "گەیاندن $1.", "التوصيل $1."],
  [/^Unit cost for one (.+), in (dollars|IQD)\? \(Commas are fine, and a dot for decimals: 1,250\.5\)$/, "نرخی یەک $1، بە $2؟ (کۆما ئاساییە، و خاڵ بۆ کەرت: 1,250.5)", "سعر الوحدة لواحد $1، بـ$2؟ (الفواصل مقبولة، والنقطة للكسور: 1,250.5)"],
  [/^Type the unit cost as a number( of dollars)?, for example 12,500 or 1,250\.5\.$/, "نرخی یەکە وەک ژمارە بنووسە، بۆ نموونە 12,500 یان 1,250.5.", "اكتب سعر الوحدة رقمًا، مثل 12,500 أو 1,250.5."],
  [/^<b>(.+)<\/b>\. What is the invoice number\?$/, "<b>$1</b>. ژمارەی پسوولە چەندە؟", "<b>$1</b>. ما رقم الفاتورة؟"],
  [/^<b>(.+)<\/b>\. Which unit\?$/, "<b>$1</b>. کام یەکە؟", "<b>$1</b>. أي وحدة؟"],
  [/^How many (.+)\?$/, "چەند $1؟", "كم $1؟"],
  [/^Are you sure\? (.+)$/, "دڵنیایت؟ $1", "هل أنت متأكد؟ $1"],
  [/^Approved\. Rico is saving (.+) now\.$/, "پەسەندکرا. ریکۆ ئێستا $1 پاشەکەوت دەکات.", "تمت الموافقة. يحفظ ريكو $1 الآن."],
  [/^That can't be sent yet(.*)\.$/, "هێشتا ناتوانرێت بنێردرێت$1.", "لا يمكن إرساله بعد$1."],
  [/^Sent to Rico: (.+)\. I'll send you the photo to check\.$/, "نێردرا بۆ ریکۆ: $1. وێنەکەت بۆ دەنێرم بۆ پشکنین.", "أُرسل إلى ريكو: $1. سأرسل لك الصورة للتحقق."],
  [/^Rico is on( in practice mode \(nothing is saved\))?(, signed in to Ricotta Restaurant)?\.$/, "ریکۆ هەڵکراوە$1$2.", "ريكو يعمل$1$2."],
  [/^Rico is on( in practice mode)?(, signed in to Ricotta Restaurant|, not signed in yet)\.(.*)$/, "ریکۆ هەڵکراوە$1$2.$3", "ريكو يعمل$1$2.$3"],
  [/^Working on (.+) \((.+)\):$/, "کار لەسەر $1 دەکات ($2):", "يعمل على $1 ($2):"],
  [/^(\d+) receipt\(s\) waiting for him\.$/, "$1 وەسڵ چاوەڕێی ئەون.", "$1 إيصال بانتظاره."],
  [/^Starting Rico( in practice mode \(nothing is saved\))? on the Mac\.\.\. I'll tell you when he's ready\.$/, "ریکۆ لەسەر ماک دەستپێدەکات$1... کاتێک ئامادە بوو پێت دەڵێم.", "تشغيل ريكو على الماك$1... سأخبرك عندما يجهز."],
  [/^Rico is stopped \(Settings\)\. (\d+) receipt\(s\) waiting\.$/, "ریکۆ ڕاگیراوە (ڕێکخستنەکان). $1 وەسڵ چاوەڕێن.", "ريكو موقوف (الإعدادات). $1 إيصال بالانتظار."],
  [/^Your Mac is off, so Rico can't work\. (\d+) receipt\(s\) waiting; he'll do them as soon as the Mac and Rico are on\.$/, "ماکەکەت کوژاوەیە، بۆیە ریکۆ ناتوانێت کار بکات. $1 وەسڵ چاوەڕێن؛ هەر کە ماک و ریکۆ هەڵکران دەیانکات.", "الماك مطفأ، فلا يستطيع ريكو العمل. $1 إيصال بالانتظار؛ سينجزها فور تشغيل الماك وريكو."],
  [/^Saved in Invoices, <b>(.+)<\/b> tab \(look for invoice #(.+)\)\.$/, "لە Invoices پاشەکەوتکرا، تابی <b>$1</b> (بۆ پسوولەی #$2 بگەڕێ).", "حُفظ في Invoices، تبويب <b>$1</b> (ابحث عن الفاتورة #$2)."],
  [/^Saved, and confirmed in Ricotta Restaurant's stock record, but Rico couldn't find invoice #(.+) in Invoices\. Please look for it there \(Purchases, or the supplier's own tab\)\.$/, "پاشەکەوتکرا و لە تۆماری کۆگای ریکۆتا ڕێستۆرانت دڵنیاکرایەوە، بەڵام ریکۆ پسوولەی #$1ی لە Invoices نەدۆزییەوە. تکایە لەوێ بۆی بگەڕێ (Purchases، یان تابی دابینکەرەکە).", "حُفظ وتأكد في سجل مخزون ريكوتا ريستورانت، لكن ريكو لم يجد الفاتورة #$1 في Invoices. يرجى البحث عنها هناك (Purchases، أو تبويب المورّد)."],
  [/^Practice run: this is what Rico filled in\. Nothing was saved\.$/, "تاقیکردنەوە: ئەمە ئەوەیە کە ریکۆ پڕی کردەوە. هیچ پاشەکەوت نەکرا.", "تجربة: هذا ما عبّأه ريكو. لم يُحفظ شيء."],
  [/^Practice run: this is the transfer Rico filled in\. Nothing was moved\.$/, "تاقیکردنەوە: ئەمە ئەو گواستنەوەیەیە کە ریکۆ پڕی کردەوە. هیچ نەگوازرایەوە.", "تجربة: هذا التحويل الذي عبّأه ريكو. لم يُنقل شيء."],
  [/^Item (\d+) from <b>(.+)<\/b>\. Pick one, or type a few letters to search\.$/, "کاڵای $1 لە <b>$2</b>. یەکێک هەڵبژێرە، یان چەند پیتێک بنووسە بۆ گەڕان.", "المادة $1 من <b>$2</b>. اختر واحدة، أو اكتب بعض الأحرف للبحث."],
  [/^From <b>(.+)<\/b>\. To which storage\?$/, "لە <b>$1</b>. بۆ کام کۆگا؟", "من <b>$1</b>. إلى أي مخزن؟"],
  [/^<b>(.+)<\/b>: (.+) in (.+)\. Which unit\?$/, "<b>$1</b>: $2 لە $3. کام یەکە؟", "<b>$1</b>: $2 في $3. أي وحدة؟"],
  [/^Only (.+) is in (.+)\. Type a smaller amount\.$/, "تەنها $1 لە $2 هەیە. بڕێکی کەمتر بنووسە.", "يوجد فقط $1 في $2. اكتب كمية أقل."],
  [/^(\d+) item\(s\)\.$/, "$1 کاڵا.", "$1 مادة."],
  [/^Record this transfer for yesterday \((.+)\)\? It will count on that day in reports\.$/, "ئەم گواستنەوەیە بۆ دوێنێ ($1) تۆمار بکەم؟ لە ڕاپۆرتەکاندا لەو ڕۆژە دەژمێردرێت.", "أسجّل هذا التحويل لأمس ($1)؟ سيُحتسب في ذلك اليوم في التقارير."],
  [/^Approved\. Rico checks the stock again and moves (.+) now\.$/, "پەسەندکرا. ریکۆ دیسان کۆگاکە دەپشکنێت و ئێستا $1 دەگوازێتەوە.", "تمت الموافقة. يتحقق ريكو من المخزون مجددًا وينقل $1 الآن."],
  [/^Moved( \(without a second approval\))?\. (.+)$/, "گوازرایەوە$1. $2", "نُقل$1. $2"],
  [/^(\d+) receipt\(s\) saved, IQD (.+)$/, "$1 وەسڵ پاشەکەوتکرا، $2 دینار", "حُفظ $1 إيصال، $2 دينار"],
  [/^(\d+) transfer\(s\) moved, (\d+) item\(s\)$/, "$1 گواستنەوە گوازرانەوە، $2 کاڵا", "نُقل $1 تحويل، $2 مادة"],
  [/^• Item (\d+) is the same item as item (\d+)$/, "• کاڵای $1 هەمان کاڵای $2یە", "• المادة $1 هي نفس المادة $2"],
  [/^• Item (\d+): price (up|down) (\d+)% \(last time (.+)\)$/, "• کاڵای $1: نرخ $2 $3% (جاری پێشوو $4)", "• المادة $1: السعر $2 $3% (المرة السابقة $4)"],
  [/^• A big receipt: IQD (.+)$/, "• وەسڵێکی گەورە: $1 دینار", "• إيصال كبير: $1 دينار"],
  [/^• The dollar rate is outside (.+) to (.+)$/, "• نرخی دۆلار لە دەرەوەی $1 بۆ $2یە", "• سعر الدولار خارج $1 إلى $2"],
];

const exact = new Map<string, Record<Lang, string>>(EXACT.map(([en, ku, ar]) => [en as string, { en: en as string, ku, ar }]));
/* One line in the chosen language: whole sentences first, then the ones with names in them. */
export function trLine(lang: Lang, line: string): string {
  if (lang === "en" || !line.trim()) return line;
  const hit = exact.get(line);
  if (hit) return hit[lang];
  for (const [re, ku, ar] of PATTERNS) {
    const m = line.match(re as RegExp);
    if (m) return (lang === "ku" ? ku : ar).replace(/\$(\d)/g, (_, i) => {
      const part = m[Number(i)] ?? "";
      // Small English bits inside a pattern ("in practice mode", "up") are said in the chosen language too.
      return SMALL[part]?.[lang] ?? part;
    });
  }
  return line;
}
const SMALL: Record<string, Record<Lang, string>> = {
  " in practice mode": { en: " in practice mode", ku: " لە دۆخی تاقیکردنەوە", ar: " في وضع التجربة" },
  " in practice mode (nothing is saved)": { en: "", ku: " لە دۆخی تاقیکردنەوە (هیچ پاشەکەوت ناکرێت)", ar: " في وضع التجربة (لا يُحفظ شيء)" },
  ", signed in to Ricotta Restaurant": { en: "", ku: "، چووەتە ناو ریکۆتا ڕێستۆرانت", ar: "، مسجّل الدخول في ريكوتا ريستورانت" },
  ", not signed in yet": { en: "", ku: "، هێشتا نەچووەتە ژوورەوە", ar: "، لم يسجّل الدخول بعد" },
  " Nothing to do right now.": { en: "", ku: " ئێستا هیچ کارێکی نییە.", ar: " لا شيء ليفعله الآن." },
  " (without a second approval)": { en: "", ku: " (بێ پەسەندکردنی دووەم)", ar: " (بدون موافقة ثانية)" },
  "dollars": { en: "dollars", ku: "دۆلار", ar: "الدولار" },
  "IQD": { en: "IQD", ku: "دینار", ar: "الدينار" },
  "up": { en: "up", ku: "بەرزبووەوە", ar: "ارتفع" },
  "down": { en: "down", ku: "دابەزی", ar: "انخفض" },
};
/* A whole message: line by line, so a message made of several sentences is all in one language. */
export function tr(lang: Lang, text: string): string {
  if (lang === "en") return text;
  return text.split("\n").map((l) => trLine(lang, l)).join("\n");
}

/* The command list Telegram shows under "/", in the chat's language. */
export const COMMANDS: Record<Lang, { command: string; description: string }[]> = {
  en: [
    { command: "new", description: "New receipt" }, { command: "transfer", description: "New transfer between storages" }, { command: "rico", description: "Start or stop Rico on the Mac" },
    { command: "status", description: "What Rico is doing" }, { command: "shot", description: "Live screenshot of Rico's screen" },
    { command: "receipts", description: "Receipts waiting and saved today" }, { command: "cancel", description: "Stop the receipt being made" },
    { command: "language", description: "English, Kurdish or Arabic" }, { command: "help", description: "What you can type" }],
  ku: [
    { command: "new", description: "وەسڵی نوێ" }, { command: "transfer", description: "گواستنەوەی نوێ لە نێوان کۆگاکان" }, { command: "rico", description: "ریکۆ لەسەر ماک دەستپێبکە یان ڕایبگرە" },
    { command: "status", description: "ریکۆ چی دەکات" }, { command: "shot", description: "وێنەی ڕاستەوخۆی شاشەی ریکۆ" },
    { command: "receipts", description: "وەسڵە چاوەڕێکراوەکان و ئەوانەی ئەمڕۆ پاشەکەوتکران" }, { command: "cancel", description: "ئەو وەسڵەی دروست دەکرێت ڕابگرە" },
    { command: "language", description: "ئینگلیزی، کوردی یان عەرەبی" }, { command: "help", description: "چی دەتوانیت بنووسیت" }],
  ar: [
    { command: "new", description: "إيصال جديد" }, { command: "transfer", description: "تحويل جديد بين المخازن" }, { command: "rico", description: "شغّل ريكو على الماك أو أوقفه" },
    { command: "status", description: "ماذا يفعل ريكو" }, { command: "shot", description: "لقطة مباشرة لشاشة ريكو" },
    { command: "receipts", description: "الإيصالات المنتظرة وما حُفظ اليوم" }, { command: "cancel", description: "أوقف الإيصال الجاري" },
    { command: "language", description: "الإنجليزية أو الكردية أو العربية" }, { command: "help", description: "ما يمكنك كتابته" }],
};
