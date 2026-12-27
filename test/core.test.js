/* 執行：/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc core.js test/core.test.js
   或   node -e "require('./core.js'); require('./test/core.test.js')" */
(function () {
  var AF = globalThis.AF, out = typeof print === 'function' ? print : console.log, pass = 0, fail = 0;
  function ok(c, name, info) { if (c) pass++; else { fail++; out('FAIL  ' + name + (info === undefined ? '' : '  → ' + JSON.stringify(info))); } }
  function eq(a, b, name) { ok(JSON.stringify(a) === JSON.stringify(b), name, a); }
  function near(a, b, tol, name) { ok(Math.abs(a - b) <= tol, name, a); }
  var P = AF.SYS.passive, A = AF.SYS.active;
  function row(sys, no) { return sys.rows.filter(function (r) { return r.no === no; })[0]; }
  function ev(sys, r, s, o) { return AF.evaluate(sys, r, s, o); }
  function at(e, no) { return e.rows.filter(function (r) { return r.no === no; })[0]; }

  // 手冊的兩個範例
  var m1 = AF.manualCalc(P, row(P, 11), 0x54AF); eq([m1.m, m1.x, m1.y, m1.hex], [21679, 56, 56, '03'], '手冊範例 54AF → 03');
  var m2 = AF.manualCalc(A, row(A, 19), 0x031B); eq([m2.m, m2.x, m2.y, m2.w, m2.hex], [795, -59, 4037, 197, 'FC'], '手冊範例 031B → FC');
  eq(at(ev('passive', { 11: '54AF' }, { 11: '00' }), 11).change, 3, '54AF 就近取整也是 03');
  eq(at(ev('active', { 19: '031B' }, { 19: '00' }), 19).next, -4, '031B 就近取整也是 FC');

  // 叫你改的時候至少差 3 階；不叫你改的範圍，在任何鏡頭上全開都看不出來
  var least = 99, sharp = true;
  P.rows.forEach(function (r) {
    for (var d = -80; d <= 80; d++) {
      var r0 = {}, s0 = {}; r0[r.no] = AF.toHex(r.ref + d, 4); s0[r.no] = 'EB';
      var o = at(ev('passive', r0, s0), r.no);
      if (o.state === 'write') least = Math.min(least, Math.abs(o.change));
      else AF.LENSES.forEach(function (l) { var v = AF.lensVerdict(o, l); if (v && !v.sharp) sharp = false; });
    }
  });
  eq([least, sharp], [3, true], '2 階以內不叫你改，而且真的看不出來');
  eq(at(ev('passive', { 11: '549X' }, { 11: 'EC' }), 11).state, 'ok', '549X 差 2.06 階：不用改');

  // 整個可調範圍：手冊算法 = 向下取整；就近取整殘差不超過半階，和手冊最多差 1 階
  var bad = 0, worst = 0, diff = 0;
  for (var x = -2032; x <= 2032; x++) {
    var c = AF.manualCalc(P, row(P, 12), 29422 + x), n = AF.nearest(x / 16);
    if (c.val !== Math.floor(x / 16) || AF.signed8(parseInt(c.hex, 16)) !== c.val) bad++;
    worst = Math.max(worst, Math.abs(x - 16 * n)); diff = Math.max(diff, Math.abs(n - c.val));
  }
  eq([bad, worst, diff], [0, 8, 1], '全範圍取整');
  ok(!AF.manualCalc(P, row(P, 12), 29422 + 2033).ok && !AF.manualCalc(P, row(P, 12), 29422 - 2033).ok, '±2033 不可調');
  for (var i = -128, same = true; i < 128; i++) same = same && AF.signed8(parseInt(AF.hex8(i), 16)) === i;
  ok(same, '兩位十六進位來回一致');

  // 曲線：基準值對應的距離
  P.rows.concat(A.rows).forEach(function (r) {
    var s = P.rows.indexOf(r) >= 0 ? P : A, v = s.curve.a + s.curve.k / (r.d - s.curve.c);
    near(v, r.ref, 0.6, s.name + ' ' + r.id + ' 曲線吻合'); near(AF.believed(s, r, 0), r.d, 1e-12, r.id + ' 零誤差');
  });
  near(A.curve.a + A.curve.k / (2 - A.curve.c), 323.6, 0.2, '主動 2.00 m 應為 324 左右');
  [0x141, 0x13F, 0x143, 0x144, 0x14B].forEach(function (v) { ok(Math.abs(v - 323.6) < 8 && Math.abs(v - 368) > 36, '2.00 m 實測 ' + v); });
  ok(AF.believed(P, row(P, 13), 100) > 2 && AF.believed(P, row(P, 13), -100) < 2, '被動：讀數大 = 看得遠');
  ok(AF.believed(A, row(A, 20), 20) < 1 && AF.believed(A, row(A, 20), -20) > 1, '主動：讀數大 = 看得近');
  eq(AF.believed(P, row(P, 14), 3000), Infinity, '超過無限遠');

  // 景深
  var L = {}; AF.LENSES.forEach(function (l) { L[l.id] = l; });
  function limit(l, d) { var r = P.rows.filter(function (q) { return q.d === d; })[0], s = 0; while (AF.stopNeeded(l, d, AF.believed(P, r, s * 16)) < l.wide) s += 0.05; return s; }
  // 手算：1.00 m 時 v = 100 mm、δ = 7.47 mm、每公尺 7615 → 3.55 階；2.95 m 時 δ = 81.8 mm → 4.34 階
  near(limit(L[90], 1), 3.55, 0.12, '90mm 1.00 m'); near(limit(L[90], 2.95), 4.34, 0.12, '90mm 2.95 m'); near(limit(L[45], 2), 13.5, 1.2, '45mm 全開約 ±13 階');
  eq([AF.stopLabel(2.1, L[45]), AF.stopLabel(1, L[90]), AF.stopLabel(30, L[45])], [2.8, 2.8, null], '光圈標示');

  // 讀數輸入
  eq(AF.parseReading('７３２x').value, 0x7320 + 7.5, '全形與 X'); eq(AF.parseReading('54cx 54bx 54dx').value, 0x54C0 + 7.5, '多筆取中位數');
  eq(AF.parseReading('5477~549f').value, (0x5477 + 0x549F) / 2, '範圍'); eq(AF.parseReading('ffff 72ee fffx').failed, 2, 'FFFF 不列入');
  ok(AF.parseReading('FFFF').allFailed && AF.parseReading(' ').empty && AF.parseReading('72E').error && AF.parseReading('855dx').error && AF.parseReading('72G0').error, '錯誤輸入');
  eq(AF.parseReading('1ca', 'active').value, 0x1CA, '主動可省略開頭的 0');
  eq([AF.parseStored('fa').value, AF.parseStored('0').value, !!AF.parseStored('100').error], [-6, 0, true], '現有值');

  // 使用者真的打過的整段文字
  var q = AF.parseNote('0.5m  54cx 54bx 54dx    1m  732x     2m   816x     2.95m.   869x 868x', 'passive');
  eq(q.readings.passive, { 11: '54CX 54BX 54DX', 12: '732X', 13: '816X', 14: '869X 868X' }, '整段：四個距離'); eq([q.unknown, q.unplaced], [[], []], '整段：沒有剩字');
  q = AF.parseNote('11 ef h     12fa h  13 f5 h  19 03 h. 20 f7 h. 21 f7 h', 'passive');
  eq(q.stored, { 11: 'EF', 12: 'FA', 13: 'F5', 19: '03', 20: 'F7', 21: 'F7' }, '整段：現有值'); eq(q.unknown, [], '整段：現有值沒有剩字');
  q = AF.parseNote('1a  0.5m 53ax 539x  1m 727x 2m 815x 2.95m 85dx 85ex             1f 0.5m 02e0 1m 01c8x  2m 013f  2.95m 011x', 'passive');
  eq([q.readings.passive[14], q.readings.active], ['85DX 85EX', { 19: '02E0', 22: '011X' }], '整段：主動被動混在一起'); eq([q.unplaced, q.unknown], [['2.00 m 013F'], ['01C8X']], '整段：主動 2.00 m 沒有基準');
  q = AF.parseNote('2.95m 860x 861x n0.11 ec', 'passive'); eq([q.readings.passive[14], q.stored[11]], ['860X 861X', 'EC'], '整段：n0.11');
  q = AF.parseNote('0.5m 5480 1m 7300 2m 81b0 2.95 8660', 'passive'); eq(q.readings.passive, { 11: '5480', 12: '7300', 13: '81B0', 14: '8660' }, '整段：漏打 m');
  eq(AF.parseNote('.5 5480 1 7300 2 81b0', 'passive').readings.passive, { 11: '5480', 12: '7300', 13: '81B0' }, '整段：只打數字');
  q = AF.parseNote('1m 7300 29x5 8660', 'passive'); eq([q.readings.passive, q.unplaced, q.unknown], [{ 12: '7300' }, ['8660'], ['29X5']], '整段：看不懂就不猜');
  q = AF.parseNote('2m 013f', 'active'); eq([q.readings.active, q.unplaced], [{}, ['2.00 m 013F']], '整段：主動沒有 2.00 m');
  // 隨機產生各種寫法，解析回來必須一字不差
  (function () {
    var bad = 0, sd = 11, R = function (n) { sd = (sd * 48271) % 2147483647; return sd % n; }, ds = [['.5', '0.5', '0.50'], ['1', '1.0', '1.00'], ['2', '2.0', '2.00'], ['2.95']];
    for (var i = 0; i < 5000; i++) {
      var want = {}, st = {}, parts = [];
      ds.forEach(function (names, k) {
        if (R(4) === 0) return;
        var a = [], n = 1 + R(3);
        while (n--) a.push(('5678'.charAt(R(4)) + (0x1000 + R(0x1000)).toString(16).slice(1)).slice(0, 3) + '0123456789abcdefx'.charAt(R(17)));
        want[11 + k] = a.join(' ').toUpperCase(); parts.push(names[R(names.length)] + ['m', ' m', '', 'M.', '公尺'][R(5)] + [' ', '  ', ' : '][R(3)] + a.join([' ', '  ', '、'][R(3)]));
      });
      ds.forEach(function (_, k) { if (R(3)) return; var v = (0x100 + R(256)).toString(16).slice(1); st[11 + k] = v.toUpperCase(); parts.push(['', 'No.', 'n0.', 'NO '][R(4)] + (11 + k) + [' ', ''][R(2)] + v + ['', ' h', 'h'][R(3)]); });
      var g = AF.parseNote(parts.join(['  ', '\n', ', '][R(3)]), 'passive');
      if (JSON.stringify([g.readings.passive, g.stored, g.unknown, g.unplaced]) !== JSON.stringify([want, st, [], []])) { if (bad++ < 3) out('  ' + JSON.stringify(parts) + ' → ' + JSON.stringify(g)); }
    }
    eq(bad, 0, '整段：5000 組隨機寫法');
  })();
  eq(AF.parseNote('0.5m 1a 5477 1f 02e0').readings, { passive: { 11: '5477' }, active: { 19: '02E0' } }, '整段：距離在前');

  // 實機資料
  var S1 = ev('passive', { 11: '521f', 12: '71f1', 13: '80b1' }, { 11: 'EF', 12: 'FA', 13: 'F5' });
  eq(S1.rows.map(function (r) { return r.state; }), ['recheck', 'write', 'write', 'empty'], '第一次的 521F 會被擋下');
  eq(S1.writes.map(function (w) { return AF.hex8(w.next); }), ['EA', 'E6'], '其餘兩項'); eq(at(ev('passive', { 11: '521f', 12: '71f1', 13: '80b1' }, { 11: 'EF', 12: 'FA', 13: 'F5' }, { confirmed: { 11: true } }), 11).state, 'write', '重讀確認後放行');
  var S4 = ev('passive', { 11: '53ax 539x', 12: '727x', 13: '815x', 14: '85dx 85ex' }, { 11: 'F0', 12: 'ED', 13: 'E8', 14: 'ED' });
  ok(!S4.together && S4.shift < -7, '12/11：近距離偏得比較多，不當成純平移', [S4.shift, S4.together]);
  var S5 = ev('passive', { 11: '549x', 12: '734x', 13: '820x' }, { 11: 'EC', 12: 'EB', 13: 'E8' }); ok(S5.together && Math.abs(S5.shift - 4.8) < 0.5, '12/16：整體平移', S5.shift);
  eq(at(ev('passive', { 11: '549x', 12: '734x', 13: '820x' }, { 11: 'EC', 12: 'EB', 13: 'E8', 14: 'EA' }, { follow: true }), 14).next, -17, '沒量的 2.95 m 跟著平移');
  // 黑色 G2（前一位技師的註解）：原廠 No. 13 = D9
  var B = ev('passive', { 11: '52e4', 12: '70d4', 13: '7f40', 14: '83e6' }, { 11: '00', 12: '00', 13: '00', 14: '00' });
  eq(B.rows.map(function (r) { return r.state; }), ['write', 'write', 'write', 'write'], '黑色 G2 不會被誤擋'); ok(Math.abs(at(B, 13).next - AF.signed8(0xD9)) <= 1, '黑色 G2 的 No. 13 和原廠值差 1 階內', at(B, 13).next);
  // 主動：已校正的相機不該被叫去改
  eq(ev('active', { 19: '02df', 20: '01c7' }, { 19: '03', 20: 'F7' }).writes.length, 0, '主動和基準差 10 以內不動（本站自訂，手冊沒有容差）'); eq(at(ev('active', { 21: '013f' }, { 21: 'F7' }), 21).state, 'swapped', '把 2.00 m 填進 1.50 m 會被指出');

  // 防呆
  eq(at(ev('passive', { 11: '72ee' }, { 11: '00' }), 11).state, 'swapped', '填錯距離'); eq(at(ev('passive', { 12: '72ee' }, {}), 12).known, false, '沒填現有值');
  eq(ev('passive', { 12: '740x' }, {}).writes.length, 0, '沒填現有值就不給寫入值'); eq(ev('passive', { 12: '740x' }, {}).needStored.length, 1, '會要求補現有值');
  eq(at(ev('passive', { 12: '70ee' }, { 12: '88' }), 12).state, 'range', '相加超出範圍'); eq(ev('passive', {}, {}).measured.length, 0, '空白');

  // 模擬：零點固定、每次讀數有 2 階雜訊。舊版跟著單次讀數改，新版把同一天的讀數一起平均。
  var seed = 7; function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  function gauss() { return Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283185 * rnd()); }
  var oldE = 0, newE = 0, N = 4000;
  for (var k = 0; k < N; k++) {
    var z = -40 + 80 * rnd(), a = 0, b = 0, past = [];
    for (var j = 0; j < 3; j++) {
      var e = 2 * gauss(), r1 = Math.round(29422 + 16 * (z - a + e)), r2 = Math.round(29422 + 16 * (z - b + e));
      a += Math.floor((r1 - 29422) / 16);
      var w = at(ev('passive', { 12: AF.toHex(r2, 4) }, { 12: AF.hex8(b) }, { past: past }), 12); past.push({ no: 12, zero: w.zero });
      if (w.state === 'write') b = w.next;
    }
    oldE += (z - a) * (z - a); newE += (z - b) * (z - b);
  }
  oldE = Math.sqrt(oldE / N); newE = Math.sqrt(newE / N); ok(newE < oldE * 0.8, '量三輪後新版誤差較小', [oldE, newE]);
  out('量三輪後的剩餘誤差（階，模擬）：舊版 ' + oldE.toFixed(2) + '，新版 ' + newE.toFixed(2));

  // 紀錄
  var H = 3600e3, R = [{ t: 0, sys: 'passive', rows: [{ no: 12, zero: -21 }] }, { t: 1 * H, sys: 'passive', rows: [{ no: 12, zero: -19 }] }, { t: 30 * H, sys: 'passive', rows: [{ no: 12, zero: -26 }] }];
  eq(AF.sessions(R, 'passive').map(function (s) { return s.offset; }), [-20, -26], '分次'); eq(AF.longTerm(R, 'passive')[1].hex, 'E9', '歷次平均');
  eq(AF.pastOfToday(R, 'passive', 31 * H).length, 1, '只取今天'); eq(AF.pastOfToday(R, 'passive', 40 * H).length, 0, '隔太久不混用');

  // 今天稍早有一筆量錯，不能把正確的新讀數拉歪
  function pastOf(list) { return { past: list.map(function (z) { return { no: 12, zero: z }; }) }; }
  function reading1m(past, zero, more) { var o = pastOf(past); for (var k in more || {}) o[k] = more[k]; return at(ev('passive', { 12: AF.toHex(29422 + 16 * zero, 4) }, { 12: '00' }, o), 12); }
  var a1 = reading1m([-38], -20); eq([a1.change, a1.used, a1.dropped, a1.state], [-20, 1, 1, 'write'], '一筆量錯：只採用新的');
  a1 = reading1m([-18], -20); eq([a1.change, a1.used, a1.dropped], [-19, 2, 0], '相近：一起平均');
  a1 = reading1m([-20, -21], -38); eq([a1.state, a1.against], ['recheck', 'today'], '兩筆吻合：懷疑新讀數');
  a1 = reading1m([-20, -21], -38, { confirmed: { 12: true } }); eq([a1.state, a1.change], ['write', -38], '重讀過就採用');
  a1 = reading1m([-38, -20], -21); eq([a1.change, a1.used, a1.dropped], [nearestOf([-20, -21]), 2, 1], '壞的那筆不影響後面');
  function nearestOf(v) { return AF.nearest((v[0] + v[1]) / 2); }
  function sessionMean(z) { return AF.sessions([{ t: 0, sys: 'passive', rows: [] }].concat(z.map(function (v, i) { return { t: i * 60000, sys: 'passive', rows: [{ no: 12, zero: v }] }; })), 'passive')[0].mean[12]; }
  eq([sessionMean([-38, -20]), sessionMean([-20, -22]), sessionMean([-20, -38, -22]), sessionMean([-5])], [-20, -21, -21, -5], '同一天的代表值排除量錯的');

  /* ---------- 對焦以外的項目 ---------- */
  eq(['26', ' ２６ ', '−5', '-12', '+3', ''].map(AF.parseDec), [26, 26, -5, -12, 3, null], '十進位'); ok(isNaN(AF.parseDec('1A')) && isNaN(AF.parseDec('2.5')), '不是整數');
  eq(['+0.3', '−0.5EV', '.7', '-1/2', '0', ''].map(AF.parseEV), [0.3, -0.5, 0.7, -0.5, 0, null], '曝光差'); ok(isNaN(AF.parseEV('abc')) && isNaN(AF.parseEV('1/0')), '曝光差看不懂');
  eq(['252', '252us', '252 µs', '0.252', '0.252ms', '0.000252s'].map(function (t) { return Math.round(AF.parseTime(t)); }), [252, 252, 252, 252, 252, 252], '快門時間的寫法');
  near(AF.parseTime('1/4000'), 250, 1e-9, '1/4000'); ok(AF.parseTime('') === null && isNaN(AF.parseTime('快')), '時間空白和看不懂');

  // 轉盤：設計值和總表的十六進位一致，寫入值 = 讀數 − 設計值
  eq(AF.DIALS.speed.rows.concat(AF.DIALS.comp.rows).map(function (r) { return [r.no, AF.toHex(r.ref, 2)]; }), [[29, '1A'], [30, '82'], [31, 'DD'], [33, '20'], [34, '80'], [35, 'E0']], '設計值對照手冊總表');
  var d1 = AF.dial('speed', { 29: '31', 30: '127', 31: '221' }, { 29: '00', 30: '00', 31: '00' });
  eq(d1.map(function (o) { return [o.state, o.hex, o.alt]; }), [['write', '05', undefined], ['write', 'FD', undefined], ['ok', '00', undefined]], '轉盤計算');
  eq(AF.dial('speed', { 29: '130', 31: 'x' }, { 30: 'G' }).map(function (o) { return o.state; }), ['swapped', 'error', 'error'], '轉盤填錯');
  eq([AF.dial('comp', {}, {})[0].state, AF.dial('comp', { 33: '30' }, {})[0].hex, AF.dial('comp', { 33: '30' }, {})[0].known], ['empty', 'FE', false], '沒填現有值也算得出來');
  // 不管讀數有沒有包含現有值，照「寫手冊的值 → 再讀 → 讀數變了就改寫 alt」都會落在設計值上
  var miss = 0;
  ['speed', 'comp'].forEach(function (k) { AF.DIALS[k].rows.forEach(function (row) {
    for (var S = -12; S <= 12; S++) for (var raw = row.ref - 12; raw <= row.ref + 12; raw++) [false, true].forEach(function (incl) {
      function read(st) { return incl ? raw - st : raw; }
      if (read(S) < 0 || read(S) > 255) return;
      var rd = {}, st = {}; rd[row.no] = String(read(S)); st[row.no] = AF.hex8(S);
      var o = AF.dial(k, rd, st).filter(function (q) { return q.no === row.no; })[0], now = S;
      if (o.state === 'write') { now = o.next; if (read(now) !== read(S) && o.alt) now = AF.signed8(parseInt(o.alt, 16)); }
      else if (raw - now !== row.ref && o.alt) now = AF.signed8(parseInt(o.alt, 16));
      if (raw - now !== row.ref) miss++;
    });
  }); });
  eq(miss, 0, '兩種解讀都能收斂');

  var b1 = AF.battery('150', { 23: '00', 24: '00' }); eq(b1.map(function (o) { return [o.no, o.hex]; }), [[23, '13'], [24, '07']], '電池：150 → 24 寫 07、23 寫 13');
  eq([AF.battery('209', {})[1].far, AF.battery('', {})[0].state, AF.battery('300', {})[0].state], [true, 'empty', 'error'], '電池：6 V 的讀數會提醒');

  // 快門時間：值 +1 = +4 µs，照著改就回到 244
  eq([AF.shutter('264', '3').next, AF.shutter('224', '3').next, AF.shutter('244', '0').state, AF.shutter('0.246', '0').state], [-2, 8, 'ok', 'write'], '快門時間');
  eq([AF.shutter('0,246 ms', '0').next, AF.shutter('0.246 ms', '0').next, AF.flash('+1,0', '0').next, AF.meter([{ ev: '+0,8', v: '0' }]).up], [AF.shutter('246', '0').next, AF.shutter('246', '0').next, -3, false], '逗號小數點（德文、法文）');
  for (var us = 170, off = 0; us <= 360; us++) { var q = AF.shutter(String(us), '0'); off = Math.max(off, Math.abs(us + 4 * (q.next || 0) - 244)); } ok(off <= 2, '改完離 244 µs 不超過 2 µs', off);
  eq([AF.shutter('1/1000', '0').state, AF.shutter('370', '').inRange, AF.shutter('371', '').inRange, AF.shutter('264', '').next], ['far', true, false, undefined], '快門時間的界線');
  AF.SPEEDS.forEach(function (r) { ok(Math.abs(Math.log(r[1] / r[2]) / Math.LN2 - r[4]) < 0.03 && Math.abs(Math.log(r[2] / r[3]) / Math.LN2 - r[4]) < 0.03, '容許範圍和 EV 一致 ' + r[0], r); });
  // 抄錯一個數字也要抓得到：上下限 = 中心值 × 2^±容差，和手冊印的位數只能差在四捨五入
  function unit(v) { var d = (String(v).split('.')[1] || '').length; return Math.pow(10, -d); }
  AF.SPEEDS.forEach(function (r) { [[r[1], r[4]], [r[3], -r[4]]].forEach(function (q) { var c = r[2] * Math.pow(2, q[1]); ok(Math.abs(q[0] - c) <= 0.6 * unit(q[0]), '手冊容許範圍表 ' + r[0], [q[0], c]); }); });
  eq(AF.SPEEDS[2].slice(1, 4), [258.8, 250, 241.5], '1/4 秒的上限是 258.8');

  // 測光：第一次只給方向，第二次推出下一個值
  eq([AF.meter([{ ev: '+0.8', v: '0' }]).up, AF.meter([{ ev: '-0.8', v: '0' }]).up], [false, true], '過曝改小，不足改大');
  [0.05, 0.1, 0.125, 0.33].forEach(function (per) { [-1.2, 0.9].forEach(function (e0) {
    var v2 = e0 > 0 ? -3 : 3, m = AF.meter([{ ev: String(e0), v: '0' }, { ev: String(e0 + per * v2), v: String(v2) }]);
    ok(Math.abs(e0 + per * (m.next === undefined ? v2 : m.next)) <= per / 2 + 1e-9, '兩次推算 ' + per + ' / ' + e0, m);
  }); });
  eq([AF.meter([{ ev: '0.8', v: '0' }, { ev: '0.9', v: '-3' }]).state, AF.meter([{ ev: '0.8', v: '0' }, { ev: '0.8', v: '0' }]).state, AF.meter([{ ev: '0', v: '' }]).state, AF.meter([{ ev: '', v: '' }]).state], ['stuck', 'stuck', 'ok', 'empty'], '測光例外');

  // 閃光燈：曝光差 ÷ −0.33 + 現有值
  eq([AF.flash('+1.0', '0').next, AF.flash('-0.66', '1').next, AF.flash('0.5', '0').state, AF.flash('1.0', '-1').state, AF.flash('1.0', '').change], [-3, 3, 'ok', 'range', -3], '閃光燈');

  eq([AF.shots('02', '4401').n, AF.shots('0', '401').n, AF.shots('2', '').state, AF.shots('', '12345').state], [24401, 401, 'empty', 'error'], '快門次數：手冊範例 02、4401 → 24401');

  out(fail ? fail + ' 項失敗，' + pass + ' 項通過' : '全部通過（' + pass + ' 項）');
  if (fail && typeof quit === 'function') quit(1);
})();
