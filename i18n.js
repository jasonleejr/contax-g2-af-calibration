/* 語言。中文就寫在頁面和程式裡，其他語言用中文去查 lang/*.js 的對照表，表由 lang.py 產生。
   用哪個語言在 index.html 開頭就決定好；換語言會重新載入頁面。 */
(function () {
  'use strict';
  var CJK = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/;
  var root = document.documentElement, dict = window.L10N, lang = root.dataset.lang || 'zh', NB = '\u00a0';
  if (lang !== 'zh' && !dict) { lang = root.dataset.lang = 'zh'; root.lang = 'zh-Hant'; delete root.dataset.latin; }   // 對照表沒載到就用中文
  var latin = lang !== 'zh' && lang !== 'ja';

  // 數字和單位、「No.」和後面的號碼不要拆到兩行；法文的標點前面有空格，也不能拆
  function tidy(s) {
    s = s.replace(/\b(No\.|LV|ISO|f\/|Mode|mode|Modus) (?=[\dIX])/g, '$1' + NB).replace(/(\d|\b[0-9A-F]{2}) (?=(?:mm|cm|m|µs|ms|V|EV|s)(?![\wÀ-ÿ]))/g, '$1' + NB);
    return lang === 'fr' ? s.replace(/ (?=[:;?!»])/g, NB).replace(/« /g, '«' + NB) : s;
  }
  /* 「寫入@欄」的 @欄 只用來分辨同一個詞的不同用法，不會顯示。
     T('需修改 {0} 項', n)：{0} 換成後面的參數。對照表裡的 {0:項|項們} 依單複數選一個 */
  function T(key) {
    if (!key) return '';
    var a = arguments, s = lang === 'zh' ? key : dict[key];
    if (s === undefined) { if (CJK.test(key)) T.missing.push(key); s = key; }   // 沒有中文的（1/125 這類）不用翻
    if (s === key) s = s.replace(/@[^@]*$/, '');
    s = s.replace(/\{(\d)(?::([^|}]*)\|([^}]*))?\}/g, function (all, i, single, plural) {
      var v = a[+i + 1];
      return single === undefined ? v : String(v) === '1' || (lang === 'fr' && String(v) === '0') ? single : plural;
    });
    return lang === 'zh' ? s : tidy(s);
  }
  T.lang = lang;
  T.missing = [];
  T.id = function (key) { return key; };   // 只標出這是要翻譯的字串，稍後才交給 T
  T.sp = latin ? ' ' : '';   // 兩個句子之間
  T.group = latin && lang !== 'en' ? NB : ',';   // 千分位
  T.day = function (d) {
    if (!latin || !window.Intl) return (d.getMonth() + 1) + '/' + d.getDate();
    return new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric' }).format(d).replace(/ /g, NB);
  };

  /* ---------- 頁面裡的文字：一段一段換掉 ---------- */
  var WHOLE = /^(P|H1|H2|H3|DT|DD)$/, SKIP = /^(SCRIPT|STYLE|NOSCRIPT|SVG|PICTURE|IMG)$/i;
  function units(el, fn) {
    if (SKIP.test(el.tagName) || el.getAttribute('translate') === 'no') return;
    var own = WHOLE.test(el.tagName) || [].some.call(el.childNodes, function (n) { return n.nodeType === 3 && n.data.trim(); });
    if (own) { if (CJK.test(el.textContent)) fn(el); } else [].forEach.call(el.children, function (c) { units(c, fn); });
  }
  function translate() {
    units(document.body, function (el) {
      el.innerHTML = el.dataset.t ? T(el.dataset.t) : el.innerHTML.split('<br>').map(function (h) { return T(h.replace(/\s+/g, ' ').trim()); }).join('<br>');
    });
    ['aria-label', 'alt', 'placeholder', 'data-nav'].forEach(function (k) {
      document.querySelectorAll('[' + k + ']').forEach(function (el) { var v = el.getAttribute(k); if (CJK.test(v)) el.setAttribute(k, T(v)); });
    });
    var about = document.querySelector('meta[name="description"]'); about.content = T(about.content);
    (window.L10N_FONTS || []).forEach(function (href) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); });
  }
  window.T = T;
  if (lang !== 'zh') translate();
  root.classList.remove('wait');
})();
