// Ricotta Helper speaks Kurdish and Arabic: whole sentences, sentences with names in them, buttons and
// the command list; anything not known stays English, never broken.
import assert from 'node:assert/strict';
import { tr, trLine, COMMANDS, LANGS } from '../supabase/functions/api/telegram-words.ts';
assert.equal(tr('en', 'Stopped. Nothing was sent.'), 'Stopped. Nothing was sent.');
assert.equal(tr('ku', 'Stopped. Nothing was sent.'), 'ڕاگیرا. هیچ نەنێردرا.');
assert.equal(tr('ar', 'New receipt'), 'إيصال جديد');
assert.equal(trLine('ku', 'Invoice <b>1024</b>. Which currency?'), 'پسوولە <b>1024</b>. کام دراو؟');
assert.equal(trLine('ar', 'How many کیلۆ?'), 'كم کیلۆ؟');
assert.equal(trLine('ku', 'Rico is on in practice mode, signed in to Ricotta Restaurant. Nothing to do right now.'), 'ریکۆ هەڵکراوە لە دۆخی تاقیکردنەوە، چووەتە ناو ریکۆتا ڕێستۆرانت. ئێستا هیچ کارێکی نییە.');
assert.equal(tr('ar', 'Hi, I\'m Rico. This chat is now linked to Ricotta Orders.\n\nSend /cancel to stop at any time.'), 'مرحبًا، أنا ريكو. هذه المحادثة مرتبطة الآن بريكوتا أوردرز.\n\nأرسل ‎/cancel للإيقاف في أي وقت.');
assert.equal(tr('ku', 'Something new the bot says'), 'Something new the bot says', 'unknown lines stay English');
for (const l of LANGS) { assert.equal(COMMANDS[l].length, COMMANDS.en.length); assert.deepEqual(COMMANDS[l].map((c) => c.command), COMMANDS.en.map((c) => c.command)); }
assert.ok(COMMANDS.en.some((c) => c.command === 'language'));
console.log('Telegram words PASS: Kurdish and Arabic sentences, names kept, buttons, the command list per language, unknown lines stay English');
