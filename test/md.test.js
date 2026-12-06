'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const MD = require('../md.js');
const h = (s, o) => MD.toHtml(s, o);

test('العناوين بمعرّفات عربية وجدول محتويات', () => {
  const r = MD.render('# ما هو الـ VPS؟\n## الخطوات\n## الخطوات');
  assert.deepEqual(r.toc.map((t) => [t.level, t.id]), [[1, 'ما-هو-ال-vps'], [2, 'الخطوات'], [2, 'الخطوات-2']]);
  assert.match(r.html, /<h1 id="ما-هو-ال-vps" dir="rtl">ما هو الـ VPS؟<\/h1>/);
});

test('التنسيق داخل السطر', () => {
  assert.equal(h('**عريض** و*مائل* و~~محذوف~~ و`كود`'),
    '<p dir="rtl"><strong>عريض</strong> و<em>مائل</em> و<del>محذوف</del> و<code dir="ltr">كود</code></p>');
  assert.equal(h('snake_case_name'), '<p>snake_case_name</p>');
  assert.equal(h('\\*ليس مائلاً\\*'), '<p dir="rtl">*ليس مائلاً*</p>');
});

test('الروابط: مباشرة وبالمرجع ومع علامات عربية في آخرها', () => {
  assert.equal(h('[قيد](https://qeeid.com "الموقع")'), '<p dir="rtl"><a href="https://qeeid.com" title="الموقع">قيد</a></p>');
  assert.equal(h('[الدليل][d]\n\n[d]: https://qeeid.com/guide/'), '<p dir="rtl"><a href="https://qeeid.com/guide/">الدليل</a></p>');
  assert.match(h('زر https://qeeid.com/a/، ثم عد.'), /href="https:\/\/qeeid.com\/a\/">https:\/\/qeeid.com\/a\/<\/a>، ثم/);
  assert.match(h('https://ar.wikipedia.org/wiki/لينكس_(نواة).'), /href="https:\/\/ar.wikipedia.org\/wiki\/لينكس_\(نواة\)"/);
});

test('القوائم: متداخلة ومهام ومرقمة تبدأ من رقم', () => {
  assert.equal(h('- أ\n- ب\n  - ج\n- [x] د'),
    '<ul dir="rtl">\n<li>أ</li>\n<li>ب\n<ul dir="rtl">\n<li>ج</li>\n</ul></li>\n<li class="task"><input type="checkbox" disabled checked> د</li>\n</ul>');
  assert.match(h('3. ثالث\n4. رابع'), /^<ol start="3" dir="rtl">/);
  assert.match(h('- أ\n\n- ب'), /<li><p dir="rtl">أ<\/p><\/li>/); // قائمة متباعدة
});

test('الكود والجداول والاقتباس', () => {
  assert.equal(h('```bash\necho "<hi>"\n```'), '<pre dir="ltr"><code class="language-bash">echo &quot;&lt;hi&gt;&quot;\n</code></pre>');
  assert.equal(h('    كود بإزاحة'), '<pre dir="ltr"><code>كود بإزاحة\n</code></pre>');
  const t = h('| الأمر | الوصف |\n|:--|--:|\n| `a|b` | عرض \\| الملفات |');
  assert.match(t, /<th style="text-align:right">الأمر<\/th><th style="text-align:left">الوصف<\/th>/);
  assert.match(t, /<td style="text-align:right"><code dir="ltr">a\|b<\/code><\/td><td style="text-align:left">عرض \| الملفات<\/td>/);
  assert.match(h('> اقتباس\nيكمل'), /<blockquote dir="rtl">\n<p dir="rtl">اقتباس<br>\nيكمل<\/p>/);
});

test('اتجاه الكتل: فقرة عربية تبدأ بكلمة إنجليزية تبقى RTL', () => {
  assert.equal(MD.textDir('Nginx أم Apache: أيهما تختار لسيرفرك؟'), 'rtl');
  assert.equal(MD.textDir("حل خطأ Can't connect to local MySQL server through socket"), 'rtl');
  assert.equal(MD.textDir('English paragraph with one عربي word.'), 'ltr');
  assert.equal(MD.textDir('`npm test` يشغّل الاختبارات'), 'rtl');
  assert.match(h('Nginx\n\n- Nginx\n- Apache'), /^<p>Nginx<\/p>\n<ul>/); // كلمات لاتينية قصيرة ترث اتجاه الصفحة
  assert.equal(h('Nginx أم Apache: أيهما تختار؟', { dir: 'auto' }), '<p dir="auto">Nginx أم Apache: أيهما تختار؟</p>');
});

test('الأسطر: كل سطر جديد <br> افتراضياً، ويمكن تعطيله', () => {
  assert.equal(h('أ\nب'), '<p dir="rtl">أ<br>\nب</p>');
  assert.equal(h('a\nb', { breaks: false }), '<p>a\nb</p>');
});

test('الأمان: لا HTML خام ولا روابط javascript', () => {
  const payloads = [
    '<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '[x](javascript:alert(1))', '[x](JaVaScRiPt:alert(1))',
    '[x](  javascript:alert(1))', '[x](java\u0000script:alert(1))', '[x](vbscript:x)', '[x](data:text/html,<script>alert(1)</script>)',
    '![x](javascript:alert(1))', '[x][r]\n\n[r]: javascript:alert(1)', '[x](https://ok.example "\\" onmouseover=\\"alert(1))',
    '<svg onload=alert(1)>', '&lt;script&gt;', '[x](&#106;avascript:alert(1))',
  ];
  for (const p of payloads) {
    const out = h(p);
    assert.doesNotMatch(out, /<(script|svg|iframe)\b/i, p);
    assert.doesNotMatch(out, /<[^>]+\son\w+=/i, p);
    assert.doesNotMatch(out, /(href|src)="\s*(javascript|vbscript|data:text)/i, p);
  }
  assert.match(h('![شعار](data:image/png;base64,iVBOR)'), /src="data:image\/png;base64,iVBOR"/);
  assert.equal(MD.safeUrl('mailto:a@b.co'), 'mailto:a@b.co');
});

test('الإحصاءات تتجاهل الكود', () => {
  assert.deepEqual(MD.stats('كلمة أخرى\n```\nnot counted here\n```'), { words: 2, chars: 34, minutes: 1 });
});

test('أداء: مستند فيه ألف عنوان متكرر لا يصير بطيئاً', () => {
  const s = '## قسم\n\nنص\n\n'.repeat(5000);
  const t = Date.now();
  const r = MD.render(s);
  assert.equal(r.toc.length, 5000);
  assert.equal(r.toc[4999].id, 'قسم-5000');
  assert.ok(Date.now() - t < 1500, `${Date.now() - t} ms`);
});
