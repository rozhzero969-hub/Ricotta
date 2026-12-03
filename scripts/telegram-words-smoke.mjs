// Ricotta Helper speaks Kurdish and Arabic: whole sentences, sentences with names in them, buttons and
// the command list; anything not known stays English, never broken.
import assert from 'node:assert/strict';
import { tr, trLine, COMMANDS, LANGS } from '../supabase/functions/api/telegram-words.ts';
assert.equal(tr('en', 'Stopped. Nothing was sent.'), 'Stopped. Nothing was sent.');
assert.equal(tr('ku', 'Stopped. Nothing was sent.'), 'ڕاگیرا. هیچ نەنێردرا.');
assert.equal(tr('ar', 'New receipt'), 'إيصال جديد');
assert.equal(trLine('ku', 'Invoice <b>1024</b>. Which currency?'), 'پسوولە <b>1024</b>. کام دراو؟');
assert.equal(trLine('ar', 'How many کیلۆ?'), 'كم کیلۆ؟');
assert.equal(trLine('ku', 'Ricotta Assistant is on in practice mode, signed in to Ricotta Restaurant. Nothing to do right now.'), 'یاریدەدەری ریکۆتا هەڵکراوە لە دۆخی تاقیکردنەوە، چووەتە ناو ریکۆتا ڕێستۆرانت. ئێستا هیچ کارێکی نییە.');
assert.equal(tr('ar', 'Hi, I\'m Ricotta Assistant. This chat is now linked to Ricotta Orders.\n\nSend /cancel to stop at any time.'), 'مرحبًا، أنا مساعد ريكوتا. هذه المحادثة مرتبطة الآن بريكوتا أوردرز.\n\nأرسل ‎/cancel للإيقاف في أي وقت.');
assert.equal(tr('ku', 'Something new the bot says'), 'Something new the bot says', 'unknown lines stay English');
for (const l of LANGS) { assert.equal(COMMANDS[l].length, COMMANDS.en.length); assert.deepEqual(COMMANDS[l].map((c) => c.command), COMMANDS.en.map((c) => c.command)); }
assert.ok(COMMANDS.en.some((c) => c.command === 'language'));
// The checks before a receipt or transfer goes, the evening check, Ricotta Assistant's recent steps and the launcher's
// messages: every one of these lines (as telegram.ts and helper/launcher.mjs write them) is in Kurdish and
// Arabic, never left in English.
const lines = [
  '• Ricotta Assistant already pressed Save for this receipt (or one with the same invoice). Check Invoices in Ricotta Restaurant first: send it only if it is not there.',
  '• Ricotta Assistant already pressed Move it for this transfer. Check Recent transfers in Ricotta Restaurant first: send it only if it did not move.',
  '• The same transfer (same storages, day, items and amounts) was already sent. Send it again only if it really happened twice.',
  '• Item 2: this unit counts as only 1 gram or piece',
  '• Item 1: 13.5 times the usual delivery (usually about 10 کیلۆ). A typo?',
  '• Item 1: far less than usual (usually about 10 کیلۆ). A typo?',
  '• Item 3: the unit "گرام" counts as 1,000 گرام. Its name doesn\'t match its size; check it\'s the unit you meant',
  '• Item 3: IQD 5,000 per گرام is far too expensive or odd. Are you sure?',
  '• Item 4: 9.5 times more per گرام than last time. Check the unit',
  '• Item 1: moves all of it (3.2 کیلۆ)',
  '• Item 1: 4.2 times more than usual (Pizza usually gets about 2 کیلۆ)',
  '• Item 1: 4.2 times more than usual (usually about 2 کیلۆ)',
  '• Item 1: 4.2 times more than usual',
  '• Item 2: far less than Pizza usually gets (about 2 کیلۆ). A typo?',
  '• Item 2: never went from Main Storage to Minibar in the last 3 weeks; it usually goes to Pizza, Kebab. The right storage?',
  '• Item 2: never went from Main Storage to Minibar in the last 3 weeks. The right storage?',
  '<b>Main Storage → Pizza</b> · 3 item(s) · for yesterday',
  'Moved (without a second approval). <b>Main Storage → Pizza</b> · 3 item(s)',
  'Are you sure? Move 3 item(s) <b>Main Storage → Pizza</b>, recorded for yesterday?',
  'Sent to Ricotta Assistant: <b>Main Storage → Pizza</b>, 3 item(s), for yesterday. I\'ll send you the photo to check.',
  'Sent to Ricotta Assistant: <b>Main Storage → Pizza</b>, 3 item(s). Move without asking again is on, so Ricotta Assistant moves it as soon as it is filled in and checked.',
  '<b>Dairy Co</b> · invoice 1024 · IQD 95,000',
  'USD, $1 = 1,500 IQD', '$1 = 1500 IQD.', 'Delivery 5,000', 'Total <b>$120</b> = IQD 180,000', 'Total <b>IQD 95,000</b>',
  '• Receipt Dairy Co: still waiting for approval', '• Transfer Main Storage → Pizza: still on its way',
  '• Receipt Dairy Co #1024: not found in the stock record', '• Receipt Dairy Co #1024 stopped',
  '• Transfer Main Storage → Pizza stopped', '• Transfer Main Storage → Pizza: not confirmed',
  '3:05 PM Start pressed on Telegram', '3:05 PM Stop pressed',
  '3:05 PM <b>Dairy Co</b> #1024: approved by Rozh', '3:06 PM <b>Main Storage → Pizza</b>: moved', '3:07 PM <b>Dairy Co</b> #12: filling in (practice)',
  'Working on <b>Dairy Co</b> #1024 (filling in):',
  'Ricotta Assistant is on: signed in to Ricotta Restaurant and read 317 items, 40 suppliers and 12 zones.',
  '3:05 PM Ricotta Assistant (practice mode, nothing is saved) is on: signed in to Ricotta Restaurant and read 317 items, 40 suppliers and 12 zones.',
  'Ricotta Assistant started, but the lists haven\'t loaded after 2 minutes. Check the Mac.', 'Ricotta Assistant couldn\'t start: spawn failed', 'Ricotta Assistant stopped by himself.', 'Ricotta Assistant is off.',
  'Ricotta Assistant\'s screen at 3:05 PM (practice mode): Dairy Co', 'Ricotta Assistant\'s screen at 3:05 PM',
];
const english = /\b(Item|times|usual|moves|never|Sent|Moved|Are you sure|invoice|Total|Delivery|still|stopped|not found|pressed|approved|moved|filling|Working|signed in|started|couldn't|himself|is off|screen at|practice|item\(s\)|yesterday)\b/;
for (const lang of ['ku', 'ar']) for (const l of lines) {
  const out = trLine(lang, l);
  assert.notEqual(out, l, `${lang}: still English: ${l}`);
  assert.ok(!english.test(out.replace(/Ricotta Restaurant|Recent transfers|Invoices|Save|Move it|Main Storage|Pizza|Kebab|Minibar|Dairy Co|spawn failed/g, '')), `${lang}: English left in: ${out}`);
}
assert.equal(trLine('ku', '• Item 4: 9.5 times more per گرام than last time. Check the unit'), '• کاڵای 4: 9.5 هێندە زیاتر بۆ هەر گرام بە بەراورد بە جاری پێشوو. یەکەکە بپشکنە');
assert.equal(trLine('ar', 'USD, $1 = 1,500 IQD'), 'دولار، 1$ = 1,500 دينار');
console.log('Telegram words PASS: Kurdish and Arabic sentences, names kept, buttons, the command list per language, unknown lines stay English');
