/* 畫面。所有計算都在 core.js。 */
(function () {
  'use strict';
  var AF = window.AF, $ = function (id) { return document.getElementById(id); };
  var KEY = 'g2af-v4', OLD = 'g2af-guide-v3';

  /* ---------- 小工具 ---------- */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function signed(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n); }
  function one(n) { var r = Math.round(n * 10) / 10; return (r < 0 ? '−' : '') + Math.abs(r).toFixed(1); }
  function lensOf() { return AF.LENSES.filter(function (l) { return l.id === state.lens; })[0]; }
  function step(n) { return Math.abs(n) + ' 階'; }
  function dayName(t) { if (!t) return '舊紀錄'; var d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate(); }
  function len(m) { var mm = Math.abs(m) * 1000; return mm < 10 ? Math.max(1, Math.round(mm)) + ' mm' : mm < 100 ? (mm / 10).toFixed(1) + ' cm' : Math.round(mm / 10) + ' cm'; }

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
    return '<div class="lcd">' + (label ? '<small>' + label + '</small>' : '') + '<svg viewBox="0 0 ' + (text.length * 16 - 4) + ' 20" role="img" aria-label="' + esc(text.trim() || '空白') + '"' +
      (blink ? ' class="blink"' : '') + '>' + glyphs(text, true) + '</svg></div>';
  }

  /* ---------- 狀態 ---------- */
  function fresh() { return { v: 4, sys: 'passive', lens: '45', readings: {}, stored: {}, orig: {}, confirmed: {}, follow: false, rounds: [], fix21: false }; }
  function migrate() {
    var s = fresh(), o;
    try { o = JSON.parse(localStorage.getItem(OLD) || 'null'); } catch (e) { o = null; }
    if (!o || !o.rounds) return s;
    s.sys = o.sys === 'active' ? 'active' : 'passive';
    Object.keys(o.backup || {}).forEach(function (no) { if (o.backup[no]) s.orig[no] = s.stored[no] = o.backup[no]; });
    ['passive', 'active'].forEach(function (k) { var c = (o.cur || {})[k] || {}; Object.keys(c).forEach(function (no) { if (c[no]) s.stored[no] = c[no]; }); });
    (o.rounds.passive || []).forEach(function (rd) {
      var ev = {}, st = {};
      rd.rows.forEach(function (r) { ev[r.no] = r.reading; st[r.no] = r.stored; });
      var rows = roundRows(AF.evaluate('passive', ev, st));
      if (rows.length) s.rounds.push({ t: 0, sys: 'passive', rows: rows, before: {} });
    });
    s.fix21 = (o.rounds.active || []).some(function (rd) { return rd.rows.some(function (r) { return r.no === 21 && r.write; }); });
    return s;
  }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s && s.v === 4 && AF.SYS[s.sys] && Array.isArray(s.rounds)) return Object.assign(fresh(), s);
    } catch (e) { /* 沒有儲存空間也能用 */ }
    return migrate();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 同上 */ } }
  function roundRows(ev) {
    return ev.measured.filter(function (o) { return o.zero !== undefined && o.known && o.state !== 'recheck'; }).map(function (o) {
      return { no: o.no, m: Math.round(o.m), was: o.storedHex, zero: Math.round(o.zero * 100) / 100 };
    });
  }
  var state = load();
  function current() {
    return AF.evaluate(state.sys, state.readings, state.stored, { past: AF.pastOfToday(state.rounds, state.sys, Date.now()), confirmed: state.confirmed, follow: state.follow });
  }

  /* ---------- 照片操作台 ---------- */
  // 座標是照片上的像素（機頂照 2000 × 1457；另外兩張 1000 × 728）
  var SPOT = {
    lcd: { x: 738, y: 668, z: 2.7 }, counter: { x: 1735, y: 484, r: 46, z: 2.4 }, 'switch': { x: 1524, y: 508, r: 62, z: 2.2 },
    shutter: { x: 1632, y: 490, r: 84, z: 2.1 }, drive: { x: 582, y: 852, r: 98, z: 2 }, abc: { x: 1652, y: 762, r: 52, z: 2.3 },
    index: { x: 1184, y: 812, r: 44, z: 2.2 }, back: { x: 305, y: 955, r: 78, z: 1.7 }, rewind: { x: 215, y: 1150, r: 44, z: 1.7 }, all: { x: 1000, y: 728, z: 1 }
  };
  function arrow(dir) {   // 對焦轉盤外圍的弧形箭頭，照片就是從正面看
    var cw = dir === 'cw', cx = 500, cy = 422, r = 132, a0 = cw ? -150 : -30, a1 = cw ? -30 : -150;
    function pt(a, q) { a = a * Math.PI / 180; return (cx + q * Math.cos(a)).toFixed(1) + ',' + (cy + q * Math.sin(a)).toFixed(1); }
    var back = cw ? -13 : 13;
    return '<path class="ring" d="M' + pt(a0, r) + ' A' + r + ',' + r + ' 0 0 ' + (cw ? 1 : 0) + ' ' + pt(a1, r) + '"/><path class="ring" d="M' + pt(a1 + back, r + 17) + ' L' + pt(a1, r) + ' L' + pt(a1 + back, r - 17) + '"/>';
  }
  function mountPlayer(root) {
    root.innerHTML = '<div class="stage"><div class="view">' +
      '<div class="layer" data-l="top"><div class="cam"><img src="img/top-2000.webp" width="2000" height="1457" loading="lazy" decoding="async" alt="Contax G2 機頂">' +
        '<svg viewBox="0 0 2000 1457" aria-hidden="true"><g data-lcd></g><g data-ring></g></svg></div></div>' +
      '<div class="layer" data-l="dial"><img src="img/dial-1000.webp" width="1000" height="728" loading="lazy" decoding="async" alt="機身正面的對焦轉盤"><svg viewBox="0 0 1000 728" aria-hidden="true"><g data-arrow></g></svg></div>' +
      '<div class="layer" data-l="windows"><img src="img/windows-1000.webp" width="1000" height="728" loading="lazy" decoding="async" alt="機身正面的測距窗"><svg viewBox="0 0 1000 728" aria-hidden="true"><g data-win></g></svg></div>' +
      '</div><div class="readout"><div data-main></div><div data-count></div><div class="move"><button type="button" class="btn" data-d="-1" aria-label="上一步">←</button><button type="button" class="btn" data-d="1" aria-label="下一步">→</button></div></div></div><ol class="steps"></ol>';
    var q = function (s) { return root.querySelector(s); }, list = [], at = 0;
    function show(i, focus) {
      at = Math.max(0, Math.min(list.length - 1, i));
      var s = list[at], spots = (Array.isArray(s.spot) ? s.spot : [s.spot]), layer = s.layer || 'top';
      root.querySelectorAll('.layer').forEach(function (l) { l.classList.toggle('on', l.getAttribute('data-l') === layer); });
      if (layer === 'top') {
        var f = spots.length > 1 ? SPOT.all : SPOT[spots[0]], z = f.z;
        var tx = Math.min(0, Math.max(100 - z * 100, 50 - z * f.x / 20)), ty = Math.min(0, Math.max(100 - z * 100, 50 - z * f.y / 14.57));
        q('.cam').style.transform = 'translate(' + tx.toFixed(2) + '%,' + ty.toFixed(2) + '%) scale(' + z + ')';
        q('[data-ring]').innerHTML = spots.map(function (k) { var p = SPOT[k]; return p.r ? '<circle class="ring" style="stroke-width:' + (2.6 / z).toFixed(2) + '" cx="' + p.x + '" cy="' + p.y + '" r="' + p.r + '"/>' : ''; }).join('');
      }
      if (layer === 'dial') q('[data-arrow]').innerHTML = s.dir ? arrow(s.dir) : arrow('cw') + '';
      if (layer === 'windows') q('[data-win]').innerHTML = (state.sys === 'passive'
        ? [[250, 120, 126, 184], [556, 134, 104, 176]] : [[100, 120, 142, 184], [842, 196, 96, 124]]).map(function (r) {
          return '<rect class="ring" x="' + r[0] + '" y="' + r[1] + '" width="' + r[2] + '" height="' + r[3] + '" rx="10"/>'; }).join('') +
          (state.sys === 'passive' ? '<text class="ring-tag" x="466" y="92" text-anchor="middle">兩扇被動測距窗</text>' : '<text class="ring-tag" x="171" y="92" text-anchor="middle">接收</text><text class="ring-tag" x="890" y="168" text-anchor="middle">發射</text>');
      var main = s.main || '    ';
      q('[data-lcd]').innerHTML = '<g transform="matrix(1.606 -.2125 .35 1.675 683.5 665)">' + glyphs(main, false, 'glyph-shadow') + '</g><g transform="matrix(1.606 -.2125 .35 1.675 687.7 656.7)">' + glyphs(main, false, 'glyph') + '</g>';
      q('[data-main]').innerHTML = lcd(main, '主 LCD', s.blink === 'main');
      q('[data-count]').innerHTML = lcd(s.count || '00', '計數器', s.blink === 'count');
      var btns = root.querySelectorAll('.steps button');
      btns.forEach(function (b, k) { if (k === at) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
      q('[data-d="-1"]').disabled = at === 0; q('[data-d="1"]').disabled = at === list.length - 1;
      if (focus && btns[at]) {   // 手機上照片固定在頂端，讓目前這一步留在照片下方
        var r = btns[at].getBoundingClientRect(), top = window.innerWidth < 700 && window.innerHeight > 500 ? q('.stage').getBoundingClientRect().height : 0;
        if (r.top < top || r.bottom > window.innerHeight) window.scrollBy({ top: r.top - top - 12 });
      }
    }
    root.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-d')) show(at + +b.getAttribute('data-d'), true);
      else if (b.hasAttribute('data-i')) show(+b.getAttribute('data-i'), false);
    });
    return { set: function (steps, keep) {
      list = steps;
      q('.steps').innerHTML = steps.map(function (s, i) {
        return (s.group ? '<li class="group">' + s.group + '</li>' : '') + '<li><button type="button" data-i="' + i + '"><span>' + s.t + (s.sub ? '<em>' + s.sub + '</em>' : '') + '</span></button></li>';
      }).join('');
      show(keep ? at : 0, false);
    } };
  }

  function readSteps() {
    var sys = AF.SYS[state.sys], p = state.sys === 'passive', ds = sys.rows.map(function (r) { return r.id; });
    return [
      { t: '確認裡面沒有底片。主開關撥到「ON」。', spot: 'switch', main: 'AF  ', count: '00' },
      { t: '驅動模式轉盤轉到 S、CL、CH 或自拍。', sub: '停在多重曝光會進不去。', spot: 'drive', main: 'AF  ', count: '00' },
      { t: '打開背蓋。', spot: 'back', main: 'AF  ', count: '00' },
      { t: '按住機身左側下方的手動回捲鈕（R），2 秒內把快門按到底，按住 1 秒以上。', sub: '主 LCD 全亮後放開，計數器會閃 01。', spot: ['rewind', 'shutter'], main: '8888', count: '01', blink: 'count' },
      { t: 'A.B.C. 撥桿撥到「OFF」。', sub: '這是調整模式 I。', spot: 'abc', main: '----', count: '01', blink: 'count' },
      { t: '轉對焦轉盤，讓計數器顯示 ' + sys.item + '。', sub: '從正面看，逆時針變大。', layer: 'dial', dir: 'ccw', main: p ? '54AF' : '02E0', count: sys.item, blink: 'count' },
      { t: '相機上腳架，正對牆上的圖表。距離從圖表量到機頂的 <svg class="idx" viewBox="0 0 30 16" role="img" aria-label="距離基準"><circle cx="15" cy="8" r="6"/><path d="M1 8h28"/></svg> 記號。', sub: '圖表用高對比的黑白直條紋，不要反光。', spot: 'index', main: p ? '54AF' : '02E0', count: sys.item, blink: 'count' },
      { t: p ? '圖表對準這兩扇窗。' : '圖表對準發射窗和接收窗。', sub: '測距看的是窗，不是鏡頭。別讓手或背帶擋到。', layer: 'windows', main: p ? '54AF' : '02E0', count: sys.item, blink: 'count' },
      { t: '抄下四位讀數。四個距離都量：' + ds.join('、') + '&nbsp;m。', sub: '最後一位會跳，記成 54AX 就好。FFFF 是沒量到，略過。', spot: 'lcd', main: p ? '54AF' : '02E0', count: sys.item, blink: 'count' },
      { t: 'A.B.C. 撥桿撥到「±1.0」，轉到 No. ' + sys.rows[0].no + '–' + sys.rows[3].no + '，抄下現有值。', sub: '只看不改：主開關留在 ON，不要按快門。這四個值也是你的備份。', spot: 'abc', main: '  FA', count: String(sys.rows[0].no), blink: 'count' }
    ];
  }
  function writeSteps(ev) {
    var items = ev.writes.length ? ev.writes.map(function (o) { return { no: o.no, id: o.row.id, from: o.storedHex, to: AF.hex8(o.next), up: o.change > 0 }; }) : null;
    var out = [{ t: 'A.B.C. 撥桿撥到「±1.0」，主開關在「ON」。', sub: '這是調整模式 III。', spot: 'abc', main: '----', count: '01', blink: 'count' }];
    (items || [{ no: ev.sys.rows[0].no, id: ev.sys.rows[0].id, demo: true }]).forEach(function (w) {
      var no = String(w.no);
      out.push({ group: w.demo ? '每個要改的項目，重複這四步' : 'No. ' + no + '（' + w.id + ' m）　<code>' + w.from + '</code> → <code>' + w.to + '</code>',
        t: '轉對焦轉盤到 No. ' + (w.demo ? '要改的項目' : no) + '。', sub: w.demo ? '' : '主 LCD 應該顯示 ' + w.from + '。', layer: 'dial', dir: 'ccw', main: '  ' + (w.from || '--'), count: no, blink: 'count' });
      out.push({ t: '主開關「ON」→「AEL」。', sub: '換成數值在閃。', spot: 'switch', main: '  ' + (w.from || '--'), count: no, blink: 'main' });
      out.push({ t: w.demo ? '轉對焦轉盤，改成算出來的值。' : '轉對焦轉盤，改成 ' + w.to + '。', sub: w.demo ? '從正面看，順時針變小，逆時針變大。' : (w.up ? '數值要變大：從正面看，逆時針。' : '數值要變小：從正面看，順時針。'),
        layer: 'dial', dir: w.demo || !w.up ? 'cw' : 'ccw', main: '  ' + (w.to || '--'), count: no, blink: 'main' });
      out.push({ t: '主開關撥回「ON」。', sub: '沒撥回就轉轉盤，剛改的值會跑掉。', spot: 'switch', main: '  ' + (w.to || '--'), count: no, blink: 'count' });
    });
    out.push({ group: '存入', t: '轉到 No. 00。', sub: '主 LCD 顯示 0000。', layer: 'dial', dir: 'cw', main: '0000', count: '00', blink: 'count' });
    out.push({ t: '按快門鈕存入。', sub: '主 LCD 變成 ---- 才算存好。沒做這步就關機，剛才改的全部不算。', spot: 'shutter', main: '----', count: '00', blink: 'count' });
    out.push({ t: '關掉主開關，或關上背蓋。', spot: 'all', main: 'AF  ', count: '00' });
    return out;
  }

  /* ---------- 計算區 ---------- */
  function drawControls() {
    $('seg-sys').innerHTML = '<legend>系統</legend>' + ['passive', 'active'].map(function (k) {
      return '<label><input type="radio" name="sys" value="' + k + '"' + (state.sys === k ? ' checked' : '') + '><span>' + AF.SYS[k].name + '　' + AF.SYS[k].item + '</span></label>'; }).join('');
    $('seg-lens').innerHTML = '<legend>你最長的鏡頭</legend>' + AF.LENSES.map(function (l) {
      return '<label><input type="radio" name="lens" value="' + l.id + '"' + (state.lens === l.id ? ' checked' : '') + ' aria-label="' + l.name + '"><span>' + l.id + 'mm</span></label>'; }).join('');
    $('seg-lens').hidden = state.sys === 'active';
  }
  function drawPoints() {
    var sys = AF.SYS[state.sys];
    $('points').innerHTML = sys.rows.map(function (r) {
      return '<div class="pt" data-no="' + r.no + '"><div class="pt-d">' + r.id + '<i>m</i><small>No. ' + r.no + '</small></div><div class="pt-out"></div>' +
        '<div class="pt-in"><label>' + sys.item + ' 讀數<input id="rd-' + r.no + '" data-reading="' + r.no + '" autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="characters" enterkeyhint="next" placeholder="基準 ' + AF.toHex(r.ref, 4) + '" value="' + esc(state.readings[r.no] || '') + '" aria-describedby="g-' + r.no + '"></label>' +
        '<label>現有值<input id="st-' + r.no + '" data-stored="' + r.no + '" maxlength="2" autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="characters" enterkeyhint="next" placeholder="--" value="' + esc(state.stored[r.no] || '') + '" aria-describedby="g-' + r.no + '"></label></div>' +
        '<div class="pt-g" id="g-' + r.no + '"></div></div>';
    }).join('');
  }

  function scale(pos, ticks, band, cls) {   // pos、band：−1 到 1
    var p = Math.max(-1, Math.min(1, pos)), off = Math.abs(pos) > 1 ? ' off ' + (pos > 0 ? 'r' : 'l') : '';
    return '<div class="scale" aria-hidden="true"><div class="band" style="left:' + (50 - band * 48) + '%;width:' + band * 96 + '%"></div><div class="tick zero" style="left:50%"></div>' +
      ticks.map(function (t) { return '<div class="tick" style="left:' + (50 + t[0] * 48) + '%"><span>' + t[1] + '</span></div>'; }).join('') +
      '<div class="needle ' + cls + off + '" style="left:' + (50 + p * 48) + '%"></div></div>';
  }
  function gauge(o) {
    var lens = lensOf();
    if (state.sys === 'active') {
      return scale(o.gap * AF.STEP / 40,   // 主動的 X 是「基準 − 讀數」，正值一樣代表偏遠
         [[-0.25, '10'], [0.25, '10'], [-0.75, '30'], [0.75, '30']], 0.25, o.state === 'ok' ? 'good' : 'bad');
    }
    var v = AF.lensVerdict(o, lens);
    if (!v) return '';
    var max = lens.wide * 3.2, ticks = [];
    AF.STOPS.forEach(function (s) { if (s >= lens.wide && s <= max) { var t = (s === lens.wide ? 'f/' : '') + s; ticks.push([s / max, t], [-s / max, t]); } });
    return scale((o.gap > 0 ? 1 : -1) * v.n / max, ticks, lens.wide / max, v.sharp ? 'good' : 'bad');
  }
  function where(o) {
    if (o.focus === Infinity) return '看成無限遠以外';
    var d = o.focus - o.row.d;
    if (Math.abs(d) < 0.0005) return '剛好對在 ' + o.row.id + ' m';
    return '看成 ' + o.focus.toFixed(o.row.d <= 1 && o.focus < 3 ? 3 : 2) + ' m，' + (state.sys === 'active' ? '偏' + (d > 0 ? '遠 ' : '近 ') : '合焦偏' + (d > 0 ? '後 ' : '前 ')) + len(d);
  }
  function describe(o) {
    var lens = lensOf(), w = [];
    if (o.state === 'error') return '<p class="bad">' + esc(o.error) + '</p>';
    if (o.state === 'failed') return '<p class="bad">FFFF 代表相機沒量到。加強光線和圖表對比，再讀一次。</p>';
    if (o.state === 'swapped') return '<p class="bad">這比較像 ' + o.other.id + ' m 的讀數。</p><p>' + (state.sys === 'active' && o.no === 21 ? '主動這一點要在 1.50 m 量。在 2.00 m 讀到 0140 上下是正常的。' : '檢查是不是填錯格，或距離擺錯。') + '</p>';
    if (o.state === 'range') return '<p class="bad">超出可調範圍（±2033）。</p><p>先確認讀數和現有值沒抄錯。都對的話，手冊的處置是更換 AF 模組。</p>';
    if (o.state === 'recheck') return '<p class="bad">和' + (o.against === 'today' ? '今天稍早的讀數' : '其他距離') + '差了 ' + Math.abs(Math.round(o.off)) + ' 階，多半是這次沒量好。</p><p>先不要寫。重擺距離再讀一次；數字還是一樣，就按右邊的「重讀過了」。</p>';
    if (o.followed) return '<p>沒有量，跟著其他距離一起移動 ' + step(o.change) + '。</p>';
    if (o.state !== 'ok' && o.state !== 'write') return '';
    w.push('<p>' + where(o) + '</p>');
    var extra = [];
    if (state.sys === 'passive') {
      var v = AF.lensVerdict(o, lens);
      if (!v) extra.push(lens.id + 'mm 最近只到 ' + lens.near + ' m，用不到這一點');
      else if (v.sharp) extra.push(lens.name + ' 全開也看不出來');
      else extra.push(v.stop ? lens.id + 'mm 要縮到 f/' + v.stop + ' 才清楚' : lens.id + 'mm 縮到 f/22 也不清楚');
    } else extra.push('和基準差 ' + Math.abs(Math.round(o.gap * AF.STEP)) + '，容許 10');
    if (o.dropped) extra.push('和今天稍早的讀數差太多，只採用這次的');
    if (o.used > 1) extra.push('今天 ' + o.used + ' 次讀數平均');
    if (o.state === 'write' && o.known && o.used === 1 && o.manualNext !== o.next) extra.push('手冊取整數是 ' + AF.hex8(o.manualNext));
    w.push('<p>' + extra.join('；') + '。</p>');
    return w.join('');
  }
  function result(o) {
    if (o.state === 'write' && o.known) return lcd(AF.hex8(o.next)) + '<div>' + o.storedHex + ' → ' + AF.hex8(o.next) + ' (' + signed(o.change) + ')</div>';
    if (o.state === 'write') return '<div class="bad">現有值 ' + signed(o.change) + '</div><div>填入現有值才能算出要寫什麼</div>';
    if (o.state === 'ok') return '<div class="good">到位，不用動</div>';
    if (o.state === 'recheck') return '<button type="button" class="btn" data-confirm="' + o.no + '">重讀過了</button>';
    return '';
  }

  function verdict(ev) {
    var lens = lensOf(), h = '', p = [], btn = '', n = ev.writes.length;
    if (!ev.measured.length && !ev.blocked.length) return '<p>填一個距離就會開始算，不用等四個都填完。</p>';
    if (ev.blocked.length) h = '先處理標紅的 ' + ev.blocked.length + ' 個距離';
    else if (ev.needStored.length) h = '還差現有值';
    else if (n) h = '要改 ' + n + ' 項';
    else h = ev.live.length === 4 ? '四個距離都到位' : '量過的距離都到位';
    if (ev.needStored.length && !ev.blocked.length) p.push('現有值在調整模式 III 的 No. ' + ev.needStored.map(function (o) { return o.no; }).join('、') + '。只有確定從沒調過的相機才是 00。');
    if (ev.together) p.push('這幾個距離一起往' + (ev.shift > 0 ? '遠' : '近') + '偏了約 ' + Math.abs(ev.shift).toFixed(0) + ' 階。這是整個零點在漂，不是某個距離壞掉。');
    if (n && !ev.blocked.length && state.sys === 'passive') {
      var vs = ev.writes.map(function (o) { return AF.lensVerdict(o, lens); }).filter(Boolean);
      if (vs.length && vs.every(function (v) { return v.sharp; })) { h = '差距都在景深內'; p.push('以 ' + lens.name + ' 來說，全開也看不出來，不改也可以。想歸零的話，要改 ' + n + ' 項。'); }
    }
    if (!n && !ev.needStored.length && !ev.blocked.length) p.push('剩下的差距是讀數本身的浮動，再調也不會更準。');
    var blank = ev.rows.filter(function (o) { return (o.state === 'empty' || o.followed) && o.known; });
    if (state.sys === 'passive' && blank.length && ev.live.length && (state.follow || Math.abs(ev.shift) > 2)) btn += '<label class="check"><input type="checkbox" id="follow"' + (state.follow ? ' checked' : '') + '><span>沒量的 ' + blank.map(function (o) { return o.row.id; }).join('、') + ' m 跟著一起移動。四個距離通常一起漂，趕時間時可以只量一個。</span></label>';
    btn += '<div class="btns">' + (n && !ev.blocked.length ? '<a class="btn solid" href="#write">看寫入步驟</a>' : '') +
      (!n && !ev.blocked.length && !ev.needStored.length ? '<button type="button" class="btn solid" data-act="record">記下這次讀數</button>' : '') +
      '<button type="button" class="btn text" data-act="clear">清空讀數</button></div>';
    return '<h3>' + h + '</h3>' + p.map(function (x) { return '<p>' + x + '</p>'; }).join('') + btn;
  }

  var players = {};
  function update() {
    var ev = current();
    ev.rows.forEach(function (o) {
      var el = document.querySelector('.pt[data-no="' + o.no + '"]'); if (!el) return;
      var shown = (o.state === 'ok' || o.state === 'write') && !o.followed;
      el.querySelector('.pt-g').innerHTML = (shown ? gauge(o) : '') + describe(o);
      el.querySelector('.pt-out').innerHTML = result(o);
      [['reading', 'rd-'], ['stored', 'st-']].forEach(function (f) {
        var i = $(f[1] + o.no); if (o.state === 'error' && o.field === f[0]) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); });
    });
    $('verdict').innerHTML = verdict(ev);
    var n = ev.writes.length, go = n && !ev.blocked.length;
    $('write-lead').textContent = go ? '要改 ' + n + ' 項：' + ev.writes.map(function (o) { return 'No. ' + o.no + ' 寫 ' + AF.hex8(o.next); }).join('，') + '。' : '算出要改的值之後，這裡會換成你的數字。';
    var shape = JSON.stringify([state.sys, go ? ev.writes.map(function (o) { return [o.no, o.storedHex, o.next]; }) : 0]);
    if (players.shape !== shape) { players.shape = shape; players.write.set(writeSteps(go ? ev : { sys: ev.sys, writes: [] })); }
    $('write-after').innerHTML = go ? '<div class="btns"><button type="button" class="btn solid" data-act="record">存好了，記下這次</button></div><p class="small" style="margin-top:12px">現有值會換成剛寫的值，讀數清空。想確認就再量一輪，會和這次一起平均。</p>' : '';
    save();
  }

  function drawNote() {
    var el = $('sys-note'), t = '';
    if (state.sys === 'active') t = '第三點在 <strong>1.50 m</strong> 量，不是手冊印的 2.00 m（<a href="#fix150">原因</a>）。主動 AF 只負責先抓個大概，差 10 以內就不要動。' +
      (state.fix21 ? ' <strong>你用舊版寫過 No. 21，那個值是錯的，請改回原本的值。</strong>' : '');
    el.innerHTML = t; el.hidden = !t;
  }

  /* ---------- 紀錄 ---------- */
  function record() {
    var ev = current(), rows = roundRows(ev), before = {};
    if (!rows.length && !ev.writes.length) return;
    ev.writes.forEach(function (o) {
      before[o.no] = o.storedHex;
      if (!state.orig[o.no]) state.orig[o.no] = o.storedHex;
      state.stored[o.no] = AF.hex8(o.next);
    });
    ev.rows.forEach(function (o) { if (o.known && !state.orig[o.no]) state.orig[o.no] = o.storedHex; });
    state.rounds.push({ t: Date.now(), sys: state.sys, rows: rows, before: before });
    ev.rows.forEach(function (o) { delete state.readings[o.no]; delete state.confirmed[o.no]; });
    state.follow = false;
    drawPoints(); update(); drawLog();
    $('log').scrollIntoView();
  }
  function logText() {
    var out = ['Contax G2 AF 校正紀錄'];
    ['passive', 'active'].forEach(function (k) {
      var ss = AF.sessions(state.rounds, k); if (!ss.length) return;
      out.push('', AF.SYS[k].name);
      AF.SYS[k].rows.forEach(function (r) { out.push('No. ' + r.no + '（' + r.id + ' m）原本 ' + (state.orig[r.no] || '--').toUpperCase() + '，現在 ' + (state.stored[r.no] || '--').toUpperCase()); });
      ss.forEach(function (s) { out.push(dayName(s.t) + ' 還原後偏差（階）：' + AF.SYS[k].rows.map(function (r) { return r.id + ' m ' + (s.mean[r.no] === undefined ? '--' : one(s.mean[r.no])); }).join('，')); });
    });
    return out.join('\n');
  }
  function drawLog() {
    $('log').hidden = !state.rounds.length;
    if (!state.rounds.length) { $('log-body').innerHTML = ''; return; }
    var html = '';
    ['passive', 'active'].forEach(function (k) {
      var ss = AF.sessions(state.rounds, k), sys = AF.SYS[k]; if (!ss.length) return;
      var lt = AF.longTerm(state.rounds, k), many = lt.filter(function (x) { return x.value !== undefined; });
      html += '<div class="scroll" style="margin-top:26px"><table><caption>' + sys.name + '</caption><thead><tr><th scope="col">階</th>' + sys.rows.map(function (r) { return '<th scope="col">' + r.id + ' m</th>'; }).join('') + '</tr></thead><tbody>' +
        ss.map(function (s) { return '<tr><td>' + dayName(s.t) + '</td>' + sys.rows.map(function (r) { return '<td>' + (s.mean[r.no] === undefined ? '' : one(s.mean[r.no])) + '</td>'; }).join('') + '</tr>'; }).join('') +
        '<tr><td>原本的值</td>' + sys.rows.map(function (r) { return '<td>' + esc((state.orig[r.no] || '--').toUpperCase()) + '</td>'; }).join('') + '</tr>' +
        '<tr class="sum"><td>現在的值</td>' + sys.rows.map(function (r) { return '<td>' + esc((state.stored[r.no] || '--').toUpperCase()) + '</td>'; }).join('') + '</tr>' +
        (many.length ? '<tr class="sum"><td>歷次平均</td>' + lt.map(function (x) { return '<td>' + (x.hex || '--') + '</td>'; }).join('') + '</tr>' : '') + '</tbody></table></div>';
      if (many.length) {
        var w = Math.max.apply(null, many.map(function (x) { return x.worst; }));
        html += '<p style="margin-top:16px">寫入「歷次平均」那一列，到目前為止最差的一天也只偏 ' + w.toFixed(0) + ' 階。零點會漂的相機，這比追著當天的讀數改更耐用。</p>';
      } else if (k === 'passive') html += '<p class="small" style="margin-top:14px">數字是把現有值還原後的偏差。隔天再量一次，這裡會多一列「歷次平均」。</p>';
    });
    html += '<div class="btns"><button type="button" class="btn" data-act="copy">複製紀錄</button><button type="button" class="btn text" data-act="undo">撤回上一筆</button><button type="button" class="btn text" data-act="wipe">全部清除</button></div><div id="log-extra"></div>';
    $('log-body').innerHTML = html;
  }

  /* ---------- 三天的實例 ---------- */
  function drawDrift() {
    var days = [['12/6', [-19.5, -20.9, -23.4]], ['12/7', [-16.4, -17.9, -17.1, -17.9]], ['12/11', [-29.4, -26.4, -28.6, -25.8]]], ids = ['0.50', '1.00', '2.00', '2.95'];
    function x(v) { return (v + 32) / 20 * 100; }
    $('drift').insertAdjacentHTML('beforeend', days.map(function (d) {
      var m = d[1].reduce(function (a, b) { return a + b; }, 0) / d[1].length;
      return '<div class="day"><span>' + d[0] + '</span><div class="plot"><u style="left:' + x(m) + '%"></u><b style="left:' + x(Math.max.apply(null, d[1])) + '%">' + one(m) + '</b>' +
        d[1].map(function (v, i) { return '<i style="left:' + x(v) + '%" title="' + ids[i] + ' m：' + one(v) + ' 階"></i>'; }).join('') + '</div></div>';
    }).join('') + '<div class="axis">' + [-30, -25, -20, -15].map(function (v) { return '<span style="left:' + x(v) + '%">' + one(v).replace('.0', '') + '</span>'; }).join('') + '</div>' +
      '<details><summary>看數字</summary><div class="scroll"><table><thead><tr><th scope="col">日期</th>' + ids.map(function (i) { return '<th scope="col">' + i + ' m</th>'; }).join('') + '</tr></thead><tbody>' +
      days.map(function (d) { return '<tr><td>' + d[0] + '</td>' + ids.map(function (_, i) { return '<td>' + (d[1][i] === undefined ? '沒量' : one(d[1][i])) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div><p class="small" style="margin-top:10px">12/11 沒有抄現有值，是從前一次寫入推算的。</p></details>');
  }

  /* ---------- 事件 ---------- */
  $('points').addEventListener('input', function (e) {
    var t = e.target, no = t.getAttribute('data-reading') || t.getAttribute('data-stored'); if (!no) return;
    (t.hasAttribute('data-reading') ? state.readings : state.stored)[no] = t.value;
    delete state.confirmed[no];
    update();
  });
  $('points').addEventListener('keydown', function (e) {   // Enter 跳到下一格
    if (e.key !== 'Enter' || e.isComposing || e.target.tagName !== 'INPUT') return;
    e.preventDefault();
    var all = [].slice.call($('points').querySelectorAll('input')), n = all[all.indexOf(e.target) + 1]; if (n) n.focus(); else e.target.blur();
  });
  function switchSys(k) { if (state.sys === k) return; state.sys = k; state.follow = false; drawControls(); drawNote(); drawPoints(); players.read.set(readSteps()); update(); }
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.name === 'sys') { switchSys(t.value); var c = document.querySelector('[name="sys"]:checked'); if (c) c.focus(); }
    else if (t.name === 'lens') { state.lens = t.value; update(); }
    else if (t.id === 'follow') { state.follow = t.checked; update(); $('follow') && $('follow').focus(); }
  });
  $('paste').addEventListener('submit', function (e) {
    e.preventDefault();
    var box = $('paste-in'), q = AF.parseNote(box.value, state.sys), msg = [];
    if (!q.count) { $('paste-msg').textContent = box.value.trim() ? '找不到讀數。寫法像這樣：0.5m 54cx 1m 732x' : ''; if (!q.unplaced.length) return; }
    var hasP = Object.keys(q.readings.passive).length, hasA = Object.keys(q.readings.active).length;
    ['passive', 'active'].forEach(function (k) { Object.keys(q.readings[k]).forEach(function (no) { state.readings[no] = q.readings[k][no]; delete state.confirmed[no]; }); });
    Object.keys(q.stored).forEach(function (no) { state.stored[no] = q.stored[no]; });
    if (!hasP !== !hasA) state.sys = hasP ? 'passive' : 'active';
    if (q.count) { msg.push('填了 ' + q.count + ' 個數字' + (hasP && hasA ? '，主動和被動都有' : '')); box.value = ''; }
    if (q.unplaced.length) msg.push('沒有對應的距離：' + q.unplaced.join('、') + (/2\.00 m 0?[0-9A-F]{2}/.test(q.unplaced.join(' ')) ? '（主動的第三點要在 1.50 m 量）' : ''));
    if (q.unknown.length) msg.push('看不懂：' + q.unknown.join('、'));
    $('paste-msg').textContent = msg.join('。') + '。';
    drawControls(); drawNote(); drawPoints(); players.read.set(readSteps()); update();
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act],[data-confirm]'); if (!b) return;
    var act = b.getAttribute('data-act');
    if (b.hasAttribute('data-confirm')) { state.confirmed[b.getAttribute('data-confirm')] = true; update(); }
    else if (act === 'record') record();
    else if (act === 'clear') { AF.SYS[state.sys].rows.forEach(function (r) { delete state.readings[r.no]; delete state.confirmed[r.no]; }); state.follow = false; drawPoints(); update(); }
    else if (act === 'undo') {
      var r = state.rounds.pop(); if (r) Object.keys(r.before || {}).forEach(function (no) { state.stored[no] = r.before[no]; });
      drawPoints(); update(); drawLog();
    } else if (act === 'copy') {
      var text = logText();
      $('log-extra').innerHTML = '<textarea readonly aria-label="校正紀錄">' + esc(text) + '</textarea>';
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { b.textContent = '已複製'; }, function () { b.textContent = '請手動複製下面的文字'; });
    } else if (act === 'wipe') $('log-extra').innerHTML = '<div class="btns"><span class="bad">連同現有值和原本的值一起刪除，無法復原。</span><button type="button" class="btn" data-act="wipe-yes">確定清除</button></div>';
    else if (act === 'wipe-yes') { state = fresh(); try { localStorage.removeItem(OLD); } catch (err) { /* 無妨 */ } drawControls(); drawNote(); drawPoints(); players.read.set(readSteps()); update(); drawLog(); }
  });

  players.read = mountPlayer($('player-read')); players.write = mountPlayer($('player-write'));
  drawControls(); drawNote(); drawPoints(); players.read.set(readSteps()); update(); drawLog(); drawDrift();
})();
