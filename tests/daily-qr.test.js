var assert = require("assert");
var fs = require("fs");
var path = require("path");
var vm = require("vm");
var h = require("./helper.js");
var test = h.test;
var Q = require("../src/parse/daily-qr.js");
var DL = require("../src/model/daily-log.js");

// rx-diff の daily.html（dailyQrText）が出す文字列。rx-diff の test/daily-qr-test.js と同じ値（変えるときは両方）
var EX = "PLOG1;d=20261217;t=1530;f=0;op=0.0;oi=2.2;wi=28.28,1.1,0.0,0.0,0.0;te=24.124,8.35,4.15,0.0,16.66;ri=7.7,3.3,4.4,0.0,9.9;ta=0.0,0.0,1.4,0.0,0.0";
var M = "99999.99999", M5 = [M, M, M, M, M].join(",");
var MAX = "PLOG1;d=20261217;t=1530;f=0;op=" + M + ";oi=" + M + ";wi=" + M5 + ";te=" + M5 + ";ri=" + M5 + ";ta=" + M5;
var Z5 = "0.0,0.0,0.0,0.0,0.0";
var MIN = "PLOG1;d=20261217;t=1530;f=0;te=" + Z5 + ";ri=" + Z5 + ";ta=" + Z5;
function err(text) { var r = Q.parse(text); return r.ok ? null : r.error; }
function swap(k, v) { return EX.replace(new RegExp(";" + k + "=[^;]*"), ";" + k + "=" + v); }

// ---- 作業14 文字列を解く ----
test("rx-diff の出力の例を全部の病棟・項目で読める", function () {
  var r = Q.parse(EX);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.date, "2026-12-17");
  assert.strictEqual(r.hm, "15:30");
  assert.strictEqual(r.incomplete, false);
  assert.deepStrictEqual(r.op, { cnt: 0, dose: 0 });
  assert.deepStrictEqual(r.oi, { cnt: 2, dose: 2 });
  assert.deepStrictEqual(r.wi[0], { ward: "かりゆし", cnt: 28, dose: 28 });
  assert.deepStrictEqual(r.te.map(function (w) { return w.ward + w.cnt + "/" + w.dose; }),
    ["かりゆし24/124", "ゆいゆい8/35", "うりずん北4/15", "うりずん南0/0", "はいさい16/66"]);
  assert.deepStrictEqual(r.ri.map(function (w) { return w.cnt; }), [7, 3, 4, 0, 9]);
  assert.deepStrictEqual(r.ta[2], { ward: "うりずん北", cnt: 1, dose: 4 });
});
test("病棟の並びは DailyLog.WARDS と同じ", function () {
  assert.deepStrictEqual(Q.WARDS, DL.WARDS);
});
test("全部 99999（309字）を読める", function () {
  assert.strictEqual(MAX.length, 309);
  var r = Q.parse(MAX);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.ta[4].dose, 99999);
});
test("注射なし・外来処方箋なし（最短）→ op・oi・wi がない", function () {
  var r = Q.parse(MIN);
  assert.strictEqual(r.ok, true);
  assert.ok(!("op" in r) && !("oi" in r) && !("wi" in r));
});
test("f=1 → 不完全", function () { assert.strictEqual(Q.parse(EX.replace(";f=0;", ";f=1;")).incomplete, true); });
test("うるう日", function () { assert.strictEqual(Q.parse(EX.replace("d=20261217", "d=20280229")).date, "2028-02-29"); });
test("PLOG1; でない・空・文字列でない → エラー", function () {
  ["", "PLOG2;d=20261217", "plog1;" + EX.slice(6), "XPLOG1;" + EX.slice(6)].forEach(function (s) { assert.ok(err(s), s); });
  assert.ok(err(null));
});
test("必須の項目がない → エラー", function () {
  ["d", "t", "f", "te", "ri", "ta"].forEach(function (k) {
    assert.ok(err(EX.replace(new RegExp(";" + k + "=[^;]*"), "")), k);
  });
});
test("同じ項目が2回 → エラー", function () { assert.ok(/2回/.test(err(EX + ";f=0"))); });
test("ない日付・時刻・印 → エラー", function () {
  assert.ok(err(swap("d", "20260230")));
  assert.ok(err(swap("d", "2026121")));
  assert.ok(err(swap("t", "2561")));
  assert.ok(err(swap("t", "2400")));
  assert.ok(err(swap("f", "2")));
});
test("数の形が違う → エラー、99999 は通る", function () {
  ["1.", ".2", "1.2.3", "01.2", "1.02", "1e3.0", "100000.0", "-1.0", "", "1"].forEach(function (v) {
    assert.ok(err(swap("op", v)), v);
  });
  assert.strictEqual(Q.parse(swap("op", "99999.0")).op.cnt, 99999);
});
test("病棟が4つ・6つ → エラー", function () {
  assert.ok(err(swap("te", "0.0,0.0,0.0,0.0")));
  assert.ok(err(swap("te", Z5 + ",0.0")));
  assert.ok(err(swap("wi", "0.0,0.0,0.0,0.0")));
});
test("oi だけ・wi だけ → エラー", function () {
  assert.ok(err(EX.replace(";oi=2.2", "")));
  assert.ok(err(EX.replace(/;wi=[^;]*/, "")));
});
test("知らない項目は無視する", function () {
  var r = Q.parse(EX + ";xx=abc");
  assert.strictEqual(r.ok, true);
  assert.ok(!("xx" in r));
});
test("= のない項目 → エラー", function () { assert.ok(err(EX + ";abc")); });

// ---- 作業15 欄 ----
test("fields：病棟名で欄を選ぶ（並び順に頼らない）", function () {
  var f = Q.fields(Q.parse(EX));
  var get = function (sel) { return f.filter(function (x) { return x.selector === sel; })[0].value; };
  assert.strictEqual(get('[data-wardrx-ward="はいさい"][data-wardrx-kind="teiki"][data-wardrx-metric="cnt"]'), 16);
  assert.strictEqual(get('[data-wardrx-ward="うりずん北"][data-wardrx-kind="taiin"][data-wardrx-metric="dose"]'), 4);
  assert.strictEqual(get('[data-winj-ward="かりゆし"][data-winj-kind="dose"]'), 28);
  assert.strictEqual(get('[data-field="rxInjCnt"]'), 2);
  assert.strictEqual(f.length, (2 + 5 + 15) * 2);
});
// ---- 持参薬（V3.8.0。rx-diff の test/daily-meds-test.js と同じ形） ----
var MG = EX + ";mg=1.1,0.0,1.11,0.0,2.5";
test("mg：病棟ごとに件数・剤数を読み、持参薬の欄を選ぶ", function () {
  var r = Q.parse(MG);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.medsCaution, false);
  assert.deepStrictEqual(r.mg[2], { ward: "うりずん北", cnt: 1, dose: 11 });
  var f = Q.fields(r);
  assert.strictEqual(f.length, (2 + 5 + 20) * 2);
  assert.strictEqual(f.filter(function (x) { return x.selector === '[data-wardrx-ward="はいさい"][data-wardrx-kind="meds"][data-wardrx-metric="dose"]'; })[0].value, 5);
});
test("mg なし → 持参薬の欄を返さない", function () {
  assert.ok(!("mg" in Q.parse(EX)));
  assert.ok(Q.fields(Q.parse(EX)).every(function (x) { return x.selector.indexOf('"meds"') < 0; }));
});
test("mw=1 → 注意。mw だけ・ほかの値 → エラー", function () {
  assert.strictEqual(Q.parse(MG + ";mw=1").medsCaution, true);
  assert.ok(err(EX + ";mw=1"));
  assert.ok(err(MG + ";mw=0"));
});
test("mg の形が違う・件数が剤数より多い・2回ある → エラー", function () {
  ["", "1.1", Z5 + ",0.0", "2.1,0.0,0.0,0.0,0.0", "0.1,0.0,0.0,0.0,0.0", "1.100000,0.0,0.0,0.0,0.0", "01.1,0.0,0.0,0.0,0.0"].forEach(function (v) { assert.ok(err(EX + ";mg=" + v), v); });
  assert.ok(err(MG + ";mg=" + Z5));
});
test("全部 99999＋持参薬＋注意（377字）を読める", function () {
  var s = MAX + ";mg=" + M5 + ";mw=1";
  assert.strictEqual(s.length, 377);
  assert.strictEqual(Q.parse(s).mg[4].dose, 99999);
});
test("fields：注射なし・op なし → その欄とセクションを返さない", function () {
  var p = Q.parse(MIN);
  assert.deepStrictEqual(Q.sections(p), ["wardRx"]);
  assert.ok(Q.fields(p).every(function (x) { return x.selector.indexOf("wardrx") >= 0; }));
  var p2 = Q.parse(EX.replace(";op=0.0", ""));
  assert.deepStrictEqual(Q.sections(p2), ["gairai", "winj", "wardRx"]);
  assert.ok(Q.fields(p2).every(function (x) { return x.selector.indexOf("rxOp") < 0; }));
});

// ---- 作業15 入力画面に入れる：EntryForm.collect を偽の DOM で動かす ----
function loadForm() {
  var ctx = { console: console };
  ctx.window = ctx;
  vm.createContext(ctx);
  ["src/model/daily-log.js", "src/model/entry-sections.js", "src/model/checklist.js", "src/entry/entry-form.js"].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
  });
  return ctx;
}
// querySelector で欄を返す偽の container。初めて聞かれた欄は空で作る（strict なら作らない）
function fakeForm(ES, strict) {
  var els = {}, events = [];
  function mk(sel) {
    return { sel: sel, value: "", checked: false, querySelectorAll: function () { return []; },
      dispatchEvent: function (e) { events.push(e.type + " " + sel); } };
  }
  ES.DEFAULT_ON.forEach(function (k) { var t = mk('[data-section-toggle="' + k + '"]'); t.checked = true; els[t.sel] = t; });
  return {
    els: els, events: events,
    querySelector: function (sel) { if (!els[sel] && !strict) els[sel] = mk(sel); return els[sel] || null; },
    querySelectorAll: function () { return []; }
  };
}
var W = loadForm();
test("apply → collect：QR の欄が入り、持参薬・1包化・薬剤管理指導は残る", function () {
  var c = fakeForm(W.EntrySections);
  c.querySelector("#entryDate").value = "2026-12-17";
  c.querySelector('[data-field="counsel"]').value = "5";
  var meds = '[data-wardrx-ward="かりゆし"][data-wardrx-kind="meds"][data-wardrx-metric="cnt"]';
  var ippoka = '[data-wardrx-ward="はいさい"][data-wardrx-kind="ippoka"][data-wardrx-metric="dose"]';
  c.querySelector(meds).value = "3";
  c.querySelector(ippoka).value = "7";
  Q.apply(c, Q.parse(EX));
  var got = JSON.parse(JSON.stringify(W.EntryForm.collect(c).payload)); // vm の中のオブジェクトはプロトタイプが別なので、比べる前に直す
  assert.strictEqual(got.counsel, 5);
  assert.strictEqual(got.rxInjCnt, 2);
  assert.strictEqual(got.rxOpCnt, 0);
  var kari = got.wardRx.filter(function (r) { return r.name === "かりゆし"; })[0];
  var hai = got.wardRx.filter(function (r) { return r.name === "はいさい"; })[0];
  assert.deepStrictEqual(kari.teiki, { cnt: 24, dose: 124 });
  assert.deepStrictEqual(kari.rinji, { cnt: 7, dose: 7 });
  assert.strictEqual(kari.meds.cnt, 3);
  assert.strictEqual(hai.ippoka.dose, 7);
  // 病棟処方箋の合計＝反映した値＋手で入れた値
  assert.deepStrictEqual(kari.total, { cnt: 24 + 7 + 0 + 3, dose: 124 + 7 + 0 });
  assert.deepStrictEqual(hai.total, { cnt: 16 + 9 + 0, dose: 66 + 9 + 0 + 7 });
  assert.deepStrictEqual(got.winjData[0], { ward: "かりゆし", cnt: 28, dose: 28 });
  // 病棟処方箋のセクションがオンになり、change と input が起きた
  assert.strictEqual(c.querySelector('[data-section-toggle="wardRx"]').checked, true);
  assert.ok(c.events.indexOf('change [data-section-toggle="wardRx"]') >= 0);
  assert.ok(c.events.some(function (e) { return e.indexOf("input [data-wardrx-ward") === 0; }));
});
test("apply → collect：mg があれば持参薬も入り、1包化は残る。mg なしで読み直したら、前の持参薬は残る", function () {
  var c = fakeForm(W.EntrySections);
  c.querySelector("#entryDate").value = "2026-12-17";
  c.querySelector('[data-wardrx-ward="はいさい"][data-wardrx-kind="ippoka"][data-wardrx-metric="dose"]').value = "7";
  Q.apply(c, Q.parse(MG));
  var row = function (n) { return JSON.parse(JSON.stringify(W.EntryForm.collect(c).payload)).wardRx.filter(function (r) { return r.name === n; })[0]; };
  assert.deepStrictEqual(["かりゆし", "ゆいゆい", "うりずん北", "うりずん南", "はいさい"].map(function (n) { var m = row(n).meds; return m.cnt + "/" + m.dose; }), ["1/1", "0/0", "1/11", "0/0", "2/5"]);
  assert.strictEqual(row("はいさい").ippoka.dose, 7);
  assert.deepStrictEqual(row("はいさい").total, { cnt: 16 + 9 + 2, dose: 66 + 9 + 5 + 7 });
  Q.apply(c, Q.parse(EX));
  assert.deepStrictEqual(row("うりずん北").meds, { cnt: 1, dose: 11 });
});
test("apply：op なし・注射なし → その欄とチェックは変わらない", function () {
  var c = fakeForm(W.EntrySections);
  c.querySelector('[data-field="rxOpCnt"]').value = "12";
  c.querySelector('[data-winj-ward="ゆいゆい"][data-winj-kind="cnt"]').value = "4";
  c.querySelector('[data-section-toggle="winj"]').checked = false;
  Q.apply(c, Q.parse(MIN));
  var got = JSON.parse(JSON.stringify(W.EntryForm.collect(c).payload)); // vm の中のオブジェクトはプロトタイプが別なので、比べる前に直す
  assert.strictEqual(got.rxOpCnt, 12);
  assert.ok(!("winjData" in got));
  assert.strictEqual(c.querySelector('[data-winj-ward="ゆいゆい"][data-winj-kind="cnt"]').value, "4");
  assert.ok(c.events.every(function (e) { return e.indexOf("winj") < 0 && e.indexOf("rxOp") < 0; }));
});
test("apply：欄が見つからなければ、何も変えずにエラー", function () {
  var c = fakeForm(W.EntrySections, true);
  assert.throws(function () { Q.apply(c, Q.parse(EX)); }, /入力欄が見つかりません/);
  assert.strictEqual(c.events.length, 0);
});

h.summary();
