/* 每種語言 × 文字大小 × 螢幕寬度，把每一頁填上數字後檢查：漏翻、殘留中文、超出畫面、字疊在一起。
   在網頁的主控台執行：const m = await import('/test/layout.test.js'); await m.run()
   會用到瀏覽器裡的儲存空間，結束後還原。 */
const LANGS = ['zh', 'en', 'ja', 'de', 'fr'], SIZES = ['s', 'm', 'l', 'xl'], WIDTHS = [[360, 740], [390, 844], [768, 1024], [1280, 800]];
const FILL = { rd: ['56F8', '7002', '8600', '54AF', '732A', '8200', '8600'], st: ['01', 'FA', '05', '03'], text: { 'shutter.t': '570', 'shutter.s': '2', 'flash.e': '+0.7', 'flash.s': '1', 'count.hi': '02', 'count.lo': '4401', 'error.c': '02' } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function rects(w, el) { const r = w.document.createRange(); r.selectNodeContents(el); return [...r.getClientRects()].filter((q) => q.width > 1 && q.height > 1); }
function box(w, el) { if (/^(INPUT|BUTTON|SVG|OUTPUT)$/i.test(el.tagName)) return el.getBoundingClientRect(); const q = rects(w, el); if (!q.length) return null; const l = Math.min(...q.map((a) => a.left)), t = Math.min(...q.map((a) => a.top)); return { left: l, top: t, right: Math.max(...q.map((a) => a.right)), bottom: Math.max(...q.map((a) => a.bottom)) }; }
function look(w, lang) {
  const d = w.document, out = [], W = d.documentElement.clientWidth, seen = (e) => e.getClientRects().length && w.getComputedStyle(e).visibility !== 'hidden';
  if (d.documentElement.scrollWidth > W + 1 || d.body.scrollWidth > W + 1) out.push('整頁可以左右捲 ' + d.body.scrollWidth);
  const scrolls = (e) => e.closest('.scroll,.steps,.stage,.drift,#nav-in,.sr,[hidden]');
  d.querySelectorAll('body *').forEach((e) => {
    if (e.closest('svg,.sr') || !seen(e)) return;
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()); if (!own) return;
    const b = box(w, e); if (!b) return;
    if (!scrolls(e) && (b.left < -1 || b.right > W + 1)) out.push('超出畫面：' + e.textContent.trim().slice(0, 40));
    const btn = e.closest('.btn,.seg label,.opts'); if (btn) { const q = btn.getBoundingClientRect(); if (b.left < q.left - 0.5 || b.right > q.right + 0.5 || b.top < q.top - 3 || b.bottom > q.bottom + 3) out.push('超出按鈕：' + e.textContent.trim()); }
    if (lang !== 'zh' && lang !== 'ja' && /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/.test(e.firstChild.data || '') && !e.closest('[translate="no"]')) out.push('還有中文：' + e.textContent.trim().slice(0, 30));
  });
  d.querySelectorAll('.row-head span,.lcd small,.opts span,.brand').forEach((e) => { if (!seen(e)) return; const q = rects(w, e), h = w.document.createRange(), t = [...e.childNodes].find((n) => n.nodeType === 3); if (!t || q.length < 2) return;
    t.data.split(/\s+/).forEach((word) => { const i = t.data.indexOf(word); if (lang === 'zh' || lang === 'ja' || !word) return; h.setStart(t, i); h.setEnd(t, i + word.length); if (h.getClientRects().length > 1) out.push('字被拆開：' + e.textContent); }); });
  d.querySelectorAll('.row-head,.pt,.nav .wrap,.hud,.fields,.facts > div,tr,.seg div,.sheet-head,.at,.scale,.blk,summary,.alert').forEach((p) => {
    if (!seen(p)) return;
    const k = [...p.children].filter(seen).map((e) => [e, e.matches('nav,.move') ? e.getBoundingClientRect() : box(w, e)]).filter((x) => x[1]);
    k.forEach((a, i) => k.slice(i + 1).forEach((b) => { const x = Math.min(a[1].right, b[1].right) - Math.max(a[1].left, b[1].left), y = Math.min(a[1].bottom, b[1].bottom) - Math.max(a[1].top, b[1].top); if (x > 1 && y > 2) out.push('疊在一起（' + (p.className || p.tagName) + '）：' + a[0].textContent.trim().slice(0, 24) + ' ／ ' + b[0].textContent.trim().slice(0, 24)); }));
  });
  return out;
}
export async function run(only) {
  const o = Object.assign({ langs: LANGS, sizes: SIZES, widths: WIDTHS }, only || {}), save = { ...localStorage }, bad = {}; let n = 0;
  localStorage.clear();
  try {
    await Promise.all(o.widths.map(async (wh) => { for (const lang of o.langs) {
      const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;left:0;top:0;border:0;opacity:0.01;pointer-events:none;width:' + wh[0] + 'px;height:' + wh[1] + 'px'; document.body.appendChild(f);
      await new Promise((r) => { f.onload = r; f.src = '/index.html?lang=' + lang; });
      const w = f.contentWindow, d = w.document; await d.fonts.ready; await wait(60);
      d.documentElement.dataset.motion = 'off';
      const pages = [...d.querySelectorAll('.page')].map((p) => p.id);
      const add = (where, list) => list.forEach((t) => { (bad[t] = bad[t] || []).push(where); });
      const fill = (p) => { let a = 0, b = 0; d.querySelectorAll('#' + p + ' .panel input:not([type=radio]):not([type=checkbox])').forEach((i) => { const key = i.dataset.k || ''; const v = i.dataset.reading !== undefined ? FILL.rd[a++ % 7] : i.dataset.stored !== undefined && !key ? FILL.st[b++ % 4] : FILL.text[key] || (p === 'dials' ? '60' : p === 'meter' ? '+0.7' : p === 'battery' ? (a++ ? '02' : '7A10') : ''); if (!v) return; i.value = v; i.dispatchEvent(new w.Event('input', { bubbles: true })); i.dispatchEvent(new w.Event('change', { bubbles: true })); }); };
      for (const p of pages) {
        w.location.hash = p === 'home' ? '' : p; await wait(25); if (p !== 'home') fill(p); d.querySelectorAll('details').forEach((x) => { x.open = true; });
        for (const s of o.sizes) { d.documentElement.dataset.size = s; w.dispatchEvent(new w.Event('prefs')); await wait(12); n++; add([lang, wh[0], s, p].join(' '), look(w, lang)); }
      }
      d.querySelector('[data-settings]').click(); for (const s of o.sizes) { d.documentElement.dataset.size = s; await wait(12); const b = d.getElementById('settings').getBoundingClientRect(); if (b.left < 0 || b.top < 0 || b.right > wh[0] || b.bottom > wh[1]) add([lang, wh[0], s, '設定'].join(' '), ['設定面板超出畫面']); add([lang, wh[0], s, '設定'].join(' '), look(w, lang)); }
      add(lang, w.T.missing.map((k) => '沒有翻譯：' + k)); f.remove();
    } }));
  } finally { localStorage.clear(); Object.assign(localStorage, save); }
  return { 檢查: n, 問題: Object.entries(bad).map(([k, v]) => k + ' ← ' + v.length + '：' + v.slice(0, 3).join('、')) };
}
