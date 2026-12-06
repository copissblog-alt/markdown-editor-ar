/*!
 * md.js — محلل Markdown صغير للنصوص العربية، بلا اعتماديات.
 * يعمل في المتصفح (window.MD) وفي Node (require).
 * الأمان: لا يمرر HTML الخام أبداً، ويعطل روابط javascript: و vbscript: و data: (إلا الصور).
 * MIT — https://github.com/copissblog-alt/markdown-editor-ar
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MD = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }

  // يزيل ما قد يخفي «javascript:» مثل المسافات وحروف التحكم وحالة الأحرف
  function safeUrl(u, isImage) {
    u = String(u).trim();
    var probe = u.replace(/[\u0000- \u007f-\u009f]/g, '').toLowerCase();
    var scheme = /^([a-z][a-z0-9+.-]*):/.exec(probe);
    if (scheme) {
      var s = scheme[1];
      if (s === 'http' || s === 'https' || s === 'mailto' || s === 'tel') return u;
      if (isImage && /^data:image\/(png|gif|jpe?g|webp|avif);/.test(probe)) return u;
      return '#';
    }
    return u;
  }

  // معرّف للعناوين يقبل الحروف العربية: «ما هو الـ VPS؟» -> «ما-هو-الـ-vps»
  function slug(text, used) {
    var s = String(text).toLowerCase()
      .replace(/<[^>]*>/g, '')
      .replace(/[ً-ٰٟـ]/g, '') // التشكيل والتطويل
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .trim().replace(/\s+/g, '-') || 'section';
    if (used) {
      // عدّاد لكل أصل بدل البحث من 1 كل مرة، وإلا صار المستند بألف عنوان متكرر بطيئاً (O(n²))
      var base = s, n = used[base] || 0;
      if (n) { do { s = base + '-' + (++n); } while (used[s]); }
      used[base] = n || 1;
      used[s] = used[s] || 1;
    }
    return s;
  }

  // اتجاه الكتلة. المتصفح مع dir="auto" يأخذ أول حرف قوي، فتصير فقرة عربية تبدأ بـ Nginx من اليسار.
  // هنا (بعد حذف الكود والروابط): RTL إن بدأت الكتلة بحرف عربي، أو كان 30% من حروفها عربية.
  // الشرط الأول يحفظ عناوين مثل «حل خطأ Can't connect to local MySQL server» وفيها 11% فقط عربي.
  var RTL_CH = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/, LTR_CH = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]/;
  var RTL_G = new RegExp(RTL_CH.source, 'g'), LTR_G = new RegExp(LTR_CH.source, 'g'), ANY = new RegExp(RTL_CH.source + '|' + LTR_CH.source);
  function textDir(src) {
    var s = String(src).replace(/`[^`]*`/g, ' ').replace(/\]\([^)]*\)/g, ']').replace(/https?:\/\/\S+/g, ' ');
    var rtl = (s.match(RTL_G) || []).length;
    var ltr = (s.match(LTR_G) || []).length;
    if (!rtl && !ltr) return 'auto';
    var first = s.search(ANY);
    return RTL_CH.test(s[first]) || rtl / (rtl + ltr) >= 0.3 ? 'rtl' : 'ltr';
  }
  function dirAttr(src, opt) { return containerDir(src, 1, opt); }
  // الكتلة اللاتينية القصيرة ترث اتجاه الصفحة، ولا تصير LTR إلا إن كانت جملاً (ثلاث كلمات فأكثر لكل عنصر).
  // فقائمة أسماء برامج مثل Nginx و Apache في مقال عربي تبقى بنقاطها على اليمين.
  function containerDir(src, items, opt) {
    if (opt.dir === 'auto') return ' dir="auto"';
    var d = textDir(src);
    if (d === 'ltr' && (String(src).match(/[^\s]*[A-Za-z][^\s]*/g) || []).length < 3 * items) return '';
    return d === 'auto' ? '' : ' dir="' + d + '"';
  }

  // ---------------- العناصر داخل السطر ----------------

  // الكيانات الشائعة فقط؛ الناتج يُهرَّب من جديد فلا خطر منها
  var ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00A0', copy: '©', reg: '®', trade: '™', hellip: '…',
    mdash: '—', ndash: '–', laquo: '«', raquo: '»', larr: '←', rarr: '→', times: '×', divide: '÷', deg: '°', zwnj: '\u200C',
    zwj: '\u200D', rlm: '\u200F', lrm: '\u200E', eacute: 'é' };

  var PUNCT = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/;
  var WORD = /[\p{L}\p{N}]/u;
  var TRAIL = /[.,:;!?؟،؛)\]'"»]+$/;

  function inline(src, opt) {
    var out = '', i = 0, n = src.length, m;
    while (i < n) {
      var c = src[i];
      if (c === '\\' && i + 1 < n) {
        if (src[i + 1] === '\n') { out += '<br>\n'; i += 2; continue; }
        if (PUNCT.test(src[i + 1])) { out += esc(src[i + 1]); i += 2; continue; }
      }
      if (c === '&' && (m = /^&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z][a-zA-Z0-9]{1,31}));/.exec(src.slice(i)))) {
        var cp = m[1] ? +m[1] : m[2] ? parseInt(m[2], 16) : -1;
        var ch = cp >= 0 ? (cp === 0 || cp > 0x10FFFF ? '\uFFFD' : String.fromCodePoint(cp)) : ENT[m[3]];
        if (ch !== undefined) { out += esc(ch); i += m[0].length; continue; }
      }
      if (c === '`') {
        var run = /^`+/.exec(src.slice(i))[0];
        var close = src.indexOf(run, i + run.length);
        while (close !== -1 && src[close + run.length] === '`') close = src.indexOf(run, close + run.length + 1);
        if (close !== -1) {
          var code = src.slice(i + run.length, close).replace(/\n/g, ' ');
          if (/^ .*[^ ].* $/.test(code)) code = code.slice(1, -1);
          out += '<code dir="ltr">' + esc(code) + '</code>';
          i = close + run.length; continue;
        }
        out += esc(run); i += run.length; continue;
      }
      if (c === '<' && (m = /^<((?:https?:\/\/|mailto:)[^\s<>]+)>/i.exec(src.slice(i)))) {
        out += '<a href="' + esc(safeUrl(m[1])) + '">' + esc(m[1]) + '</a>';
        i += m[0].length; continue;
      }
      if ((c === '!' && src[i + 1] === '[') || c === '[') {
        var link = parseLink(src, c === '!' ? i + 1 : i, opt.refs);
        if (link) {
          if (c === '!') {
            out += '<img src="' + esc(safeUrl(link.url, true)) + '" alt="' + esc(inline(link.text, opt).replace(/<[^>]*>/g, '')).replace(/&amp;(amp|lt|gt|quot|#39);/g, '&$1;') + '"' +
              (link.title ? ' title="' + esc(link.title) + '"' : '') + ' loading="lazy">';
          } else {
            out += '<a href="' + esc(safeUrl(link.url)) + '"' + (link.title ? ' title="' + esc(link.title) + '"' : '') + '>' +
              inline(link.text, opt) + '</a>';
          }
          i = link.end; continue;
        }
      }
      if ((c === '*' || c === '_' || c === '~') && (m = emphasis(src, i))) {
        out += '<' + m.tag + '>' + inline(m.inner, opt) + '</' + m.tag + '>';
        i = m.end; continue;
      }
      if ((c === 'h' || c === 'w') && (i === 0 || !WORD.test(src[i - 1])) &&
          (m = /^(?:https?:\/\/|www\.)[^\s<>]+/i.exec(src.slice(i)))) {
        var url = m[0].replace(TRAIL, '');
        // أبقِ القوس الأخير إن كان مغلقاً لقوس داخل الرابط (ويكيبيديا)
        if (m[0][url.length] === ')' && (url.split('(').length > url.split(')').length)) url += ')';
        out += '<a href="' + esc(url.slice(0, 4) === 'www.' ? 'https://' + url : url) + '">' + esc(url) + '</a>';
        i += url.length; continue;
      }
      if (c === '\n') {
        if (/ {2,}$/.test(out)) { out = out.replace(/ +$/, '') + '<br>\n'; }
        else out += opt.breaks ? '<br>\n' : '\n';
        i++; continue;
      }
      out += ESC[c] || c; i++;
    }
    return out;
  }

  function unescape(s) { return s.replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g, '$1'); }
  function normLabel(s) { return s.trim().replace(/\s+/g, ' ').toLowerCase(); }

  // الوجهة بعد ](: إما <...> أو نص بلا مسافات بأقواس متوازنة، ثم عنوان اختياري
  function destination(src, k) {
    while (src[k] === ' ' || src[k] === '\n') k++;
    var url = '', title = '';
    if (src[k] === '<') {
      var e = k + 1;
      while (e < src.length && src[e] !== '>' && src[e] !== '\n' && src[e] !== '<') { if (src[e] === '\\') e++; e++; }
      if (src[e] !== '>') return null;
      url = src.slice(k + 1, e); k = e + 1;
    } else {
      var depth = 0, st = k;
      for (; k < src.length; k++) {
        var c = src[k];
        if (c === '\\' && k + 1 < src.length) { k++; continue; }
        if (c === '(') depth++;
        else if (c === ')') { if (depth === 0) break; depth--; }
        else if (/\s/.test(c) || c.charCodeAt(0) < 32) break;
      }
      if (depth) return null;
      url = src.slice(st, k);
    }
    var ws = k;
    while (src[k] === ' ' || src[k] === '\n') k++;
    var q = src[k];
    if (k > ws && (q === '"' || q === "'" || q === '(')) {
      var endq = q === '(' ? ')' : q, e2 = k + 1;
      while (e2 < src.length && src[e2] !== endq) { if (src[e2] === '\\') e2++; e2++; }
      if (e2 >= src.length) return null;
      title = src.slice(k + 1, e2); k = e2 + 1;
      while (src[k] === ' ' || src[k] === '\n') k++;
    }
    if (src[k] !== ')') return null;
    return { url: unescape(url).replace(/ /g, '%20'), title: unescape(title), end: k + 1 };
  }

  function parseLink(src, i, refs) {
    var depth = 0, j = i;
    for (; j < src.length; j++) {
      if (src[j] === '\\') { j++; continue; }
      if (src[j] === '`') { var e = src.indexOf('`', j + 1); if (e > -1) { j = e; continue; } }
      if (src[j] === '[') depth++;
      else if (src[j] === ']' && --depth === 0) break;
    }
    if (depth !== 0) return null;
    var text = src.slice(i + 1, j);
    if (src[j + 1] === '(') {
      var d = destination(src, j + 2);
      if (d) return { text: text, url: d.url, title: d.title, end: d.end };
    }
    // روابط بالمرجع: [نص][مرجع] و [نص][] و [نص]
    var m = /^\[([^\]]*)\]/.exec(src.slice(j + 1));
    var label = m && m[1].trim() ? m[1] : text;
    var ref = refs && refs[normLabel(label)];
    if (!ref) return null;
    return { text: text, url: ref.url, title: ref.title, end: j + 1 + (m ? m[0].length : 0) };
  }

  // تأكيد مبسّط: يفتح الرمز قبل غير مسافة، ويغلق بعد غير مسافة.
  // و _ لا تعمل داخل الكلمة (snake_case تبقى كما هي)، و * تعمل (كما في CommonMark).
  function emphasis(src, i) {
    var c = src[i], run = 1;
    while (src[i + run] === c) run++;
    if (c === '~' && run !== 2) return null;
    var len = c === '~' ? 2 : Math.min(run, 2);
    var open = i + len;
    if (open >= src.length || /\s/.test(src[open])) return null;
    if (c === '_' && i > 0 && WORD.test(src[i - 1])) return null;
    var mark = src.substr(i, len);
    for (var j = open + 1; j <= src.length - len; j++) {
      if (src[j] === '\\') { j++; continue; }
      if (src[j] === '`') { var e = src.indexOf('`', j + 1); if (e > -1) { j = e; continue; } }
      if (src.substr(j, len) === mark && !/\s/.test(src[j - 1]) && src[j + len] !== c) {
        if (c === '_' && j + len < src.length && WORD.test(src[j + len])) continue;
        if (len === 1 && src[j - 1] === c) continue;
        var tag = c === '~' ? 'del' : len === 2 ? 'strong' : 'em';
        var inner = src.slice(open, j);
        if (run === 3 && len === 2 && src[j - 1] !== c) {
          // ***نص*** -> <strong><em>
          if (src[j + 2] === c) return { tag: 'strong', inner: c + inner + c, end: j + 3 };
        }
        return { tag: tag, inner: inner, end: j + len };
      }
    }
    return null;
  }

  // ---------------- الكتل ----------------

  var RE = {
    blank: /^\s*$/,
    fence: /^( {0,3})(`{3,}|~{3,})\s*([^`\s]*)[^`]*$/,
    atx: /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/,
    hr: /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/,
    quote: /^ {0,3}> ?/,
    item: /^( {0,3})([-+*]|\d{1,9}[.)])(?:([ \t]+)|$)/,
    setext: /^ {0,3}(=+|-+)[ \t]*$/,
    tableSep: /^ *\|? *:?-+:? *(\| *:?-+:? *)*\|? *$/,
  };

  // هل يقطع هذا السطر فقرة؟ عنصر القائمة الفارغ لا يقطعها، والمرقّم لا يقطعها إلا إن بدأ بـ 1
  function startsBlock(line) {
    if (RE.fence.test(line) || RE.atx.test(line) || RE.hr.test(line) || RE.quote.test(line)) return true;
    var m = RE.item.exec(line);
    return !!m && !RE.blank.test(line.slice(m[0].length)) && (!/\d/.test(m[2]) || parseInt(m[2], 10) === 1);
  }

  function splitRow(line) {
    var s = line.trim().replace(/^\|/, '').replace(/(^|[^\\])\|$/, '$1');
    var cells = [], cur = '', code = false;
    for (var i = 0; i < s.length; i++) {
      if (s[i] === '\\' && s[i + 1] === '|') { cur += '|'; i++; continue; }
      if (s[i] === '`') code = !code;
      if (s[i] === '|' && !code) { cells.push(cur.trim()); cur = ''; continue; }
      cur += s[i];
    }
    cells.push(cur.trim());
    return cells;
  }

  function blocks(lines, ctx) {
    var out = [], i = 0, opt = ctx.opt;
    while (i < lines.length) {
      var line = lines[i], m;
      if (RE.blank.test(line)) { i++; continue; }

      if (/^(?: {4}|\t)/.test(line)) {
        var code = [];
        while (i < lines.length && (/^ {4}/.test(lines[i]) || RE.blank.test(lines[i]))) { code.push(lines[i].slice(4)); i++; }
        while (code.length && RE.blank.test(code[code.length - 1])) code.pop();
        out.push('<pre dir="ltr"><code>' + esc(code.join('\n')) + '\n</code></pre>');
        continue;
      }
      if ((m = RE.fence.exec(line))) {
        var fence = m[2], indent = m[1].length, lang = m[3], body = [];
        i++;
        while (i < lines.length && !new RegExp('^ {0,3}' + fence[0] + '{' + fence.length + ',}\\s*$').test(lines[i])) {
          body.push(lines[i].replace(new RegExp('^ {0,' + indent + '}'), ''));
          i++;
        }
        i++;
        out.push('<pre dir="ltr"><code' + (lang ? ' class="language-' + esc(lang) + '"' : '') + '>' +
          esc(body.join('\n')) + (body.length ? '\n' : '') + '</code></pre>');
        continue;
      }
      if ((m = RE.atx.exec(line))) {
        out.push(heading(m[1].length, m[2] || '', ctx));
        i++; continue;
      }
      if (RE.hr.test(line)) { out.push('<hr>'); i++; continue; }

      if (RE.quote.test(line)) {
        var q = [];
        while (i < lines.length && (RE.quote.test(lines[i]) || (q.length && !RE.blank.test(lines[i]) && !startsBlock(lines[i]) && !RE.blank.test(q[q.length - 1])))) {
          q.push(lines[i].replace(RE.quote, ''));
          i++;
        }
        out.push('<blockquote' + dirAttr(q.join(' '), opt) + '>\n' + blocks(q, ctx) + '\n</blockquote>');
        continue;
      }

      if ((m = RE.item.exec(line))) {
        var r = list(lines, i, ctx);
        out.push(r.html); i = r.next; continue;
      }

      if (line.indexOf('|') !== -1 && i + 1 < lines.length && RE.tableSep.test(lines[i + 1])) {
        var head = splitRow(line), seps = splitRow(lines[i + 1]), start0 = i;
        if (head.length === seps.length) {
          var align = seps.map(function (s) {
            var l = s[0] === ':', rr = s[s.length - 1] === ':';
            return l && rr ? 'center' : rr ? 'left' : l ? 'right' : '';
          });
          var cell = function (tag, text, k) {
            return '<' + tag + (align[k] ? ' style="text-align:' + align[k] + '"' : '') + '>' + inline(text, opt) + '</' + tag + '>';
          };
          var html = '<table>\n<thead>\n<tr>' + head.map(function (t, k) { return cell('th', t, k); }).join('') + '</tr>\n</thead>';
          i += 2;
          var rows = [];
          while (i < lines.length && !RE.blank.test(lines[i]) && lines[i].indexOf('|') !== -1 && !startsBlock(lines[i])) {
            var cells = splitRow(lines[i]);
            rows.push('<tr>' + head.map(function (_, k) { return cell('td', cells[k] || '', k); }).join('') + '</tr>');
            i++;
          }
          if (rows.length) html += '\n<tbody>\n' + rows.join('\n') + '\n</tbody>';
          out.push('<div class="table"' + containerDir(lines.slice(start0, i).join(' '), rows.length + 1, opt) + '>' + html + '\n</table></div>');
          continue;
        }
      }

      // فقرة، وقد تصير عنواناً بخط سفلي (=== أو ---)
      var para = [line.replace(/^ {0,3}/, '')];
      i++;
      while (i < lines.length && !RE.blank.test(lines[i]) && !startsBlock(lines[i]) && !RE.setext.test(lines[i]) &&
             !(lines[i].indexOf('|') !== -1 && i + 1 < lines.length && RE.tableSep.test(lines[i + 1]))) {
        para.push(lines[i].replace(/^ +/, ''));
        i++;
      }
      if (i < lines.length && (m = RE.setext.exec(lines[i])) && !RE.blank.test(para.join(''))) {
        out.push(heading(m[1][0] === '=' ? 1 : 2, para.join('\n'), ctx));
        i++; continue;
      }
      out.push('<p' + dirAttr(para.join(' '), opt) + '>' + inline(para.join('\n').replace(/\s+$/, ''), opt) + '</p>');
    }
    return out.join('\n');
  }

  function heading(level, text, ctx) {
    var html = inline(text.trim(), ctx.opt);
    var id = slug(text.trim(), ctx.ids);
    ctx.toc.push({ level: level, text: text.trim().replace(/[*_`~]/g, ''), id: id });
    return '<h' + level + ' id="' + esc(id) + '"' + dirAttr(text, ctx.opt) + '>' + html + '</h' + level + '>';
  }

  function list(lines, i, ctx) {
    var first = RE.item.exec(lines[i]);
    var ordered = /\d/.test(first[2]);
    var bullet = first[2].slice(-1);
    var start = ordered ? parseInt(first[2], 10) : 1;
    var items = [], loose = false;
    while (i < lines.length) {
      var m = RE.item.exec(lines[i]);
      if (!m || /\d/.test(m[2]) !== ordered || m[2].slice(-1) !== bullet) break;
      if (RE.hr.test(lines[i]) && !ordered) break;
      var pad = m[1].length + m[2].length + (m[3] ? Math.min(m[3].length, 4) : 1);
      var body = [lines[i].slice(m[0].length)];
      i++;
      var sawBlank = false;
      while (i < lines.length) {
        var l = lines[i];
        if (RE.blank.test(l)) { body.push(''); sawBlank = true; i++; continue; }
        var ind = /^ */.exec(l)[0].length;
        if (ind >= pad) { body.push(l.slice(pad)); i++; sawBlank = false; continue; }
        if (!sawBlank && !startsBlock(l)) { body.push(l.trim()); i++; continue; } // سطر كسول يكمل الفقرة
        break;
      }
      while (body.length && RE.blank.test(body[body.length - 1])) { body.pop(); }
      var nx = i < lines.length && RE.item.exec(lines[i]);
      if (sawBlank && nx && /\d/.test(nx[2]) === ordered && nx[2].slice(-1) === bullet) loose = true;
      if (body.some(function (b, k) { return RE.blank.test(b) && k > 0 && k < body.length - 1; })) loose = true;
      items.push(body);
    }
    var html = items.map(function (body) {
      var task = /^\[([ xX])\][ \t]+/.exec(body[0]);
      if (task) body[0] = body[0].slice(task[0].length);
      var inner = blocks(body, ctx);
      if (!loose) inner = inner.replace(/^<p(?: dir="\w+")?>([\s\S]*?)<\/p>/, '$1').replace(/\n<p(?: dir="\w+")?>([\s\S]*?)<\/p>/g, '\n$1');
      var box = task ? '<input type="checkbox" disabled' + (task[1] !== ' ' ? ' checked' : '') + '> ' : '';
      return '<li' + (task ? ' class="task"' : '') + '>' + box + inner + '</li>';
    }).join('\n');
    var tag = ordered ? 'ol' : 'ul';
    return {
      html: '<' + tag + (ordered && start !== 1 ? ' start="' + start + '"' : '') + containerDir(items.map(function (b) { return b.join(' '); }).join(' '), items.length, ctx.opt) + '>\n' + html + '\n</' + tag + '>',
      next: i,
    };
  }

  function render(src, options) {
    var opt = { breaks: true };
    for (var k in options || {}) opt[k] = options[k];
    var ctx = { opt: opt, toc: [], ids: {} };
    var text = String(src).replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/\u0000/g, '�');
    opt.refs = {};
    var lines = [], fence = null;
    text.split('\n').forEach(function (l) {
      var f = RE.fence.exec(l);
      if (f && (!fence || f[2][0] === fence[0] && f[2].length >= fence.length)) fence = fence ? null : f[2];
      var d = !fence && /^ {0,3}\[([^\]]+)\]:[ \t]*<?([^\s>]+)>?(?:[ \t]+("[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/.exec(l);
      if (d && !opt.refs[normLabel(d[1])]) opt.refs[normLabel(d[1])] = { url: unescape(d[2]), title: d[3] ? unescape(d[3].slice(1, -1)) : '' };
      if (!d) lines.push(l);
    });
    var html = blocks(lines, ctx);
    return { html: html, toc: ctx.toc };
  }

  // إحصاءات للمحرر: الكلمات وزمن القراءة (200 كلمة في الدقيقة تقريباً للعربية)
  function stats(src) {
    var words = (String(src).replace(/```[\s\S]*?```/g, ' ').match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’-]*/gu) || []).length;
    return { words: words, chars: String(src).length, minutes: Math.max(1, Math.round(words / 200)) };
  }

  return { render: render, textDir: textDir, toHtml: function (s, o) { return render(s, o).html; }, stats: stats, slug: slug, escape: esc, safeUrl: safeUrl };
});
