/* 首頁切換，以及對焦以外的六個功能。計算在 core.js，共用零件在 ui.js。 */
(function () {
  'use strict';
  var AF = window.AF, UI = window.UI, $ = function (id) { return document.getElementById(id); }, root = document.documentElement;
  var KEY = 'g2-pages-v1', signed = UI.signed, turnTo = UI.turnTo;

  /* ---------- 狀態 ---------- */
  function fresh() {
    return { v: 1, dials: { r: {}, s: {} }, count: { hi: '', lo: '' }, shutter: { t: '', s: '' }, flash: { e: '', s: '' }, battery: { r: '', s: {} },
      meter: { key: 'ttl', '04': { v1: '', e1: '', v2: '', e2: '' }, '05': { v1: '', e1: '', v2: '', e2: '' }, '06': { v1: '', e1: '', v2: '', e2: '' }, '07': { v1: '', e1: '', v2: '', e2: '' } } };
  }
  function load() {
    var s = fresh(), o = null;
    try { o = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* 沒有儲存空間也能用 */ }
    if (o && o.v === 1) Object.keys(s).forEach(function (k) { if (k !== 'v' && o[k] && typeof o[k] === 'object') Object.assign(s[k], o[k]); });
    if (s.meter.key !== 'ext') s.meter.key = 'ttl';
    return s;
  }
  var S = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 同上 */ } }
  function at(path) { return path.split('.').reduce(function (o, k) { return o && o[k]; }, S); }
  function put(path, v) { var p = path.split('.'), last = p.pop(); p.reduce(function (o, k) { return o[k]; }, S)[last] = v; }

  /* ---------- 小工具 ---------- */
  function dec(n) { return (n < 0 ? '−' : '') + Math.abs(n); }
  function ev(n) { var r = Math.round(n * 100) / 100; return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(2).replace(/0$/, '') + ' EV'; }
  function box(path, label, ph, mode, more) {   // 輸入框。會有負號的不能用數字鍵盤，手機的數字鍵盤沒有負號
    var id = 'i-' + path.replace(/\./g, '-');
    return '<input id="' + id + '" data-k="' + path + '" aria-label="' + label + '" placeholder="' + ph + '" value="' + UI.esc(at(path) || '') + '" inputmode="' + (mode || 'text') + '" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" enterkeyhint="next"' + (more || '') + '>';
  }
  function field(path, label, ph, mode) { var id = 'i-' + path.replace(/\./g, '-'); return '<div class="field"><label for="' + id + '">' + label + '</label>' + box(path, label, ph, mode) + '</div>'; }
  function ptRow(key, name, sub, mid, cls) { return '<div class="pt' + (cls || '') + '" data-row="' + key + '"><div class="pt-d">' + name + (sub ? '<small>' + sub + '</small>' : '') + '</div>' + mid + '<div class="pt-out"></div><div class="pt-g"></div></div>'; }
  function invalid(path, on) { var i = $('i-' + path.replace(/\./g, '-')); if (!i) return; if (on) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); }
  var TICK = '<svg viewBox="0 0 28 28" role="img" aria-label="不用改"><path d="M7 14.8l4.6 4.6L21.4 9"/></svg>';
  function out(page, key, result, text) {
    var r = document.querySelector('#' + page + ' [data-row="' + key + '"]');
    r.querySelector('.pt-out').innerHTML = result; r.querySelector('.pt-g').innerHTML = text; r.querySelectorAll('.pt-g > p').forEach(UI.keep);
  }
  function p(t, bad) { return '<p' + (bad ? ' class="bad"' : '') + '>' + t + '</p>'; }
  function btns(page, go) { return '<div class="btns">' + (go ? '<a class="btn solid" href="#' + page + '-write">看寫入步驟</a>' : '') + '<button type="button" class="btn" data-do="clear" data-page="' + page + '">清空讀數</button></div>'; }
  function verdict(page, html) { var v = $(page + '-verdict'); v.innerHTML = html; UI.keep(v); }
  // 寫入區：lead 是一行摘要，saved 表示可以按「存好了」
  function setWrite(page, cfg, saved) {
    var go = cfg.items && cfg.items.length, lead = $(page + '-lead'), P = pages[page], shape = JSON.stringify([cfg.items || 0, cfg.demo]);
    lead.innerHTML = go ? cfg.items.map(function (w, i) { return '<span class="nb">' + (cfg.mode === 3 ? 'No. ' : '') + w.no + ' 寫 ' + w.to + (i < cfg.items.length - 1 ? '，' : '') + '</span>'; }).join('') : '<span class="nb">算出要改的值之後，</span><span class="nb">這裡會換成你的數字。</span>';
    if (P.shape !== shape) { P.shape = shape; P.write.set(UI.writeSteps(cfg)); }
    $(page + '-after').innerHTML = go && saved ? '<div class="btns"><button type="button" class="btn solid" data-do="saved" data-page="' + page + '">存好了</button></div><p class="small">現有值會換成剛寫的值，讀數清空。</p>' : '';
  }
  function gauge(v, max, band) { var t = max > 1 ? [0.5, 1] : [0.3, 0.6]; return UI.scale(v / max, [[-t[1] / max, '−' + t[1]], [-t[0] / max, '−' + t[0], max < 1], [t[0] / max, '+' + t[0], max < 1], [t[1] / max, '+' + t[1] + ' EV']], band / max, Math.abs(v) <= band + 1e-9 ? 'good' : 'bad'); }

  /* ---------- 轉盤 C-5-2 ---------- */
  var DIAL = { speed: { name: '快門轉盤', spot: 'speed' }, comp: { name: '曝光補償轉盤', spot: 'comp' } };
  function hexItems(rows, idOf) { return rows.filter(function (o) { return o.state === 'write'; }).map(function (o) { return { no: o.no, id: idOf(o), from: o.known ? o.storedHex : undefined, to: o.hex, up: o.known ? o.next > o.stored : undefined }; }); }
  function dialRows() { return ['speed', 'comp'].reduce(function (all, k) { return all.concat(AF.dial(k, S.dials.r, S.dials.s).map(function (o) { o.key = k; return o; })); }, []); }
  var pages = {};
  pages.dials = {
    build: function () {
      $('dials-panel').innerHTML = ['speed', 'comp'].map(function (k) {
        var D = AF.DIALS[k];
        return '<h3 class="blk">' + DIAL[k].name + '</h3><div class="row-head" aria-hidden="true"><span>位置</span><span>' + D.item + ' 讀數</span><span>現有值</span><span>寫入</span></div>' + D.rows.map(function (r) {
          return ptRow(r.no, r.id, 'No. ' + r.no, box('dials.r.' + r.no, DIAL[k].name + '在 ' + r.id + ' 的讀數', '設計 ' + r.ref, 'numeric') + box('dials.s.' + r.no, 'No. ' + r.no + ' 現有值', '--', 'text', ' data-stored maxlength="2"')); }).join('');
      }).join('');
    },
    read: function () {
      var steps = UI.enter();
      ['speed', 'comp'].forEach(function (k) {
        var D = AF.DIALS[k], order = k === 'speed' ? [2, 1, 0] : [0, 1, 2];
        steps.push(turnTo(D.item, '    ', '數字是十進位。', { group: DIAL[k].name, main: UI.four(D.rows[order[0]].ref) }));
        order.forEach(function (i) { var r = D.rows[i]; steps.push({ name: '位置 ' + r.id, t: DIAL[k].name + '轉到「' + r.id + '」，抄下讀數。', sub: '設計值是 ' + r.ref + '。', spot: DIAL[k].spot, main: UI.four(r.ref), count: D.item, blink: 'count' }); });
      });
      steps.push({ group: '現有值', name: '抄現有值', t: 'A.B.C. 撥桿撥到「±1.0」，轉到 No. 29–31 和 33–35，抄下現有值。', sub: '只看不改：主開關留在 ON，不要按快門。這也是你的備份。', spot: 'abc', main: '  00', count: '29', blink: 'count' });
      return steps;
    },
    update: function () {
      var rows = dialRows(), n = 0, alt = false, noStored = false, done = 0;
      rows.forEach(function (o) {
        var item = AF.DIALS[o.key].item, sum = o.r === null || o.x === undefined ? '' : o.r + ' − ' + o.row.ref + ' = ' + dec(o.x), t = '', res = '';
        invalid('dials.r.' + o.no, o.state === 'error' && o.field === 'reading'); invalid('dials.s.' + o.no, o.state === 'error' && o.field === 'stored');
        if (o.state === 'error') t = p(o.error, true);
        else if (o.state === 'swapped') t = p('這比較像 ' + o.other.id + ' 的讀數。', true) + p('檢查是不是填錯格，或轉盤沒轉到位。');
        else if (o.state === 'range') t = p('和設計值差太多，超出可以寫入的範圍。', true) + p('確認轉盤位置和讀數。');
        else if (o.state === 'ok') { done++; res = TICK; t = p(sum + '。<span class="good">和現有值相同，不用改</span>') + (o.alt ? p('刻度還是對不上的話，改寫 ' + o.alt + ' 再試。') : ''); }
        else if (o.state === 'write') {
          n++; res = '<output>' + o.hex + '</output>'; t = p(sum + '，換成十六進位是 ' + o.hex + '。');
          if (o.alt) { alt = true; t += p('寫入後再讀一次 ' + item + '。讀數跟著變了，就改寫 ' + o.alt + '。'); }
          if (!o.known) noStored = true;
        }
        out('dials', o.no, res, t);
      });
      var h = !n && !done ? '<p class="hint">轉盤轉到指定的位置，填入讀數就會開始算。</p>' : '<h3>' + (n ? '需修改 ' + n + ' 項' : '不需修改') + '</h3>';
      if (noStored) h += p('現有值不影響計算，但改之前要抄下來當備份。');
      if (alt) h += p('手冊沒有說明讀數是否已經包含現有值，所以寫入後要再讀一次。');
      verdict('dials', h + (n || done ? btns('dials', n) : ''));
      setWrite('dials', { mode: 3, demo: { no: 29, any: true }, items: hexItems(rows, function (o) { return (o.key === 'speed' ? '快門 ' : '補償 ') + o.row.id; }) }, true);
    },
    saved: function () { dialRows().forEach(function (o) { if (o.state === 'write') S.dials.s[o.no] = o.hex; }); S.dials.r = {}; },
    clear: function () { S.dials.r = {}; }
  };

  /* ---------- 快門次數 C-5-8 ---------- */
  pages.count = {
    build: function () { $('count-panel').innerHTML = '<div class="fields">' + field('count.hi', '09（萬位）', '02', 'numeric') + field('count.lo', '08（後四位）', '4401', 'numeric') + '</div>'; },
    read: function () {
      return UI.enter().concat([
        turnTo('08', '4401', '主 LCD 是後四位，抄下來。', { group: '讀數' }),
        turnTo('09', '  02', '主 LCD 是萬位，抄下來。'), UI.off()]);
    },
    update: function () {
      var o = AF.shots(S.count.hi, S.count.lo);
      invalid('count.hi', o.field === '09'); invalid('count.lo', o.field === '08');
      verdict('count', o.state === 'error' ? p(o.error, true) : o.state === 'empty' ? '<p class="hint">' + (o.part ? '兩格都填才算得出來。' : '填入兩個數字。手冊的例子：09 是 02、08 是 4401，就是 24401 張。') + '</p>'
        : '<div class="shots">' + UI.lcd(('     ' + o.n).slice(-Math.max(5, String(o.n).length)), '快門次數') + '</div><h3>' + String(o.n).replace(/\B(?=(\d{3})+$)/g, ',') + ' 張</h3>' + p('記憶體用 6F 清空過的相機，數字不是從出廠算起。') + btns('count'));
    },
    clear: function () { S.count = fresh().count; }
  };

  /* ---------- 快門時間 C-5-3 ---------- */
  pages.shutter = {
    build: function () {
      $('shutter-panel').innerHTML = '<div class="fields">' + field('shutter.t', '測到的時間', '例如 252') + field('shutter.s', '02 現有值', '例如 3') + '</div><div class="msg" id="shutter-msg"></div>';
      $('shutter-table').innerHTML = AF.SPEEDS.map(function (r) { return '<tr' + (r[0] === '1/4000' ? ' class="sum"' : '') + '><td>' + r[0] + (r[0] === '1/6000' ? '（AUTO）' : '') + '</td><td>' + r[1] + '</td><td>' + r[2] + '</td><td>' + r[3] + '</td><td>±' + r[4].toFixed(2) + '</td></tr>'; }).join('');
    },
    read: function () {
      return UI.enter().concat([
        turnTo('02', '   3', '主 LCD 是現有值，抄下來當備份。數字是十進位，左端有負號就是負數。', { group: '測量' }),
        { name: '快門轉盤', t: '快門轉盤轉到「4000」。', spot: 'speed', main: '   3', count: '02', blink: 'count' },
        { name: '裝上測試器', t: '背蓋開著，把相機裝上快門測試器。', spot: 'back', main: '   3', count: '02', blink: 'count' },
        { name: '按快門', t: '按快門，抄下測試器顯示的時間。', sub: '停在 02 時快門會正常動作，不用離開調整模式。', spot: 'shutter', main: '   3', count: '02', blink: 'count' }]);
    },
    update: function () {
      var o = AF.shutter(S.shutter.t, S.shutter.s), h = '', m = '', items = null;
      invalid('shutter.t', o.field === 'reading'); invalid('shutter.s', o.field === 'stored' || (o.state === 'range'));
      if (o.ev !== undefined) m = gauge(o.ev, 0.9, 0.6) + p('比 244 µs ' + (o.t > 244 ? '慢 ' : '快 ') + Math.abs(Math.round(o.t - 244)) + ' µs（' + ev(o.ev) + '），' + (o.inRange ? '在容許範圍內。' : '<span class="bad">超出容許範圍 161–370 µs。</span>'));
      if (o.state === 'empty') h = '<p class="hint">填入測試器顯示的時間。沒寫單位就當成 µs，寫 1/3968 也可以。</p>';
      else if (o.state === 'error') h = p(o.error, true);
      else if (o.state === 'far') h = p('和 1/4000 秒差太多。', true) + p('確認快門轉盤在「4000」，單位也沒填錯。');
      else if (o.state === 'ok') { m = gauge(o.ev, 0.9, 0.6) + p('<span class="good">已經在 244 µs，不用調</span>'); h = '<h3>不需修改</h3>' + btns('shutter'); }
      else if (o.state === 'range') h = p('算出來是 ' + dec(o.next) + '，超出可以寫入的範圍。', true) + p('確認現有值沒抄錯。');
      else {
        h = '<h3>' + (o.known ? '02 改為 ' + dec(o.next) : '現有值要 ' + signed(o.change)) + '</h3>' + p('1 階是 4 µs，要' + (o.change > 0 ? '加 ' : '減 ') + Math.abs(o.change) + ' 階。') + (o.known ? '' : p('填入現有值才知道要寫什麼。')) + (o.inRange ? p('還在容許範圍內，不調也可以。') : '') + btns('shutter', o.known);
        if (o.known) items = [{ no: '02', from: dec(o.stored), to: dec(o.next), up: o.change > 0 }];
      }
      $('shutter-msg').innerHTML = m; UI.keep($('shutter-msg')); verdict('shutter', h);
      setWrite('shutter', { mode: 1, demo: { no: '02', hint: '太慢就變小（順時針），太快就變大（逆時針）。' }, items: items, after: { name: '再量一次', t: '按快門，再量一次時間。', sub: '接近 244 µs 就往下存入，還差就重複上面幾步。', spot: 'shutter' } }, true);
    },
    saved: function () { var o = AF.shutter(S.shutter.t, S.shutter.s); S.shutter = { t: '', s: dec(o.next) }; },
    clear: function () { S.shutter.t = ''; }
  };

  /* ---------- 測光 C-5-4 ---------- */
  var METER = { ttl: { name: 'TTL 測光', lens: 'Planar 45mm f/2', f: '5.6', items: [['04', 8], ['05', 15]] }, ext: { name: '外部測光', lens: 'Hologon 16mm f/8', f: '8', items: [['06', 8], ['07', 15]] } };
  pages.meter = {
    build: function () {
      var M = METER[S.meter.key];
      $('meter-seg').innerHTML = '<legend>測光系統</legend><div>' + ['ttl', 'ext'].map(function (k) { return '<label><input type="radio" name="meter" value="' + k + '"' + (S.meter.key === k ? ' checked' : '') + '><span>' + METER[k].name + '</span></label>'; }).join('') + '</div>';
      $('meter-panel').innerHTML = M.items.map(function (it) {
        return '<h3 class="blk">' + it[0] + '<span>LV ' + it[1] + '</span></h3><div class="row-head even" aria-hidden="true"><span></span><span>值</span><span>曝光差</span><span>下次</span></div><div data-row="' + it[0] + '" class="pair">' + [1, 2].map(function (i) {
          return '<div class="pt even"><div class="pt-d t">第 ' + i + ' 次</div>' + box('meter.' + it[0] + '.v' + i, it[0] + ' 第 ' + i + ' 次的值', i === 1 ? '現有' : '改後') + box('meter.' + it[0] + '.e' + i, it[0] + ' 第 ' + i + ' 次的曝光差', '+0.3') + (i === 2 ? '<div class="pt-out"></div>' : '') + '</div>'; }).join('') + '<div class="pt-g"></div></div>';
      }).join('');
      $('meter-which').innerHTML = '目前是' + (S.meter.key === 'ttl' ? ' ' : '') + M.name + '的步驟。<button type="button" class="link" data-do="meter">換成' + (S.meter.key === 'ttl' ? '' : ' ') + METER[S.meter.key === 'ttl' ? 'ext' : 'ttl'].name + '</button>';
    },
    read: function () {
      var M = METER[S.meter.key], ttl = S.meter.key === 'ttl', steps = [
        { group: '準備', name: '鏡頭', t: '裝上 ' + M.lens + (ttl ? '，光圈轉到 5.6。' : '。'), spot: ttl ? 'aperture' : 'lens', main: 'AF  ', count: '00' },
        { name: '快門轉盤', t: '快門轉盤轉到「AUTO」。', spot: 'speed', main: 'AF  ', count: '00' },
        { name: 'ISO', t: '底片感光度設成 ISO 100。', spot: 'iso', main: ' 100', count: '00' }].concat(UI.enter());
      M.items.forEach(function (it) {
        steps.push(turnTo(it[0], '   3', '主 LCD 是現有值，抄下來當備份。數字是十進位。', { group: 'LV ' + it[1] }));
        steps.push({ name: '測試器', t: '相機裝上 AE 測試器，亮度設成 LV ' + it[1] + '，K 值 1.3。', spot: 'back', main: '   3', count: it[0], blink: 'count' });
        steps.push({ name: '按快門', t: '按快門，抄下測試器顯示的曝光差（ΔEV）。', sub: '停在這一項時快門會正常動作，不用離開調整模式。', spot: 'shutter', main: '   3', count: it[0], blink: 'count' });
      });
      return steps;
    },
    update: function () {
      var M = METER[S.meter.key], items = [], any = false, guess = false, first = false, fine = 0;
      M.items.forEach(function (it) {
        var d = S.meter[it[0]], o = AF.meter([{ v: d.v1, ev: d.e1 }, { v: d.v2, ev: d.e2 }]), t = '', res = '';
        [1, 2].forEach(function (i) { invalid('meter.' + it[0] + '.v' + i, o.field === 'v' && o.at === i - 1); invalid('meter.' + it[0] + '.e' + i, o.field === 'ev' && o.at === i - 1); });
        if (o.ev !== undefined) { any = true; t = gauge(o.ev, 1.5, 0.5); if (o.inRange) fine++; }
        if (o.state === 'error') t = p(o.error, true);
        else if (o.state === 'ok') { res = TICK; t += p('<span class="good">接近 0 EV，可以存入</span>'); }
        else if (o.state === 'stuck') t += p('值改了，曝光差卻沒有往對的方向變。', true) + p('確認兩次的數字，或再量一次。');
        else if (o.state === 'range') t += p('算出來超出可以寫入的範圍。', true) + p('確認兩次的數字。');
        else if (o.state === 'write') {
          t += p((o.up ? '曝光不足，值要改大：從正面看，逆時針。' : '曝光過多，值要改小：從正面看，順時針。'));
          if (o.next !== undefined) { guess = true; res = '<output>' + dec(o.next) + '</output>'; t += p('1 階約 ' + o.per.toFixed(2) + ' EV，下次寫 ' + dec(o.next) + '。'); items.push({ no: it[0], id: 'LV ' + it[1], from: dec(o.v), to: dec(o.next), up: o.next > o.v }); }
          else { first = true; t += p('先改幾階再量一次，填到「第 2 次」。'); }
        }
        var r = document.querySelector('#meter [data-row="' + it[0] + '"]'); r.querySelector('.pt-out').innerHTML = res; r.querySelector('.pt-g').innerHTML = t; r.querySelectorAll('.pt-g > p').forEach(UI.keep);
      });
      var h = '<h3>測量條件</h3><dl class="set"><div><dt>鏡頭</dt><dd>' + M.lens + '</dd></div><div><dt>光圈</dt><dd>f/' + M.f + '</dd></div><div><dt>快門</dt><dd>AUTO</dd></div><div><dt>感光度</dt><dd>ISO 100</dd></div><div><dt>容許範圍</dt><dd>±0.5 EV</dd></div></dl>';
      h += p('手冊的原則：LV 15 調基準，LV 8 調斜率。');
      if (first || guess) h += p('手冊只寫往哪邊轉，沒有寫 1 階是幾 EV。填兩次，就能推算下一個值。');
      if (fine === 2) h += p('兩個亮度都在容許範圍內，不調也可以。');
      verdict('meter', h + (any ? btns('meter', true) : ''));
      setWrite('meter', { mode: 1, demo: { no: M.items[0][0], hint: '過曝就變小（順時針），不足就變大（逆時針）。' }, items: items, after: { name: '再量一次', t: '按快門，再量一次曝光差。', sub: '接近 0 EV 就往下做，還差就重複上面幾步。', spot: 'shutter' } });
    },
    clear: function () { var f = fresh().meter; METER[S.meter.key].items.forEach(function (it) { S.meter[it[0]] = f[it[0]]; }); }
  };

  /* ---------- 閃光燈 C-5-5 ---------- */
  pages.flash = {
    build: function () { $('flash-panel').innerHTML = '<div class="fields">' + field('flash.e', '曝光差（ΔEV）', '例如 +0.7') + field('flash.s', '03 現有值', '−3 到 +3') + '</div><div class="msg" id="flash-msg"></div>'; },
    read: function () {
      return UI.enter().concat([
        turnTo('03', '   0', '主 LCD 是現有值，抄下來當備份。數字是十進位。', { group: '現有值' }), UI.off(),
        { group: '測量', name: '底片', t: '裝底片。手冊用的是 Ektachrome 64。', sub: '寫入時要開背蓋，這捲會曝光，用不要的底片。', spot: 'back', main: 'AF  ', count: '01' },
        { name: '鏡頭', t: '裝上 Planar 45mm f/2，光圈轉到 4。', spot: 'aperture', main: 'AF  ', count: '01' },
        { name: '閃光燈', t: '裝上 TLA 系列閃光燈。', spot: 'shoe', main: 'AF  ', count: '01' },
        { name: '快門轉盤', t: '快門轉盤轉到「AUTO」。', spot: 'speed', main: 'AF  ', count: '01' },
        { name: 'ISO', t: '底片感光度設成 ISO 100。', spot: 'iso', main: ' 100', count: '01' },
        { name: '架設相機', t: '相機上腳架，離閃光測光表 2 m。', sub: '被攝體用 18% 灰卡，擋掉其他光線。', spot: 'index', main: 'AF  ', count: '01' },
        { name: '按快門', t: '按快門擊發閃光燈，抄下曝光差（ΔEV）。', spot: 'shutter', main: 'AF  ', count: '01' }]);
    },
    update: function () {
      var o = AF.flash(S.flash.e, S.flash.s), h = '', m = '', items = null;
      invalid('flash.e', o.field === 'reading'); invalid('flash.s', o.field === 'stored');
      if (o.ev !== null && o.change !== undefined) m = gauge(o.ev, 1.5, 0.5) + p(ev(o.ev) + ' ÷ −0.33 ≈ ' + dec(o.change) + (o.known && o.state !== 'ok' ? '，加上現有值 ' + dec(o.stored) + ' 是 ' + dec(o.next) + '。' : '。'));
      if (o.state === 'empty') h = '<p class="hint">填入閃光測光表量到的曝光差。</p>';
      else if (o.state === 'error') h = p(o.error, true);
      else if (o.state === 'ok') { m = gauge(o.ev, 1.5, 0.5) + p('<span class="good">在 ±0.5 EV 以內，不用調</span>'); h = '<h3>不需修改</h3>' + btns('flash'); }
      else if (o.state === 'range') h = '<h3>超出 ±3，不要寫入</h3>' + p('手冊說值不在 −3 到 +3 之間，代表問題可能在別的地方。') + btns('flash');
      else {
        h = '<h3>' + (o.known ? '03 改為 ' + dec(o.next) : '現有值要 ' + signed(o.change)) + '</h3>' + (o.known ? '' : p('填入現有值才知道要寫什麼。')) + p('存好之後再量一次，直到曝光差在 ±0.5 EV 以內。') + btns('flash', o.known);
        if (o.known) items = [{ no: '03', from: dec(o.stored), to: dec(o.next), up: o.change > 0 }];
      }
      $('flash-msg').innerHTML = m; UI.keep($('flash-msg')); verdict('flash', h);
      setWrite('flash', { mode: 1, demo: { no: '03' }, items: items }, true);
    },
    saved: function () { var o = AF.flash(S.flash.e, S.flash.s); S.flash = { e: '', s: dec(o.next) }; },
    clear: function () { S.flash.e = ''; }
  };

  /* ---------- 電池 C-5-7 ---------- */
  pages.battery = {
    build: function () {
      $('battery-panel').innerHTML = '<div class="fields one">' + field('battery.r', '4.1 V 時的 14 讀數', '設計 143', 'numeric') + '</div><div class="row-head three" aria-hidden="true"><span>項目</span><span>現有值</span><span>寫入</span></div>' +
        [[23, '無負載'], [24, '有負載']].map(function (r) { return ptRow(r[0], 'No. ' + r[0], r[1], box('battery.s.' + r[0], 'No. ' + r[0] + ' 現有值', '--', 'text', ' data-stored maxlength="2"'), ' three'); }).join('');
    },
    read: function () {
      return [{ group: '電源', name: '接上電源', t: '假電池放進電池室，穩壓電源設成 6 V。', sub: '正負極不要接反。', spot: 'all', main: 'AF  ', count: '00' }].concat(UI.enter(), [
        turnTo('14', ' 143', '數字是十進位。', { group: '讀數' }),
        { name: '降到 4.1 V', t: '電源慢慢降到 4.1 V，抄下主 LCD 的讀數。', spot: 'lcd', main: ' 143', count: '14', blink: 'count' },
        { name: '調回 6 V', t: '電源調回 6 V。', sub: '寫入時要用 6 V。', spot: 'all', main: ' 209', count: '14', blink: 'count' },
        { name: '抄現有值', t: 'A.B.C. 撥桿撥到「±1.0」，轉到 No. 23 和 24，抄下現有值。', sub: '只看不改：主開關留在 ON，不要按快門。', spot: 'abc', main: '  00', count: '23', blink: 'count' }]);
    },
    update: function () {
      var rows = AF.battery(S.battery.r, S.battery.s), n = 0, h = '';
      invalid('battery.r', rows[0].field === 'reading');
      rows.forEach(function (o) {
        var t = '', res = ''; invalid('battery.s.' + o.no, o.field === 'stored');
        if (o.state === 'error') t = o.field === 'stored' ? p(o.error, true) : '';
        else if (o.state === 'write' || o.state === 'ok') { t = p((o.no === 24 ? o.r + ' − 143 = ' : o.r + ' − 143 + 12 = ') + dec(o.x) + '，換成十六進位是 ' + o.hex + '。'); res = o.state === 'ok' ? TICK : '<output>' + o.hex + '</output>'; if (o.state === 'write') n++; }
        else if (o.state === 'range') t = p('超出可以寫入的範圍。', true);
        out('battery', o.no, res, t);
      });
      if (rows[0].r === null) h = '<p class="hint">填入 4.1 V 時的讀數。</p>';
      else if (rows[0].field === 'reading') h = p(rows[0].error, true);
      else {
        h = '<h3>' + (n ? '需修改 ' + n + ' 項' : '不需修改') + '</h3>';
        if (rows[1].far) h += p('讀數和 143 差很多。', true) + p('確認電源真的在 4.1 V，不是 6 V。');
        h += btns('battery', n && !rows[1].far);
      }
      verdict('battery', h);
      setWrite('battery', { mode: 3, demo: { no: 23, any: true }, items: rows[1].far ? null : hexItems(rows, function (o) { return o.row.id; }) }, true);
    },
    saved: function () { AF.battery(S.battery.r, S.battery.s).forEach(function (o) { if (o.state === 'write') S.battery.s[o.no] = o.hex; }); S.battery.r = ''; },
    clear: function () { S.battery.r = ''; }
  };

  /* ---------- 事件 ---------- */
  function mount(name) {   // 第一次打開才建立，照片也到那時才下載
    var P = pages[name]; if (!P || P.on) return;
    P.on = true; P.build(); P.readP = UI.mountPlayer($(name + '-player')); P.readP.set(P.read());
    if ($(name + '-wplayer')) P.write = UI.mountPlayer($(name + '-wplayer'));
    P.update();
  }
  function redraw(name) { var P = pages[name]; P.build(); P.update(); save(); }
  document.addEventListener('input', function (e) {
    var k = e.target.getAttribute && e.target.getAttribute('data-k'); if (!k) return;
    put(k, e.target.value); pages[k.split('.')[0]].update(); save();
  });
  document.addEventListener('keydown', function (e) {   // Enter 跳到下一格
    if (e.key !== 'Enter' || e.isComposing || !e.target.hasAttribute || !e.target.hasAttribute('data-k')) return;
    e.preventDefault();
    var all = [].slice.call(e.target.closest('.panel').querySelectorAll('input')), n = all[all.indexOf(e.target) + 1]; if (n) n.focus(); else e.target.blur();
  });
  function setMeter(k) { S.meter.key = k; pages.meter.shape = ''; redraw('meter'); pages.meter.readP.set(pages.meter.read()); }
  document.addEventListener('change', function (e) { if (e.target.name === 'meter') { setMeter(e.target.value); document.querySelector('[name="meter"]:checked').focus(); } });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-do]'); if (!b) return;
    var act = b.getAttribute('data-do'), page = b.getAttribute('data-page');
    if (act === 'meter') { setMeter(S.meter.key === 'ttl' ? 'ext' : 'ttl'); document.querySelector('#meter-which .link').focus(); return; }
    pages[page][act](); redraw(page);
    if (act === 'saved') $(page + '-calc').scrollIntoView();
  });

  /* ---------- 換頁：網址的 # 決定顯示哪一頁，對應表在 index.html 開頭 ---------- */
  var links = [], parts = [], homeY = null, brand = document.querySelector('#nav .brand');
  function spy() {
    $('nav').classList.toggle('scrolled', window.scrollY > 8);
    var now = '';
    parts.forEach(function (s) { if (!s.hidden && s.getBoundingClientRect().top < window.innerHeight * 0.4) now = '#' + s.id; });
    links.forEach(function (a) { if (a.hash === now) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  }
  function route(first) {
    var name = window.pageOf(), old = root.dataset.page, el = $(name), target = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
    if (!first && name === old) return;   // 同一頁裡的連結交給瀏覽器捲動
    if (old === 'home' && !first) homeY = window.scrollY;
    root.dataset.page = name; mount(name);
    var h = el.querySelector('h1'), title = name === 'home' ? '' : h.textContent;
    document.title = (title ? title + '｜' : '') + 'Contax G2 校正';
    brand.setAttribute('href', name === 'home' ? '#top' : '#menu');
    $('nav-in').innerHTML = [].map.call(el.querySelectorAll('[data-nav]'), function (s) { return '<a href="#' + s.id + '">' + s.getAttribute('data-nav') + '</a>'; }).join('');
    links = [].slice.call(document.querySelectorAll('#nav-in a')); parts = [].slice.call(el.querySelectorAll('section'));
    if (!first || (target && target !== el)) {
      if (name === 'home' && homeY !== null) window.scrollTo({ top: homeY, behavior: 'instant' });
      else if (target && target !== el) target.scrollIntoView({ behavior: 'instant' });
      else window.scrollTo({ top: 0, behavior: 'instant' });
    }
    if (!first) { var f = name === 'home' ? document.querySelector('.fns a[href="#' + old + '"]') || h : h; if (f) f.focus({ preventScroll: true }); }
    spy();
  }
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.addEventListener('hashchange', function () { route(false); });
  window.addEventListener('scroll', spy, { passive: true });
  document.querySelectorAll('.alert p, .split p, .diffs dd, .fix p, .folds p, .folds li, .intro .lead, .fns span, footer p').forEach(UI.keep);
  route(true);
})();
