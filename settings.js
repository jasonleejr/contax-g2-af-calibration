/* 設定：語言、文字大小、對比、動畫。存在瀏覽器裡，index.html 開頭會在畫面出現前套用。 */
(function () {
  'use strict';
  var root = document.documentElement, box = document.getElementById('settings'), prefs = window.PREFS, KEY = 'contax-ui';
  function save() { try { localStorage.setItem(KEY, JSON.stringify(prefs)); return true; } catch (e) { return false; } }
  function mark() {
    var now = { lang: root.dataset.lang, size: root.dataset.size, contrast: root.dataset.contrast, motion: root.dataset.motion };
    box.querySelectorAll('input').forEach(function (i) { i.checked = now[i.name] === i.value; });
  }
  function open() { mark(); if (box.showModal) box.showModal(); else box.setAttribute('open', ''); }
  function close() { if (box.close) box.close(); else box.removeAttribute('open'); }
  document.querySelector('[data-settings]').addEventListener('click', open);
  box.addEventListener('click', function (e) {
    var r = box.getBoundingClientRect(), out = e.target === box && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
    if (out || e.target.closest('[data-close]')) close();
  });
  box.addEventListener('change', function (e) {
    var k = e.target.name, v = e.target.value;
    prefs[k] = v;
    if (k !== 'lang') { save(); root.dataset[k] = v; window.dispatchEvent(new Event('prefs')); return; }
    try { sessionStorage.setItem(KEY, String(window.scrollY)); } catch (err) { /* 無妨 */ }
    var url = location.pathname + (save() ? '' : '?lang=' + v) + location.hash;   // 存不了設定時，改用網址帶語言
    if (url === location.pathname + location.search + location.hash) location.reload(); else location.replace(url);
  });
  // 換語言會重新載入：回到原來的位置，設定留著打開
  var y = null;
  try { y = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); } catch (e) { /* 無妨 */ }
  if (y !== null) { open(); window.addEventListener('load', function () { window.scrollTo({ top: +y, behavior: 'instant' }); }); }
})();
