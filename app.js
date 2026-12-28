/* 自動對焦頁的畫面。所有計算都在 core.js，共用零件在 ui.js。 */
(function () {
  'use strict';
  var AF = window.AF, T = window.T, $ = function (id) { return document.getElementById(id); };
  var KEY = 'g2af-v4', OLD = 'g2af-guide-v3';

  /* ---------- 小工具 ---------- */
  var UI = window.UI, esc = UI.esc, signed = UI.signed, one = UI.one, keep = UI.keep, scale = UI.scale, mountPlayer = UI.mountPlayer;
  function lensOf() { return AF.LENSES.filter(function (l) { return l.id === state.lens; })[0]; }
  function step(n) { return T('{0} 階', Math.abs(n)); }
  function dayName(t) { return t ? T.day(new Date(t)) : T('舊紀錄'); }
  function len(m) { var mm = Math.abs(m) * 1000; return mm < 10 ? Math.max(1, Math.round(mm)) + ' mm' : mm < 100 ? (mm / 10).toFixed(1) + ' cm' : Math.round(mm / 10) + ' cm'; }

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

  /* ---------- 步驟 ---------- */
  var IDX = '<svg class="idx" viewBox="0 0 30 16" role="img" aria-label="' + T('距離基準') + '"><circle cx="15" cy="8" r="6"/><path d="M1 8h28"/></svg>';
  function readSteps() {
    var sys = AF.SYS[state.sys], p = state.sys === 'passive', ds = sys.rows.map(function (r) { return r.id; });
    return UI.enter().concat([
      UI.turnTo(sys.item, p ? '54AF' : '02E0', T('從正面看，逆時針變大。'), { group: T('讀數') }),
      { name: T('架設相機'), t: T('相機上腳架，正對牆上的圖表。距離從圖表量到機頂的 {0} 記號。', IDX), sub: T('圖表用高對比的黑白直條紋，不要反光。'), spot: 'index', main: p ? '54AF' : '02E0', count: sys.item, blink: 'count' },
      { name: T('對準測距窗'), t: p ? T('圖表對準這兩扇窗。') : T('圖表對準發射窗和接收窗。'), sub: T('測距看的是窗，不是鏡頭。別讓手或背帶擋到。'), spot: 'windows', win: state.sys, main: p ? '54AF' : '02E0', count: sys.item, blink: 'count' },
      { name: T('記錄讀數'), t: T('抄下四位讀數。四個距離都量：{0}&nbsp;m。', ds.join(T('、'))), sub: T('最後一位會跳，記成 54AX 就好。FFFF 是沒量到，略過。'), spot: 'lcd', main: p ? '54AF' : '02E0', count: sys.item, blink: 'count' },
      { name: T('記錄現有值'), t: T('A.B.C. 撥桿撥到「±1.0」，轉到 No. {0}，抄下現有值。', sys.rows[0].no + '–' + sys.rows[3].no), sub: T('只看不改：主開關留在 ON，不要按快門。這四個值也是你的備份。'), spot: 'abc', main: '  FA', count: String(sys.rows[0].no), blink: 'count' }
    ]);
  }
  function writeSteps(ev) {
    var first = ev.sys.rows[0];
    return UI.writeSteps({ mode: 3, demo: { no: first.no, any: true }, items: ev.writes.map(function (o) { return { no: o.no, id: o.row.id + ' m', from: o.storedHex, to: AF.hex8(o.next), up: o.change > 0 }; }) });
  }

  /* ---------- 計算區 ---------- */
  function drawControls() {
    $('seg-sys').innerHTML = '<legend>' + T('系統') + '</legend><div>' + ['passive', 'active'].map(function (k) {
      return '<label><input type="radio" name="sys" value="' + k + '"' + (state.sys === k ? ' checked' : '') + '><span>' + T(AF.SYS[k].name) + ' ' + AF.SYS[k].item + '</span></label>'; }).join('') + '</div>';
    $('seg-lens').innerHTML = '<legend>' + T('你最長的鏡頭') + '</legend><div>' + AF.LENSES.map(function (l) {
      return '<label><input type="radio" name="lens" value="' + l.id + '"' + (state.lens === l.id ? ' checked' : '') + ' aria-label="' + l.name + '"><span>' + l.id + 'mm</span></label>'; }).join('') + '</div>';
    $('seg-lens').hidden = state.sys === 'active';
  }
  function drawPoints() {
    var sys = AF.SYS[state.sys];
    $('points').innerHTML = '<div class="row-head" aria-hidden="true"><span>' + T('距離@欄') + '</span><span>' + T('{0} 讀數', sys.item) + '</span><span>' + T('現有值@欄') + '</span><span>' + T('寫入@欄') + '</span></div>' + sys.rows.map(function (r) {
      return '<div class="pt" data-no="' + r.no + '"><div class="pt-d">' + r.id + '<i>m</i><small>No. ' + r.no + '</small></div>' +
        '<input id="rd-' + r.no + '" data-reading="' + r.no + '" aria-label="' + T('{0} m 的 {1} 讀數', r.id, sys.item) + '" autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="characters" enterkeyhint="next" placeholder="' + T('基準 {0}', AF.toHex(r.ref, 4)) + '" value="' + esc(state.readings[r.no] || '') + '" aria-describedby="g-' + r.no + '">' +
        '<input id="st-' + r.no + '" data-stored="' + r.no + '" aria-label="' + T('No. {0} 現有值', r.no) + '" maxlength="2" autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="characters" enterkeyhint="next" placeholder="--" value="' + esc(state.stored[r.no] || '') + '" aria-describedby="g-' + r.no + '">' +
        '<div class="pt-out"></div><div class="pt-g" id="g-' + r.no + '"></div></div>';
    }).join('');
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
    AF.STOPS.forEach(function (s) { if (s >= lens.wide && s <= max) { var t = s === 2.8 && lens.wide === 2; ticks.push([s / max, s, t], [-s / max, s, t]); } });
    ticks.slice(-2).forEach(function (t) { t[1] = 'f/' + t[1]; });
    return scale((o.gap > 0 ? 1 : -1) * v.n / max, ticks, lens.wide / max, v.sharp ? 'good' : 'bad');
  }
  function where(o) {
    if (o.focus === Infinity) return T('看成無限遠以外');
    var d = o.focus - o.row.d;
    if (Math.abs(d) < 0.0005) return T('剛好對在 {0} m', o.row.id);
    var s = state.sys === 'active' ? (d > 0 ? T.id('看成 {0} m，偏遠 {1}') : T.id('看成 {0} m，偏近 {1}')) : d > 0 ? T.id('看成 {0} m，合焦偏後 {1}') : T.id('看成 {0} m，合焦偏前 {1}');
    return T(s, o.focus.toFixed(o.row.d <= 1 && o.focus < 3 ? 3 : 2), len(d));
  }
  function describe(o) {
    var lens = lensOf(), w = [];
    if (o.state === 'error') return '<p class="bad">' + T(o.error, esc(o.arg)) + '</p>';
    if (o.state === 'failed') return '<p class="bad">' + T('FFFF 代表相機沒量到。加強光線和圖表對比，再讀一次。') + '</p>';
    if (o.state === 'swapped') return '<p class="bad">' + T('這比較像 {0} m 的讀數。', o.other.id) + '</p><p>' + (state.sys === 'active' && o.no === 21 ? T('主動這一點要在 1.50 m 量。在 2.00 m 讀到 0140 上下是正常的。') : T('檢查是不是填錯格，或距離擺錯。')) + '</p>';
    if (o.state === 'range') return '<p class="bad">' + T('超出可調範圍（±2033）。') + '</p><p>' + (state.sys === 'passive' ? T('先確認讀數和現有值沒抄錯。都對的話，手冊的處置是更換 AF 模組。') : T('確認讀數和現有值沒抄錯。')) + '</p>';
    if (o.state === 'recheck') return '<p class="bad">' + T(o.against === 'today' ? T.id('和今天稍早的讀數差了 {0} 階，多半是這次沒量好。') : T.id('和其他距離差了 {0} 階，多半是這次沒量好。'), Math.abs(Math.round(o.off))) + '</p><p>' + T('先不要寫。重擺距離再讀一次；數字還是一樣，就按「重讀過了」。') + '</p><button type="button" class="btn" data-confirm="' + o.no + '">' + T('重讀過了') + '</button>';
    if (o.followed) return '<p>' + T('沒有量，跟著其他距離一起移動 {0}。', step(o.change)) + '</p><p>' + change(o) + '</p>';
    if (o.state !== 'ok' && o.state !== 'write') return '';
    w.push('<p>' + where(o) + (o.state === 'ok' ? T('。') + T.sp + '<span class="good">' + T('到位，不用動') + '</span>' : '') + '</p>');
    if (o.state === 'write') w.push('<p>' + (o.known ? change(o) : '<span class="bad">' + T('現有值要 {0}。填入現有值才能算出要寫什麼。', signed(o.change)) + '</span>') + '</p>');
    var extra = [];
    if (state.sys === 'passive') {
      var v = AF.lensVerdict(o, lens);
      if (!v) extra.push(T('{0}mm 最近只到 {1} m，用不到這一點', lens.id, lens.near));
      else if (v.sharp) extra.push(T('{0} 全開也看不出來', lens.name));
      else extra.push(v.stop ? T('{0}mm 要縮到 f/{1} 才清楚', lens.id, v.stop) : T('{0}mm 縮到 f/22 也不清楚', lens.id));
    } else extra.push(T('和基準差 {0}，10 以內不調整', Math.abs(Math.round(o.gap * AF.STEP))));
    if (o.dropped) extra.push(T('和今天稍早的讀數差太多，只採用這次的'));
    if (o.used > 1) extra.push(T('今天 {0} 次讀數平均', o.used));
    if (o.state === 'write' && o.known && o.used === 1 && o.manualNext !== o.next) extra.push(T('手冊取整數是 {0}', AF.hex8(o.manualNext)));
    w.push('<p>' + extra.join(T('；')) + T('。') + '</p>');
    return w.join('');
  }
  function change(o) { return T(o.change > 0 ? T.id('{0} → {1}，加 {2}') : T.id('{0} → {1}，減 {2}'), o.storedHex, AF.hex8(o.next), step(o.change)); }
  function result(o) {
    if (o.state === 'write' && o.known) return '<output>' + AF.hex8(o.next) + '</output>';
    if (o.state === 'ok') return '<svg viewBox="0 0 28 28" role="img" aria-label="' + T('到位') + '">' + '<path d="M7 14.8l4.6 4.6L21.4 9"/></svg>';
    return '';
  }

  function verdict(ev) {
    var lens = lensOf(), h = '', p = [], btn = '', n = ev.writes.length;
    if (!ev.measured.length && !ev.blocked.length) return '<p class="hint">' + T('填一個距離就會開始算，不用等四個都填完。') + '</p>';
    if (ev.blocked.length) h = T('{0} 個距離需要確認', ev.blocked.length);
    else if (ev.needStored.length) h = T('缺少現有值');
    else if (n) h = T('需修改 {0} 項', n);
    else h = ev.live.length === 4 ? T('四個距離都不需要調整') : T('已量的距離都不需要調整');
    if (ev.needStored.length && !ev.blocked.length) p.push(T('現有值在調整模式 III 的 No. {0}，要從相機上抄，不要直接當成 00。', ev.needStored.map(function (o) { return o.no; }).join(T('、'))));
    if (ev.together) p.push(T(ev.shift > 0 ? T.id('這幾個距離一起往遠偏了約 {0} 階。這是整個零點在漂，不是某個距離壞掉。') : T.id('這幾個距離一起往近偏了約 {0} 階。這是整個零點在漂，不是某個距離壞掉。'), Math.abs(ev.shift).toFixed(0)));
    if (n && !ev.blocked.length && state.sys === 'passive') {
      var vs = ev.writes.map(function (o) { return AF.lensVerdict(o, lens); }).filter(Boolean);
      if (vs.length && vs.every(function (v) { return v.sharp; })) { h = T('偏差在景深範圍內'); p.push(T('以 {0} 來說，全開也看不出來，不改也可以。想歸零的話，要改 {1} 項。', lens.name, n)); }
    }
    if (!n && !ev.needStored.length && !ev.blocked.length) p.push(T('剩下的差距是讀數本身的浮動，再調也不會更準。'));
    var blank = ev.rows.filter(function (o) { return (o.state === 'empty' || o.followed) && o.known; });
    if (state.sys === 'passive' && blank.length && ev.live.length && (state.follow || Math.abs(ev.shift) > 2)) btn += '<label class="check"><input type="checkbox" id="follow"' + (state.follow ? ' checked' : '') + '><span>' + T('沒量的 {0} m 跟著一起移動。四個距離通常一起漂，趕時間時可以只量一個。', blank.map(function (o) { return o.row.id; }).join(T('、'))) + '</span></label>';
    btn += '<div class="btns">' + (n && !ev.blocked.length ? '<a class="btn solid" href="#write">' + T('看寫入步驟') + '</a>' : '') +
      (!n && !ev.blocked.length && !ev.needStored.length ? '<button type="button" class="btn solid" data-act="record">' + T('記下這次讀數') + '</button>' : '') +
      '<button type="button" class="btn" data-act="clear">' + T('清空讀數') + '</button></div>';
    return '<h3>' + h + '</h3>' + p.map(function (x) { return '<p>' + x + '</p>'; }).join('') + btn;
  }

  var players = {};
  function update() {
    var ev = current();
    ev.rows.forEach(function (o) {
      var el = document.querySelector('.pt[data-no="' + o.no + '"]'); if (!el) return;
      var shown = (o.state === 'ok' || o.state === 'write') && !o.followed;
      el.querySelector('.pt-g').innerHTML = (shown ? gauge(o) : '') + describe(o); el.querySelectorAll('.pt-g > p').forEach(keep);
      el.querySelector('.pt-out').innerHTML = result(o);
      [['reading', 'rd-'], ['stored', 'st-']].forEach(function (f) {
        var i = $(f[1] + o.no); if (o.state === 'error' && o.field === f[0]) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); });
    });
    $('verdict').innerHTML = verdict(ev); keep($('verdict'));
    var n = ev.writes.length, go = n && !ev.blocked.length;
    $('write-lead').innerHTML = go ? ev.writes.map(function (o, i) { return '<span class="nb">' + T('No. {0} 寫 {1}', o.no, AF.hex8(o.next)) + (i < n - 1 ? T('，') : '') + '</span>'; }).join('') : T('<span class="nb">算出要改的值之後，</span><span class="nb">這裡會換成你的數字。</span>');
    var shape = JSON.stringify([state.sys, go ? ev.writes.map(function (o) { return [o.no, o.storedHex, o.next]; }) : 0]);
    if (players.shape !== shape) { players.shape = shape; players.write.set(writeSteps(go ? ev : { sys: ev.sys, writes: [] })); }
    $('write-after').innerHTML = go ? '<div class="btns"><button type="button" class="btn solid" data-act="record">' + T('存好了，記下這次') + '</button></div><p class="small">' + T('現有值會換成剛寫的值，讀數清空。想確認就再量一輪，會和這次一起平均。') + '</p>' : ''; keep($('write-after'));
    save();
  }

  function drawNote() {
    var el = $('sys-note'), t = '';
    if (state.sys === 'active') t = T('第三點在 <strong>1.50 m</strong> 量，手冊印的是 2.00 m（<a href="#fix150">原因</a>）。') +
      (state.fix21 ? ' <strong>' + T('你用舊版寫過 No. 21，那個值是錯的，請改回原本的值。') + '</strong>' : '');
    el.innerHTML = t; el.hidden = !t; keep(el);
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
    var out = [T('Contax G2 AF 校正紀錄')];
    ['passive', 'active'].forEach(function (k) {
      var ss = AF.sessions(state.rounds, k); if (!ss.length) return;
      out.push('', T(AF.SYS[k].name));
      AF.SYS[k].rows.forEach(function (r) { out.push(T('No. {0}（{1} m）原本 {2}，現在 {3}', r.no, r.id, (state.orig[r.no] || '--').toUpperCase(), (state.stored[r.no] || '--').toUpperCase())); });
      ss.forEach(function (s) { out.push(T('{0} 還原後偏差（階）：', dayName(s.t)) + AF.SYS[k].rows.map(function (r) { return r.id + ' m ' + (s.mean[r.no] === undefined ? '--' : one(s.mean[r.no])); }).join(T('，'))); });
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
      html += '<div class="scroll"><table><caption>' + T(sys.name) + '</caption><thead><tr><th scope="col">' + T('階') + '</th>' + sys.rows.map(function (r) { return '<th scope="col">' + r.id + ' m</th>'; }).join('') + '</tr></thead><tbody>' +
        ss.map(function (s) { return '<tr><td>' + dayName(s.t) + '</td>' + sys.rows.map(function (r) { return '<td>' + (s.mean[r.no] === undefined ? '' : one(s.mean[r.no])) + '</td>'; }).join('') + '</tr>'; }).join('') +
        '<tr><td>' + T('原本的值') + '</td>' + sys.rows.map(function (r) { return '<td>' + esc((state.orig[r.no] || '--').toUpperCase()) + '</td>'; }).join('') + '</tr>' +
        '<tr class="sum"><td>' + T('現在的值') + '</td>' + sys.rows.map(function (r) { return '<td>' + esc((state.stored[r.no] || '--').toUpperCase()) + '</td>'; }).join('') + '</tr>' +
        (many.length ? '<tr class="sum"><td>' + T('歷次平均') + '</td>' + lt.map(function (x) { return '<td>' + (x.hex || '--') + '</td>'; }).join('') + '</tr>' : '') + '</tbody></table></div>';
      if (many.length) {
        var w = Math.max.apply(null, many.map(function (x) { return x.worst; }));
        html += '<p>' + T('寫入「歷次平均」那一列，到目前為止最差的一天也只偏 {0} 階。零點會漂的相機，這比追著當天的讀數改更耐用。', w.toFixed(0)) + '</p>';
      } else if (k === 'passive') html += '<p class="small">' + T('數字是把現有值還原後的偏差。隔天再量一次，這裡會多一列「歷次平均」。') + '</p>';
    });
    html += '<div class="btns"><button type="button" class="btn" data-act="copy">' + T('複製紀錄') + '</button><button type="button" class="btn" data-act="undo">' + T('撤回上一筆') + '</button><button type="button" class="btn" data-act="wipe">' + T('全部清除') + '</button></div><div id="log-extra"></div>';
    $('log-body').innerHTML = html; keep($('log-body'));
  }

  /* ---------- 三天的實例 ---------- */
  function drawDrift() {
    var days = [[6, [-19.5, -20.9, -23.4]], [7, [-16.4, -17.9, -17.1, -17.9]], [11, [-29.4, -26.4, -28.6, -25.8]]], ids = ['0.50', '1.00', '2.00', '2.95'];
    days.forEach(function (d) { d[0] = T.day(new Date(2026, 11, d[0])); });
    function x(v) { return (v + 32) / 20 * 100; }
    $('drift').insertAdjacentHTML('beforeend', days.map(function (d) {
      var m = d[1].reduce(function (a, b) { return a + b; }, 0) / d[1].length;
      var lo = Math.min.apply(null, d[1]), hi = Math.max.apply(null, d[1]), left = x(hi) > 70;   // 太靠右就把數字放左邊
      return '<div class="day"><span>' + d[0] + '</span><div class="plot"><u style="left:' + x(lo) + '%;width:calc(' + (x(hi) - x(lo)) + '% + 26px)"></u>' +
        d[1].map(function (v, i) { return '<i style="left:' + x(v) + '%" title="' + T('{0} m：{1} 階', ids[i], one(v)) + '"></i>'; }).join('') + '<b' + (left ? ' class="l"' : '') + ' style="left:' + x(left ? lo : hi) + '%">' + one(m) + '</b></div></div>';
    }).join('') + '<div class="axis">' + [-30, -25, -20, -15].map(function (v) { return '<span style="left:' + x(v) + '%">' + one(v).replace('.0', '') + '</span>'; }).join('') + '</div>' +
      '<details><summary>' + T('數值') + '</summary><div class="scroll"><table><thead><tr><th scope="col">' + T('日期') + '</th>' + ids.map(function (i) { return '<th scope="col">' + i + ' m</th>'; }).join('') + '</tr></thead><tbody>' +
      days.map(function (d) { return '<tr><td>' + d[0] + '</td>' + ids.map(function (_, i) { return '<td>' + (d[1][i] === undefined ? T('沒量') : one(d[1][i])) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div><p class="small">' + T('{0} 沒有抄現有值，是從前一次寫入推算的。', days[2][0]) + '</p></details>');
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
    if (!q.count) { $('paste-msg').textContent = box.value.trim() ? T('找不到讀數，寫法像這樣：{0}', '0.5m 54cx 1m 732x') + T('。') : ''; if (!q.unplaced.length) return; }
    var hasP = Object.keys(q.readings.passive).length, hasA = Object.keys(q.readings.active).length;
    ['passive', 'active'].forEach(function (k) { Object.keys(q.readings[k]).forEach(function (no) { state.readings[no] = q.readings[k][no]; delete state.confirmed[no]; }); });
    Object.keys(q.stored).forEach(function (no) { state.stored[no] = q.stored[no]; });
    if (!hasP !== !hasA) state.sys = hasP ? 'passive' : 'active';
    if (q.count) { msg.push(T(hasP && hasA ? T.id('填了 {0} 個數字，主動和被動都有') : T.id('填了 {0} 個數字'), q.count)); box.value = ''; }
    if (q.unplaced.length) msg.push(T('沒有對應的距離：{0}', q.unplaced.join(T('、'))) + (/2\.00 m 0?[0-9A-F]{2}/.test(q.unplaced.join(' ')) ? T('（主動的第三點要在 1.50 m 量）') : ''));
    if (q.unknown.length) msg.push(T('看不懂：{0}', q.unknown.join(T('、'))));
    $('paste-msg').textContent = msg.join(T('。') + T.sp) + T('。');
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
      $('log-extra').innerHTML = '<textarea readonly aria-label="' + T('校正紀錄') + '">' + esc(text) + '</textarea>';
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { b.textContent = T('已複製'); }, function () { b.textContent = T('請手動複製下面的文字'); });
    } else if (act === 'wipe') $('log-extra').innerHTML = '<div class="btns"><span class="bad">' + T('連同現有值和原本的值一起刪除，無法復原。') + '</span><button type="button" class="btn" data-act="wipe-yes">' + T('確定清除') + '</button></div>';
    else if (act === 'wipe-yes') { state = fresh(); try { localStorage.removeItem(OLD); } catch (err) { /* 無妨 */ } drawControls(); drawNote(); drawPoints(); players.read.set(readSteps()); update(); drawLog(); }
  });

  players.read = mountPlayer($('player-read')); players.write = mountPlayer($('player-write'));
  drawControls(); drawNote(); drawPoints(); players.read.set(readSteps()); update(); drawLog(); drawDrift();
})();
