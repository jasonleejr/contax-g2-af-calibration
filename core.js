/* Contax G2 校正的運算核心。只做計算，不碰畫面，可單獨測試（test/core.test.js）。
   讀數單位：主 LCD 的四位十六進位。「階」= EEPROM 調整值的 1，等於讀數的 16。 */
(function (root) {
  'use strict';

  var STEP = 16;           // 調整值 1 階 = 讀數 16（手冊 C-5-6：X ÷ 16）
  var AGREE = 8;           // 同一天同一距離，兩次讀數最多差幾階還算同一回事（實測浮動約 2 階）
  var LIMIT = 2033;        // 手冊的可調範圍：−2033 < X < 2033
  var COC = 0.03;          // 容許模糊圈，mm

  // 基準值與項目編號出自手冊 C-5-6。
  // curve：讀數 = a + k ÷ (距離 − c)。被動用四個基準值擬合；主動用 0.50、1.00、2.95 m 三點求解，
  // 代回第三個基準值 368 得到 1.501 m，所以主動的第三點是 1.50 m，不是手冊印的 2.00 m。
  var SYS = {
    passive: {
      key: 'passive', name: '被動 AF', item: '1A', sign: 1, okSteps: 2, calcFrom: 8, writeFrom: 12,
      curve: { a: 36864.31, k: -7272.24, c: 0.02286 },
      rows: [
        { id: '0.50', d: 0.5, ref: 21623, no: 11 },
        { id: '1.00', d: 1, ref: 29422, no: 12 },
        { id: '2.00', d: 2, ref: 33186, no: 13 },
        { id: '2.95', d: 2.95, ref: 34380, no: 14 }
      ]
    },
    active: {
      key: 'active', name: '主動 AF', item: '1F', sign: -1, okCounts: 10, calcFrom: 7, writeFrom: 11,
      curve: { a: 192.2, k: 259.93, c: 0.022 },
      rows: [
        { id: '0.50', d: 0.5, ref: 736, no: 19 },
        { id: '1.00', d: 1, ref: 458, no: 20 },
        { id: '1.50', d: 1.5, ref: 368, no: 21, printed: '2.00' },
        { id: '2.95', d: 2.95, ref: 281, no: 22 }
      ]
    }
  };

  var LENSES = [
    { id: '28', name: '28mm f/2.8', f: 28, wide: 2.8, near: 0.5 },
    { id: '35', name: '35mm f/2', f: 35, wide: 2, near: 0.5 },
    { id: '45', name: '45mm f/2', f: 45, wide: 2, near: 0.5 },
    { id: '90', name: '90mm f/2.8', f: 90, wide: 2.8, near: 1 }
  ];
  var STOPS = [2, 2.8, 4, 5.6, 8, 11, 16, 22];

  /* ---------- 十六進位 ---------- */
  function toHex(n, len) {
    var s = n.toString(16).toUpperCase();
    while (s.length < len) s = '0' + s;
    return s;
  }
  function hex8(n) { return toHex(n & 0xFF, 2); }
  function signed8(n) { return n > 127 ? n - 256 : n; }
  function norm(s) {
    s = String(s == null ? '' : s);
    if (s.normalize) s = s.normalize('NFKC');
    return s.toUpperCase();
  }

  /* ---------- 輸入 ---------- */
  // 一格可以填好幾個讀數；最後一位在跳可以打 X（當成 0–F 的中間 7.5）。
  // 取中位數，單一個跳掉的讀數拉不動結果。FFFF 是沒量到，不列入。
  function parseReading(raw, sysKey) {
    var toks = norm(raw).split(/[^0-9A-Z]+/).filter(Boolean);
    if (!toks.length) return { empty: true };
    var vals = [], failed = 0;
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i];
      if (sysKey === 'active' && /^[0-9A-F]{2}[0-9A-FX]$/.test(t)) t = '0' + t;
      if (!/^[0-9A-F]{3}[0-9A-FX]$/.test(t)) return { error: '「{0}」不是四位讀數，例如 54AF；最後一位在跳可以打 54AX。', arg: t };
      if (/^FFF[FX]$/.test(t)) { failed++; continue; }
      var wild = t.charAt(3) === 'X';
      vals.push(parseInt(wild ? t.slice(0, 3) + '0' : t, 16) + (wild ? 7.5 : 0));
    }
    if (!vals.length) return { failed: failed, allFailed: true };
    return { value: median(vals), n: vals.length, spread: Math.max.apply(null, vals) - Math.min.apply(null, vals), failed: failed };
  }
  function parseStored(raw) {
    var s = norm(raw).replace(/\s+/g, '');
    if (s === '') return { unknown: true };
    if (!/^[0-9A-F]{1,2}$/.test(s)) return { error: '現有值是兩位十六進位，例如 00 或 FA。' };
    var n = parseInt(s, 16);
    return { value: signed8(n), text: toHex(n, 2) };
  }

  // 整段貼上：「0.5m 54cx 54bx 1m 732x 2.95m 869x No.11 ec」。
  function parseNote(raw, sysKey) {
    var out = { readings: { passive: {}, active: {} }, stored: {}, unknown: [], unplaced: [], sys: null, count: 0 };
    var text = norm(raw).replace(/(^|\s)\.(?=\d)/g, '$10.').replace(/(^|[^0-9A-Z.,])(\d),(\d{1,2})(?=\s*M(?![A-Z0-9]))/g, '$1$2.$3').replace(/(\d+(?:\.\d+)?)\s*(?:M(?![A-Z0-9])|公尺|米)/g, ' @$1 ');
    var toks = text.split(/[^0-9A-Z.@#]+/);
    var sys = sysKey || 'passive', dist = null, item = null;
    toks.forEach(function (t) {
      t = t.replace(/^[.#]+|\.+$/g, '').replace(/^((?:N[O0]?\.?)?[0-9A-FX]{2,4})H$/, '$1');   // 結尾的 h 只是「十六進位」
      if (!t) return;
      var m;
      // 「2.95 8660」漏打 m 也要認得，否則讀數會被併到前一個距離
      if (t.charAt(0) === '@' || /^\d(?:\.\d+)?$/.test(t)) { dist = parseFloat(t.replace('@', '')); item = null; return; }
      if (item !== null) {
        if (/^[0-9A-F]{2}$/.test(t)) { out.stored[item] = t; out.count++; item = null; return; }
        item = null;
      }
      if (t === '1A') { sys = 'passive'; out.sys = out.sys || sys; return; }
      if (t === '1F') { sys = 'active'; out.sys = out.sys || sys; return; }
      m = /^(?:N[O0]?\.?)?(1[1-4]|19|2[0-2])([0-9A-F]{2})?$/.exec(t);
      if (m) {   // 真正的讀數不會以 11–22 開頭，「12FA」一定是「No. 12 = FA」
        if (m[2]) { out.stored[m[1]] = m[2]; out.count++; } else item = m[1];
        return;
      }
      if (/^N[O0]?$/.test(t) || t === 'H') return;
      if (/^[0-9A-F]{3}[0-9A-FX]$/.test(t) || (sys === 'active' && /^[0-9A-F]{2}[0-9A-FX]$/.test(t))) {
        var row = dist === null ? null : SYS[sys].rows.filter(function (r) { return Math.abs(r.d - dist) < 0.026; })[0];
        if (!row) { out.unplaced.push((dist === null ? '' : dist.toFixed(2) + ' m ') + t); return; }
        var box = out.readings[sys];
        box[row.no] = (box[row.no] ? box[row.no] + ' ' : '') + t;
        out.count++;
        return;
      }
      if (/\d/.test(t)) dist = null;   // 看不懂的數字之後，不再猜讀數屬於哪個距離
      out.unknown.push(t);
    });
    return out;
  }

  /* ---------- 數學 ---------- */
  function median(a) {
    var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1;
    return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
  }
  function mean(a) { return a.reduce(function (x, y) { return x + y; }, 0) / a.length; }
  // 四捨五入到最近的階；剛好一半時往小的取，手冊的兩個範例因此都得到同樣的答案。
  function nearest(x) { return Math.ceil(x - 0.5) + 0; }

  // 手冊印的算法，一步不改（只取整數部分，等於無條件捨去）。
  function manualCalc(sys, row, m) {
    var x = sys.sign === 1 ? m - row.ref : row.ref - m;
    var c = { m: m, x: x, ok: x > -LIMIT && x < LIMIT };
    if (!c.ok) return c;
    c.y = x >= 0 ? x : 4096 + x;
    c.z = Math.floor(c.y / 256);
    c.w = c.y - c.z * 256;
    c.v = Math.floor(c.w / 16);
    c.hex = toHex(c.z, 1) + toHex(c.v, 1);
    c.val = signed8(c.z * 16 + c.v);
    return c;
  }

  // 讀數和基準值差 counts 時，相機以為目標在幾公尺。以該點的基準值為零點，所以差 0 一定等於原距離。
  function believed(sys, row, readingDiff) {
    var inv = 1 / (row.d - sys.curve.c) + readingDiff / sys.curve.k;
    return inv <= 0 ? Infinity : sys.curve.c + 1 / inv;
  }

  // 對焦在 focus（公尺，從底片面量）時，實際在 d 的東西要縮到多小的光圈才落在景深內。薄透鏡。
  function stopNeeded(lens, d, focus) {
    var f = lens.f, D = d * 1000, F = focus === Infinity ? Infinity : focus * 1000;
    var v = F === Infinity ? f : (F - Math.sqrt(Math.max(0, F * F - 4 * f * F))) / 2;
    var u = D - v, vs = f * u / (u - f);
    return f * Math.abs(vs - v) / (vs * COC);
  }
  function stopLabel(n, lens) {
    for (var i = 0; i < STOPS.length; i++) if (STOPS[i] >= lens.wide && n <= STOPS[i] * 1.0001) return STOPS[i];
    return null;
  }

  /* ---------- 判斷 ---------- */
  // 一次量測。readings / stored：{項目編號: 使用者打的字}；past：同一天稍早的紀錄 [{no, zero}]；
  // confirmed：{項目編號: true} 表示使用者重讀過；follow：沒量的距離要不要跟著平移。
  function evaluate(sysKey, readings, stored, opt) {
    opt = opt || {};
    var sys = SYS[sysKey], past = opt.past || [], confirmed = opt.confirmed || {};
    var rows = sys.rows.map(function (row) {
      var o = { row: row, no: row.no };
      var r = parseReading(readings[row.no], sysKey), s = parseStored(stored[row.no]);
      o.known = !s.unknown && !s.error;
      if (o.known) { o.stored = s.value; o.storedHex = s.text; }
      if (s.error) { o.state = 'error'; o.error = s.error; o.field = 'stored'; return o; }
      if (r.empty) { o.state = 'empty'; return o; }
      if (r.error) { o.state = 'error'; o.error = r.error; o.arg = r.arg; o.field = 'reading'; return o; }
      if (r.allFailed) { o.state = 'failed'; return o; }
      o.m = r.value; o.n = r.n; o.spread = r.spread; o.failed = r.failed;
      o.x = sys.sign === 1 ? o.m - row.ref : row.ref - o.m;

      // 讀數離別的基準值更近，多半是填錯格。
      var near = sys.rows.slice().sort(function (a, b) { return Math.abs(a.ref - o.m) - Math.abs(b.ref - o.m); })[0];
      o.other = near !== row ? near : null;
      if (!(o.x > -LIMIT && o.x < LIMIT) || (sysKey === 'active' && o.other)) { o.state = o.other ? 'swapped' : 'range'; return o; }

      // zero：把現有值還原之後的偏差（階）。現有值未知時當成 0，只能說「再加幾階」。
      // 同一天稍早量過的一起平均，才不會跟著單次讀數來回跳。
      o.zero = o.x / STEP + (o.known ? o.stored : 0);
      // 差超過 AGREE 階的不可能都對，不拿來平均。
      var same = o.known ? past.filter(function (p) { return p.no === row.no; }).map(function (p) { return p.zero; }) : [];
      var agree = same.filter(function (z) { return Math.abs(z - o.zero) <= AGREE; });
      o.used = agree.length + 1;
      o.dropped = same.length - agree.length;
      o.repeat = same.some(function (z) { return Math.abs(z - o.zero) <= 4; });
      o.best = mean(agree.concat(o.zero));
      o.gap = o.best - (o.known ? o.stored : 0);
      o.change = nearest(o.gap);
      o.manual = manualCalc(sys, row, Math.round(o.m));
      if (o.known) {
        o.next = o.stored + o.change;
        o.manualNext = o.stored + o.manual.val;
        if (o.next < -127 || o.next > 127) { o.state = 'range'; return o; }
      }
      o.focus = believed(sys, row, o.gap * STEP * sys.sign);
      o.state = settled(sys, o.gap) ? 'ok' : 'write';
      // 稍早已經有兩筆以上互相吻合，只有這次不同：該懷疑的是這次。
      if (same.length >= 2 && !agree.length && Math.max.apply(null, same) - Math.min.apply(null, same) <= AGREE && !confirmed[row.no]) {
        o.state = 'recheck'; o.off = o.zero - mean(same); o.against = 'today';
      }
      return o;
    });

    // 四個距離的偏差本來就該差不多。有一個差很多，多半是那一次沒量好。
    var live = rows.filter(function (o) { return o.state === 'ok' || o.state === 'write'; });
    if (sysKey === 'passive' && live.length >= 3 && live.every(function (o) { return o.known; })) {
      var med = median(live.map(function (o) { return o.best; }));
      live.forEach(function (o) {
        var off = o.best - med;
        if (Math.abs(off) > 12 && !o.repeat && !confirmed[o.no]) { o.state = 'recheck'; o.off = off; o.against = 'others'; }
      });
    }
    live = live.filter(function (o) { return o.state !== 'recheck'; });
    var out = { sys: sys, rows: rows, live: live };

    if (sysKey === 'passive' && live.length >= 1) {
      var gaps = live.map(function (o) { return o.gap; });
      out.shift = mean(gaps);
      out.together = live.length >= 3 && Math.abs(out.shift) >= 2.5 &&
        Math.max.apply(null, gaps) - Math.min.apply(null, gaps) <= 8 &&
        gaps.every(function (g) { return g * out.shift > 0; });
      if (opt.follow) rows.forEach(function (o) {
        if (o.state !== 'empty' || !o.known) return;
        o.change = nearest(out.shift); o.next = o.stored + o.change; o.followed = true;
        o.state = o.next < -127 || o.next > 127 ? 'range' : settled(sys, out.shift) ? 'ok' : 'write';
      });
    }
    out.writes = rows.filter(function (o) { return o.state === 'write' && o.known && o.change !== 0; });
    out.needStored = rows.filter(function (o) { return o.state === 'write' && !o.known; });
    out.blocked = rows.filter(function (o) { return ['error', 'failed', 'swapped', 'range', 'recheck'].indexOf(o.state) >= 0; });
    out.measured = rows.filter(function (o) { return o.m !== undefined; });
    return out;
  }

  // 到位了沒。手冊沒有給容差，這是本站自訂的：被動 2 階以內（讀數的浮動），主動和基準差 10 以內（不到 1 階）。
  function settled(sys, gap) { return sys.okSteps ? Math.abs(nearest(gap)) <= sys.okSteps : Math.abs(gap) * STEP <= sys.okCounts; }

  // 這個誤差對某顆鏡頭的意義。
  function lensVerdict(o, lens) {
    if (o.focus === undefined || o.row.d < lens.near) return null;
    var n = stopNeeded(lens, o.row.d, o.focus);
    return { n: n, stop: stopLabel(n, lens), sharp: n <= lens.wide };
  }

  /* ---------- 紀錄 ---------- */
  // 同一次裡的多筆讀數取代表值：三筆以上以中位數為準，兩筆以後一筆為準，離太遠的不算。
  function settle(list) {
    var c = list.length >= 3 ? median(list) : list[list.length - 1];
    return mean(list.filter(function (z) { return Math.abs(z - c) <= AGREE; }));
  }
  var GAP = 4 * 3600 * 1000;   // 間隔 4 小時以上算另一次
  function sessions(rounds, sysKey) {
    var list = rounds.filter(function (r) { return r.sys === sysKey; }).sort(function (a, b) { return a.t - b.t; });
    var out = [];
    list.forEach(function (r) {
      var cur = out[out.length - 1];
      if (!cur || r.t - cur.last > GAP) { cur = { t: r.t, last: r.t, zeros: {}, rounds: 0 }; out.push(cur); }
      cur.last = r.t; cur.rounds++;
      r.rows.forEach(function (x) { if (x.zero != null) (cur.zeros[x.no] = cur.zeros[x.no] || []).push(x.zero); });
    });
    out.forEach(function (s) {
      s.mean = {};
      Object.keys(s.zeros).forEach(function (no) { s.mean[no] = settle(s.zeros[no]); });
      var v = Object.keys(s.mean).map(function (no) { return s.mean[no]; });
      s.offset = v.length ? mean(v) : null;
    });
    return out;
  }
  function pastOfToday(rounds, sysKey, now) {
    var s = sessions(rounds, sysKey), cur = s[s.length - 1];
    if (!cur || now - cur.last > GAP) return [];
    var out = [];
    Object.keys(cur.zeros).forEach(function (no) { cur.zeros[no].forEach(function (z) { out.push({ no: +no, zero: z }); }); });
    return out;
  }
  // 歷次平均：每一次的權重相同，不讓量比較多輪的那天佔便宜。
  function longTerm(rounds, sysKey) {
    var s = sessions(rounds, sysKey);
    return SYS[sysKey].rows.map(function (row) {
      var v = s.filter(function (x) { return x.mean[row.no] !== undefined; }).map(function (x) { return x.mean[row.no]; });
      if (v.length < 2) return { row: row, n: v.length };
      var val = nearest(mean(v));
      return { row: row, n: v.length, value: val, hex: hex8(val),
        worst: Math.max.apply(null, v.map(function (z) { return Math.abs(z - val); })) };
    });
  }

  /* ---------- 對焦以外的調整項目 ----------
     方向：手冊 A 章 [9] 從正面看，順時針往近、逆時針往 ∞；C-9 頁順時針變小、逆時針變大。
     所以手冊寫「轉往近距離」就是把值改小，「轉往 ∞」就是改大。 */
  // 德文和法文用逗號當小數點，例如「0,3」。「24,401」是千分位，拿掉
  function comma(s) { return s.replace(/^(\s*[+\-]?\s*)(\d{1,4}),(\d{1,3})(?![\d.,])/, function (all, a, b, c) { return b === '0' || c.length < 3 ? a + b + '.' + c : all; }); }
  function plain(raw) { return comma(norm(raw).replace(/[−–—‐]/g, '-')).replace(/[，,\s]/g, ''); }
  // 十進位整數。空白回傳 null，看不懂回傳 NaN
  function parseDec(raw) { var t = plain(raw); return t === '' ? null : /^[+-]?\d{1,5}$/.test(t) ? parseInt(t, 10) : NaN; }
  // 曝光差，例如 +0.3、-1/3、0.5EV
  function parseEV(raw) {
    var t = plain(raw).replace(/EV$/, ''), m;
    if (t === '') return null;
    if ((m = /^([+-]?)(\d+)\/(\d+)$/.exec(t))) return +m[3] ? (m[1] === '-' ? -1 : 1) * m[2] / m[3] : NaN;
    return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) ? parseFloat(t) : NaN;
  }
  // 快門時間換成 µs。可以寫 252、0.252 ms、1/3968；沒寫單位時，小於 10 當成 ms
  function parseTime(raw) {
    var t = plain(raw).replace(/[µΜμ]/g, 'U'), m;
    if (t === '') return null;
    if ((m = /^1\/(\d+(?:\.\d+)?)S?$/.exec(t))) return +m[1] ? 1e6 / m[1] : NaN;
    m = /^(\d+\.?\d*|\.\d+)(US|MS|S)?$/.exec(t);
    if (!m) return NaN;
    var v = parseFloat(m[1]), u = m[2] || (v < 10 ? 'MS' : 'US');
    return u === 'S' ? v * 1e6 : u === 'MS' ? v * 1000 : v;
  }
  function awayFromZero(x) { return (x < 0 ? -1 : 1) * Math.round(Math.abs(x)) + 0; }
  function in8(n) { return n >= -128 && n <= 127; }

  // C-5-2：轉盤。寫入值 = 讀數 − 設計值
  var DIALS = {
    speed: { item: '11', rows: [{ id: 'B', ref: 26, no: 29 }, { id: '30', ref: 130, no: 30 }, { id: '4000', ref: 221, no: 31 }] },
    comp: { item: '12', rows: [{ id: '+2', ref: 32, no: 33 }, { id: '0', ref: 128, no: 34 }, { id: '−2', ref: 224, no: 35 }] }
  };
  // 手冊沒說讀數是否已包含現有值。alt 是「已包含」時該寫的值：寫入後再讀一次，讀數變了才用它；
  // 算出來和現有值相同、轉盤卻還是對不上，也用它。
  function adjust(x, storedRaw) {
    var o = { x: x }, s = parseStored(storedRaw);
    if (s.error) { o.state = 'error'; o.field = 'stored'; o.error = s.error; return o; }
    o.known = !s.unknown;
    if (o.known) { o.stored = s.value; o.storedHex = s.text; }
    if (!in8(x)) { o.state = 'range'; return o; }
    o.next = x; o.hex = hex8(x);
    o.state = o.known && o.stored === x ? 'ok' : 'write';
    if (o.known && o.stored !== 0 && in8(o.stored + x)) o.alt = hex8(o.stored + x);
    return o;
  }
  function dial(key, readings, stored) {
    var D = DIALS[key];
    return D.rows.map(function (row) {
      var r = parseDec(readings[row.no]), o;
      if (r === null) { o = adjust(0, stored[row.no]); if (o.state !== 'error') { o.state = 'empty'; delete o.hex; delete o.alt; } }
      else if (!(r >= 0 && r <= 255)) o = { state: 'error', field: 'reading', error: '讀數是 0 到 255 的十進位數字。' };
      else {
        o = adjust(r - row.ref, stored[row.no]);
        var near = D.rows.slice().sort(function (a, b) { return Math.abs(a.ref - r) - Math.abs(b.ref - r); })[0];
        if (near !== row && o.state !== 'error') { o.state = 'swapped'; o.other = near; }
      }
      o.row = row; o.no = row.no; o.r = r; return o;
    });
  }

  // C-5-7：電池。4.1 V 時的讀數 − 143 寫到 No. 24，再加 12 寫到 No. 23
  function battery(reading, stored) {
    var r = parseDec(reading), rows = [{ id: '無負載', no: 23, add: 12 }, { id: '有負載', no: 24, add: 0 }];
    return rows.map(function (row) {
      var o = adjust((r || 0) - 143 + row.add, stored[row.no]);
      if (r === null) { if (o.state !== 'error') { o.state = 'empty'; delete o.hex; delete o.alt; } }
      else if (!(r >= 0 && r <= 255)) o = { state: 'error', field: 'reading', error: '讀數是 0 到 255 的十進位數字。' };
      else if (o.state !== 'error' && Math.abs(r - 143) > 30) o.far = true;
      row.d = 143; o.row = row; o.no = row.no; o.r = r; return o;
    });
  }

  // C-5-3：快門時間。1/4000 秒調到 244 µs，1 階 4 µs，值愈大愈慢
  var SPEEDS = [['1', 1035, 1000, 966, 0.05], ['1/2', 517.6, 500, 483, 0.05], ['1/4', 258.8, 250, 241.5, 0.05], ['1/8', 134, 125, 116.6, 0.1], ['1/15', 66.99, 62.5, 58.32, 0.1],
    ['1/30', 33.55, 31.3, 29.2, 0.1], ['1/60', 16.75, 15.63, 14.58, 0.1], ['1/125', 8.37, 7.81, 7.29, 0.1], ['1/250', 4.81, 3.91, 3.17, 0.3], ['1/500', 2.4, 1.95, 1.58, 0.3],
    ['1/1000', 1.21, 0.98, 0.8, 0.3], ['1/2000', 0.647, 0.49, 0.371, 0.4], ['1/4000', 0.37, 0.244, 0.161, 0.6], ['1/6000', 0.274, 0.163, 0.097, 0.75]];   // 檔位、上限、中心、下限（ms）、容差（EV）
  function shutter(timeRaw, storedRaw) {
    var t = parseTime(timeRaw), s = parseDec(storedRaw), o = { t: t, stored: s, known: s !== null };
    if (s !== null && !in8(s)) { o.state = 'error'; o.field = 'stored'; o.error = '現有值是十進位整數，例如 3 或 −5。'; return o; }
    if (t === null) { o.state = 'empty'; return o; }
    if (!(t > 0)) { o.state = 'error'; o.field = 'reading'; o.error = '寫成 252、0.252 ms 或 1/3968 都可以。'; return o; }
    if (t < 61 || t > 976) { o.state = 'far'; return o; }   // 差兩檔以上，多半是轉盤或單位不對
    o.ev = Math.log(t / 244) / Math.LN2;
    o.inRange = t >= 161 && t <= 370;
    o.change = -awayFromZero((t - 244) / 4) + 0;
    o.state = o.change === 0 ? 'ok' : 'write';
    if (o.known) { o.next = s + o.change; if (!in8(o.next)) o.state = 'range'; }
    return o;
  }

  // C-5-4：測光。手冊只給方向，沒給 1 階是幾 EV；量過兩次之後用這兩次推出下一個值
  function meter(trials) {
    var list = [], o = {};
    for (var i = 0; i < trials.length; i++) {
      var e = parseEV(trials[i].ev), v = parseDec(trials[i].v);
      if (e === null) { if (v !== null && !in8(v)) return { state: 'error', field: 'v', at: i, error: '值是十進位整數，例如 3 或 −5。' }; continue; }
      if (!(Math.abs(e) <= 8)) return { state: 'error', field: 'ev', at: i, error: '曝光差寫成 +0.3 或 −0.5。' };
      if (v !== null && !in8(v)) return { state: 'error', field: 'v', at: i, error: '值是十進位整數，例如 3 或 −5。' };
      list.push({ ev: e, v: v });
    }
    if (!list.length) return { state: 'empty' };
    var b = list[list.length - 1], a = list.length > 1 ? list[0] : null;
    o.ev = b.ev; o.v = b.v; o.inRange = Math.abs(b.ev) <= 0.5 + 1e-9; o.n = list.length;
    if (Math.abs(b.ev) < 0.05) { o.state = 'ok'; return o; }
    o.state = 'write'; o.up = b.ev < 0;
    if (!a || a.v === null || b.v === null) return o;
    if (a.v === b.v) { o.state = 'stuck'; return o; }
    o.per = (b.ev - a.ev) / (b.v - a.v);   // 1 階改變幾 EV；方向固定，值愈大曝光愈多
    if (!(o.per > 1e-6)) { o.state = 'stuck'; return o; }
    o.next = b.v - awayFromZero(b.ev / o.per) + 0;
    if (o.next === b.v) o.state = 'ok'; else if (!in8(o.next)) o.state = 'range';
    return o;
  }

  // C-5-5：TTL 閃光燈。曝光差 ÷ −0.33，加上現有值，結果要在 ±3 之內；±0.5 EV 以內不用調
  function flash(evRaw, storedRaw) {
    var e = parseEV(evRaw), s = parseDec(storedRaw), o = { ev: e, stored: s, known: s !== null };
    if (s !== null && !(Math.abs(s) <= 9)) { o.state = 'error'; o.field = 'stored'; o.error = '現有值應該在 −3 到 +3 之間。'; return o; }
    if (e === null) { o.state = 'empty'; return o; }
    if (!(Math.abs(e) <= 8)) { o.state = 'error'; o.field = 'reading'; o.error = '曝光差寫成 +0.7 或 −1.3。'; return o; }
    o.change = awayFromZero(e / -0.33);
    if (Math.abs(e) <= 0.5 + 1e-9) { o.state = 'ok'; return o; }
    o.state = 'write';
    if (o.known) { o.next = s + o.change; if (Math.abs(o.next) > 3) o.state = 'range'; }
    return o;
  }

  // C-5-8：快門次數 = 09（萬位）接 08（後四位）
  function shots(hiRaw, loRaw) {
    var hi = parseDec(hiRaw), lo = parseDec(loRaw);
    if (hi !== null && !(hi >= 0 && hi <= 99)) return { state: 'error', field: '09', error: '09 是萬位，最多兩位數。' };
    if (lo !== null && !(lo >= 0 && lo <= 9999)) return { state: 'error', field: '08', error: '08 是後四位，最多四位數。' };
    if (hi === null || lo === null) return { state: 'empty', part: hi !== null || lo !== null };
    return { state: 'ok', n: hi * 10000 + lo };
  }

  root.AF = {
    SYS: SYS, LENSES: LENSES, STOPS: STOPS, STEP: STEP,
    toHex: toHex, hex8: hex8, signed8: signed8, norm: norm, nearest: nearest, median: median,
    parseReading: parseReading, parseStored: parseStored, parseNote: parseNote,
    manualCalc: manualCalc, believed: believed, stopNeeded: stopNeeded, stopLabel: stopLabel,
    evaluate: evaluate, lensVerdict: lensVerdict, sessions: sessions, pastOfToday: pastOfToday, longTerm: longTerm,
    DIALS: DIALS, SPEEDS: SPEEDS, parseDec: parseDec, parseEV: parseEV, parseTime: parseTime,
    dial: dial, battery: battery, shutter: shutter, meter: meter, flash: flash, shots: shots
  };
})(typeof window !== 'undefined' ? window : globalThis);
