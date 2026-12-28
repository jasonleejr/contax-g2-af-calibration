/* 各頁共用的畫面零件：斷行、七段顯示、照片操作台、共用步驟、偏差尺。 */
(function () {
  'use strict';
  var T = window.T;

  /* ---------- 小工具 ---------- */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function signed(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n); }
  function one(n) { var r = Math.round(n * 10) / 10; return (r < 0 ? '−' : '') + Math.abs(r).toFixed(1); }

  function size() { return { s: 0.9, l: 1.15, xl: 1.3 }[document.documentElement.dataset.size] || 1; }   // 和 style.css 的 --t 相同

  // 中文斷行時不把詞拆開，數字和後面的單位也留在同一行
  var seg = T.lang === 'zh' && window.Intl && Intl.Segmenter ? new Intl.Segmenter('zh-Hant', { granularity: 'word' }) : null;
  var TERMS = /(背蓋|回捲|捲鈕|撥桿|歸零|想歸|在漂|清空|標紅|貼上|舊版|取整|調壞|機頂|填完|填錯|擺錯|量好|存好|實拍|這步|扇窗|追著|這裡|改回)$/;   // 斷詞器不認得的詞
  function keep(root) {
    if (!seg || !root) return;
    var walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [], n;
    while ((n = walk.nextNode())) if (n.data.trim().length > 1 && !n.parentNode.closest('.w,.btn,.scale,.lcd,table,svg,textarea')) nodes.push(n);
    nodes.forEach(function (node) {
      var out = document.createDocumentFragment(), parts = [];
      Array.from(seg.segment(node.data)).forEach(function (p) {
        var last = parts[parts.length - 1], t = p.segment;
        if (last && (TERMS.test(last.slice(-2) + t) || (/^[了的著掉到]$/.test(t) && /[\u4e00-\u9fff]$/.test(last)) || /(^|[^A-Za-z])No\.? ?$/.test(last) || /\d $/.test(last) || (t === ' ' && /(\d|No\.)$/.test(last)) || (t === '.' && last === 'No'))) parts[parts.length - 1] += t; else parts.push(t);
      });
      parts.forEach(function (t) {
        if (t.trim().length < 2) { out.appendChild(document.createTextNode(t)); return; }
        var w = document.createElement('span'); w.className = 'w'; w.textContent = t.replace(/ $/, ''); out.appendChild(w);
        if (/ $/.test(t)) out.appendChild(document.createTextNode(' '));
      });
      node.parentNode.replaceChild(out, node);
    });
  }

  /* ---------- 七段顯示：斜角接縫照著相機的 LCD 畫 ---------- */
  var ON = { '0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg', '5': 'acdfg', '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
    'A': 'abcefg', 'B': 'cdefg', 'C': 'adef', 'D': 'bcdeg', 'E': 'adefg', 'F': 'aefg', '-': 'g', ' ': '' };
  var SEG = {
    a: '1,0 11,0 8.7,2.4 3.3,2.4', d: '3.3,17.6 8.7,17.6 11,20 1,20', g: '2,10 3.2,8.8 8.8,8.8 10,10 8.8,11.2 3.2,11.2',
    f: '0,.9 2.4,3.3 2.4,8.3 1.2,9.5 0,8.7', b: '12,.9 9.6,3.3 9.6,8.3 10.8,9.5 12,8.7',
    e: '0,11.3 1.2,10.5 2.4,11.7 2.4,16.7 0,19.1', c: '12,11.3 10.8,10.5 9.6,11.7 9.6,16.7 12,19.1'
  };
  function glyphs(text, ghost, cls) {
    return text.toUpperCase().split('').map(function (ch, i) {
      return '<g transform="translate(' + i * 16 + ')">' + Object.keys(SEG).map(function (k) {
        var on = (ON[ch] || '').indexOf(k) >= 0;
        return on || ghost ? '<polygon class="' + (cls || (on ? 'on' : 'off')) + '" points="' + SEG[k] + '"/>' : '';
      }).join('') + '</g>';
    }).join('');
  }
  function lcd(text, label, blink) {
    return '<div class="lcd">' + (label ? '<small>' + label + '</small>' : '') + '<svg viewBox="0 0 ' + (text.length * 16 - 4) + ' 20" role="img" aria-label="' + esc(text.trim() || T('空白')) + '"' +
      (blink ? ' class="blink"' : '') + '>' + glyphs(text, true) + '</svg></div>';
  }

  /* ---------- 照片操作台 ---------- */
  // 座標是照片上的像素：機頂照 2000 × 1457，正面照 2000 × 1333。z 是相對於「剛好填滿畫面」的倍率
  var SPOT = {
    lcd: { x: 738, y: 668, r: 128, z: 1.9 }, counter: { x: 1735, y: 484, r: 56, z: 1.9 }, 'switch': { x: 1524, y: 508, r: 70, z: 1.8 },
    shutter: { x: 1632, y: 490, r: 88, z: 1.8 }, drive: { x: 582, y: 852, r: 108, z: 1.7 }, abc: { x: 1652, y: 762, r: 60, z: 1.9 },
    index: { x: 1184, y: 812, r: 48, z: 1.8 }, back: { x: 305, y: 955, r: 84, z: 1.5 }, rewind: { x: 215, y: 1150, r: 50, z: 1.5 }, all: { x: 1000, y: 728, z: 1 },
    speed: { x: 1816, y: 614, r: 122, z: 1.7 }, comp: { x: 1562, y: 660, r: 126, z: 1.7 }, iso: { x: 486, y: 690, r: 52, z: 1.7 }, shoe: { x: 1355, y: 742, r: 150, z: 1.6 },
    aperture: { x: 985, y: 312, r: 104, z: 1.8 }, lens: { x: 830, y: 380, z: 1.35 },
    dial: { x: 703, y: 463, r: 138, z: 1.7, img: 'front' }, windows: { x: 1235, y: 330, z: 1.45, img: 'front' }
  };
  var SIZE = { top: [2000, 1457], front: [2000, 1333] };
  var WINDOWS = {
    passive: { r: [[995, 192, 128, 188], [1307, 207, 106, 180]], t: [[T('兩扇被動測距窗'), 1205, 168]] },
    active: { r: [[842, 192, 145, 188], [1599, 270, 98, 127]], t: [[T('接收'), 914, 168], [T('發射'), 1648, 246]] }
  };
  function arrow(dir, k) {   // 對焦轉盤外圍的弧形箭頭，照片就是從正面看；k 是 1 個畫面像素等於幾個照片像素
    var cw = dir === 'cw', p = SPOT.dial, r = p.r + 34, a0 = cw ? -150 : -30, a1 = cw ? -30 : -150, back = cw ? -11 : 11;
    function pt(a, q) { a = a * Math.PI / 180; return (p.x + q * Math.cos(a)).toFixed(1) + ',' + (p.y + q * Math.sin(a)).toFixed(1); }
    return '<path class="ring" style="stroke-width:' + 5 * k + '" d="M' + pt(a0, r) + ' A' + r + ',' + r + ' 0 0 ' + (cw ? 1 : 0) + ' ' + pt(a1, r) + ' M' + pt(a1 + back, r + 13 * k) + ' L' + pt(a1, r) + ' L' + pt(a1 + back, r - 13 * k) + '"/>';
  }
  function chevron(d) { return '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="' + (d < 0 ? 'M12.5 4 6.5 10l6 6' : 'M7.5 4l6 6-6 6') + '"/></svg>'; }
  function cam(name, alt, sizes) {
    var w = SIZE[name][0], h = SIZE[name][1];
    return '<div class="layer" data-l="' + name + '"><div class="cam" style="width:' + w + 'px;height:' + h + 'px"><img ' + sizes + ' width="' + w + '" height="' + h + '" loading="lazy" decoding="async" alt="' + alt + '">' +
      '<svg viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true">' + (name === 'top' ? '<g data-lcd></g>' : '') + '<g data-mark></g></svg></div></div>';
  }
  function mountPlayer(root) {
    root.innerHTML = '<div class="stage"><div class="view">' +
      cam('top', T('Contax G2 機頂'), 'src="img/top-2000.webp" srcset="img/top-1000.webp 1000w, img/top-2000.webp 2000w" sizes="(max-width: 899px) 700px, 2000px"') +
      cam('front', T('Contax G2 正面'), 'src="img/front-2000.webp" srcset="img/front-900.webp 900w, img/front-1400.webp 1400w, img/front-2000.webp 2000w" sizes="(max-width: 899px) 700px, 2000px"') +
      '</div><div class="hud"><div data-main></div><div data-count></div><div class="move">' + '<button type="button" class="btn" data-d="-1" aria-label="' + T('上一步') + '">' + chevron(-1) + '</button>' + '<button type="button" class="btn" data-d="1" aria-label="' + T('下一步') + '">' + chevron(1) + '</button></div></div></div>' +
      '<ol class="steps"></ol><div class="cap"></div><p class="sr" role="status"></p>';
    var q = function (s) { return root.querySelector(s); }, list = [], at = 0, view = q('.view');
    function draw() {   // 把鏡頭移到這一步的零件，其他地方壓暗
      var s = list[at]; if (!s || !view.clientWidth) return;
      var keys = Array.isArray(s.spot) ? s.spot : [s.spot], f = keys.length > 1 ? SPOT.all : SPOT[keys[0]], name = f.img || 'top', W = SIZE[name][0], H = SIZE[name][1];
      var w = view.clientWidth, h = view.clientHeight, k = Math.max(w / W, h / H) * f.z, x = f.x;
      if (keys[0] === 'windows') {   // 兩扇窗都要在畫面裡
        var rs = WINDOWS[s.win].r, l0 = rs[0][0], r0 = rs[1][0] + rs[1][2];
        k = Math.max(w / W, h / H, Math.min(k, (w - 48) / (r0 - l0))); x = (l0 + r0) / 2;
      }
      var tx = Math.min(0, Math.max(w - W * k, w / 2 - x * k)), ty = Math.min(0, Math.max(h - H * k, h * 0.44 - f.y * k));
      if (keys.length > 1) {   // 兩個零件要同時看到：縮到都放得下，並讓開底下的 LCD
        var ps = keys.map(function (n) { return SPOT[n]; }), room = h - q('.hud').clientHeight + 34;
        var x0 = Math.min.apply(null, ps.map(function (p) { return p.x - p.r; })), x1 = Math.max.apply(null, ps.map(function (p) { return p.x + p.r; }));
        var y0 = Math.min.apply(null, ps.map(function (p) { return p.y - p.r; })), y1 = Math.max.apply(null, ps.map(function (p) { return p.y + p.r; }));
        k = Math.min(k, (w - 28) / (x1 - x0), (room - 20) / (y1 - y0));
        tx = w / 2 - (x0 + x1) / 2 * k; ty = room / 2 - (y0 + y1) / 2 * k;
      }
      var px = 1 / k;
      root.querySelectorAll('.layer').forEach(function (l) { l.classList.toggle('on', l.getAttribute('data-l') === name); l.classList.toggle('fit', keys.length > 1); });
      var c = q('[data-l="' + name + '"] .cam'); c.style.transform = 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) scale(' + k.toFixed(4) + ')';
      var holes = '', rings = '', tags = '';
      if (keys[0] === 'windows') {
        WINDOWS[s.win].r.forEach(function (r) {
          var p = 5, x = r[0] - p, y = r[1] - p, rw = r[2] + 2 * p, rh = r[3] + 2 * p;
          holes += 'M' + x + ' ' + y + 'h' + rw + 'v' + rh + 'h' + -rw + 'z';
          rings += '<rect class="ring" style="stroke-width:' + 2.5 * px + '" x="' + x + '" y="' + y + '" width="' + rw + '" height="' + rh + '" rx="' + 9 * px + '"/>';
        });
        tags = WINDOWS[s.win].t.map(function (t) { return '<text class="tag" style="font-size:' + 18 * px * size() + 'px" x="' + t[1] + '" y="' + t[2] + '">' + t[0] + '</text>'; }).join('');
      } else keys.forEach(function (n) {
        var p = SPOT[n]; if (!p.r) return;
        holes += 'M' + (p.x - p.r) + ' ' + p.y + 'a' + p.r + ' ' + p.r + ' 0 1 0 ' + 2 * p.r + ' 0a' + p.r + ' ' + p.r + ' 0 1 0 ' + -2 * p.r + ' 0z';
        if (n !== 'dial') rings += '<circle class="ring" style="stroke-width:' + 2.5 * px + '" cx="' + p.x + '" cy="' + p.y + '" r="' + p.r + '"/>';
      });
      q('[data-l="' + name + '"] [data-mark]').innerHTML = holes ? '<g data-ring><path class="dim" fill-rule="evenodd" d="M0 0H' + W + 'V' + H + 'H0z' + holes + '"/>' + rings + tags + (s.dir ? arrow(s.dir, px) : '') + '</g>' : '';
    }
    function show(i, say) {
      at = Math.max(0, Math.min(list.length - 1, i));
      var s = list[at], main = s.main || '    ';
      q('[data-lcd]').innerHTML = '<g transform="matrix(1.606 -.2125 .35 1.675 683.5 665)">' + glyphs(main, false, 'glyph-shadow') + '</g><g transform="matrix(1.606 -.2125 .35 1.675 687.7 656.7)">' + glyphs(main, false, 'glyph') + '</g>';
      q('[data-main]').innerHTML = lcd(main, T('主 LCD'), s.blink === 'main');
      q('[data-count]').innerHTML = lcd(s.count || '00', T('計數器'), s.blink === 'count');
      draw();
      root.querySelectorAll('.steps li').forEach(function (li) {
        var g = +li.getAttribute('data-g'), head = li.classList.contains('group'), on = head ? g === s.g : +li.getAttribute('data-n') === at;
        li.classList.toggle('on', on); li.classList.toggle('off', !head && g !== s.g && g >= 0);
        if (on && !head) li.firstChild.setAttribute('aria-current', 'step'); else li.firstChild.removeAttribute('aria-current');
      });
      var pos = T('第 {0} 步，共 {1} 步', at + 1, list.length), body = '<p>' + s.t + '</p>' + (s.sub ? '<p>' + s.sub + '</p>' : '');
      q('.cap').innerHTML = '<p aria-label="' + pos + '">' + (at + 1) + ' / ' + list.length + '</p>' + body; keep(q('.cap'));
      if (say) q('[role="status"]').textContent = pos + T('。') + T.sp + s.t.replace(/<[^>]+>/g, '');
      var strip = q('.steps'), cur = q('.steps li.on:not(.group)');
      if (strip.scrollWidth > strip.clientWidth) strip.scrollTo({ left: cur.offsetLeft - strip.offsetLeft - (strip.clientWidth - cur.offsetWidth) / 2, behavior: say && document.documentElement.dataset.motion !== 'off' ? 'smooth' : 'auto' });
      q('[data-d="-1"]').disabled = at === 0; q('[data-d="1"]').disabled = at === list.length - 1;
    }
    root.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      view.classList.add('ready');
      show(b.hasAttribute('data-d') ? at + +b.getAttribute('data-d') : +b.getAttribute('data-i'), true);
    });
    root.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
      e.preventDefault(); view.classList.add('ready'); show(at + d, true);
    });
    var from = null;   // 手機可以左右滑
    q('.stage').addEventListener('touchstart', function (e) { from = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
    q('.stage').addEventListener('touchend', function (e) {
      if (from === null) return;
      var d = e.changedTouches[0].clientX - from; from = null;
      if (Math.abs(d) > 48) { view.classList.add('ready'); show(at + (d < 0 ? 1 : -1), true); }
    });
    if (window.ResizeObserver) new ResizeObserver(function () { view.classList.remove('ready'); draw(); }).observe(view); else window.addEventListener('resize', draw);
    window.addEventListener('prefs', draw);   // 文字大小改了，圖上的標籤跟著變
    return { set: function (steps) {
      var g = -1; list = steps;
      steps.forEach(function (s) { if (s.group) g++; s.g = g; });
      q('.steps').innerHTML = steps.map(function (s, i) {
        return (s.group ? '<li class="group" data-g="' + s.g + '"><button type="button" data-i="' + i + '">' + s.group + '</button></li>' : '') +
          '<li data-n="' + i + '" data-g="' + s.g + '"><button type="button" data-i="' + i + '">' + s.name + '</button><div class="body"><p>' + s.t + '</p>' + (s.sub ? '<p>' + s.sub + '</p>' : '') + '</div></li>';
      }).join('');
      root.querySelectorAll('.body').forEach(keep);
      show(0, false);
    } };
  }

  /* ---------- 共用步驟 ---------- */
  function enter(film) {   // C-10：進入手動調整模式，停在模式 I。film：裡面裝著底片（閃光燈量完要寫入時）
    return [
      { group: T('進入調整模式'), name: T('開機'), t: film ? T('主開關撥到「ON」。') : T('確認裡面沒有底片。主開關撥到「ON」。'), sub: film ? T('打開背蓋後，裡面的底片會曝光。') : '', spot: 'switch', main: 'AF  ', count: film ? '01' : '00' },
      { name: T('驅動模式'), t: T('驅動模式轉盤轉到 S、CL、CH 或自拍。'), sub: T('停在多重曝光會進不去。'), spot: 'drive', main: 'AF  ', count: '00' },
      { name: T('打開背蓋'), t: T('打開背蓋。'), spot: 'back', main: 'AF  ', count: '00' },
      { name: T('按 R 和快門'), t: T('按住機身左側下方的手動回捲鈕（R），2 秒內把快門按到底，按住 1 秒以上。'), sub: T('主 LCD 全亮後放開，計數器會閃 01。'), spot: ['rewind', 'shutter'], main: '8888', count: '01', blink: 'count' },
      { name: T('調整模式 I'), t: T('A.B.C. 撥桿撥到「OFF」。'), sub: T('這是調整模式 I。'), spot: 'abc', main: '----', count: '01', blink: 'count' }
    ];
  }
  function turnTo(no, main, sub, extra) { return Object.assign({ name: T('轉到 {0}', no), t: T('轉對焦轉盤，讓計數器顯示 {0}。', no), sub: sub, spot: 'dial', dir: 'ccw', main: main, count: no, blink: 'count' }, extra || {}); }
  function off() { return { name: T('關機'), t: T('關掉主開關，或關上背蓋。'), spot: 'all', main: 'AF  ', count: '00' }; }
  function four(v) { v = String(v === undefined || v === null || v === '' ? '--' : v).replace('−', '-'); return v !== '--' && v[0] === '-' ? '-' + ('   ' + v.slice(1)).slice(-3) : ('    ' + v).slice(-4); }   // 負號在最左邊那一位
  /* C-11：改值並存入。cfg.mode 是 1 或 3；cfg.items 是要改的項目 { no, id, from, to, up }，沒有就用 cfg.demo 示範。
     cfg.enter：前一段已經關機，要從進入調整模式開始；cfg.after(項目)：每改完一項要多做的步驟；cfg.each：每改完一項就存入一次 */
  function writeSteps(cfg) {
    var iii = cfg.mode === 3, label = iii ? 'No. ' : '', demo = !(cfg.items && cfg.items.length);
    var again = T.sp + T('關過機或關上背蓋的話，要先重新進入調整模式。');
    var out = cfg.enter ? enter(true) : [iii ? { name: T('調整模式 III'), t: T('A.B.C. 撥桿撥到「±1.0」，主開關在「ON」。'), sub: T('這是調整模式 III。') + again, spot: 'abc', main: '    ', count: '  ' }
      : { name: T('調整模式 I'), t: T('A.B.C. 撥桿在「OFF」，主開關在「ON」。'), sub: T('這是調整模式 I。') + again, spot: 'abc', main: '----', count: '01', blink: 'count' }];
    function store() {
      out.push({ group: T('存入'), name: T('轉到 {0}', label + '00'), t: T('轉到 {0}。', label + '00'), sub: T('主 LCD 顯示 0000。'), spot: 'dial', dir: 'cw', main: '0000', count: '00', blink: 'count' });
      out.push({ name: T('按快門'), t: T('按快門鈕存入。'), sub: T('主 LCD 變成 ---- 才算存好。沒做這步就關機，剛才改的全部不算。'), spot: 'shutter', main: '----', count: '00', blink: 'count' });
    }
    (demo ? [cfg.demo] : cfg.items).forEach(function (w) {
      var no = String(w.no), knows = w.from !== undefined, name = label + no, one = !w.any;   // any：示範時不指定項目
      out.push({ group: w.any ? T('要修改的項目') : demo ? name : name + '<span>' + (w.id ? '<i>' + w.id + T('，') + '</i>' : '') + (knows ? w.from + ' → ' + w.to : T('寫 {0}', w.to)) + '</span>', name: one ? T('轉到 {0}', name) : T('轉到該項目'),
        t: one ? T('轉對焦轉盤到 {0}。', name) : T('轉對焦轉盤，選到要改的項目。'), sub: knows ? T('主 LCD 應該顯示 {0}。', w.from) : one && !demo ? T('改之前先抄下主 LCD 上的現有值。') : '', spot: 'dial', dir: 'ccw', main: four(w.from), count: no, blink: 'count' });
      out.push({ name: T('開始修改'), t: T('主開關「ON」→「AEL」。'), sub: T('換成數值在閃。'), spot: 'switch', main: four(w.from), count: no, blink: 'main' });
      out.push({ name: demo ? T('修改數值') : T('改為 {0}', w.to), t: demo ? T('轉對焦轉盤，改成算出來的值。') : T('轉對焦轉盤，改成 {0}。', w.to), sub: w.hint ? w.hint : demo || w.up === undefined ? T('從正面看，順時針變小，逆時針變大。') : (w.up ? T('數值要變大：從正面看，逆時針。') : T('數值要變小：從正面看，順時針。')),
        spot: 'dial', dir: w.up ? 'ccw' : 'cw', main: four(w.to), count: no, blink: 'main' });
      out.push({ name: T('確認'), t: T('主開關撥回「ON」。'), sub: T('沒撥回就轉轉盤，剛改的值會跑掉。'), spot: 'switch', main: four(w.to), count: no, blink: 'count' });
      if (cfg.after) out.push(Object.assign({ main: four(w.to), count: no, blink: 'count' }, cfg.after(w)));
      if (cfg.each) store();
    });
    if (!cfg.each) store();
    out.push(off());
    return out;
  }

  /* ---------- 偏差尺 ---------- */
  function scale(pos, ticks, band, cls) {   // pos、band：−1 到 1
    var p = Math.max(-1, Math.min(1, pos)), off = Math.abs(pos) > 1 ? ' off ' + (pos > 0 ? 'r' : 'l') : '';
    return '<div class="scale" aria-hidden="true"><div class="band" style="left:' + (50 - band * 48) + '%;width:' + band * 96 + '%"></div><div class="tick zero" style="left:50%"></div>' +
      ticks.map(function (t) { return '<div class="tick' + (t[2] ? ' tight' : '') + '" style="left:' + (50 + t[0] * 48) + '%"><span>' + t[1] + '</span></div>'; }).join('') +
      '<div class="needle ' + cls + off + '" style="left:' + (50 + p * 48) + '%"></div></div>';
  }

  window.UI = { esc: esc, size: size, signed: signed, one: one, keep: keep, lcd: lcd, mountPlayer: mountPlayer, enter: enter, turnTo: turnTo, off: off, writeSteps: writeSteps, scale: scale, four: four };
})();
