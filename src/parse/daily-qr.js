// 業務日誌の処理件数の QR（rx-diff の daily.html が出す。形式 PLOG1）を解き、かんたん入力の欄に入れる（V3.6.0）
// V3.8.0：任意の項目 mg（持参薬の件数・剤数）と mw（集計の注意）を足す。設計は rx-diff リポジトリの docs/superpowers/specs/2026-12-24-daily-meds-csv-design.md §5・§6
// 設計：rx-diff リポジトリの docs/superpowers/specs/2026-12-17-daily-count-qr-design.md §5.3・§6
(function (root) {
  "use strict";

  // 病棟の並びは形式 PLOG1 で固定（DailyLog.WARDS と同じ）
  var WARDS = ["かりゆし", "ゆいゆい", "うりずん北", "うりずん南", "はいさい"];
  var REQUIRED = ["d", "t", "f", "te", "ri", "ta"];
  var NUM = "(0|[1-9]\\d{0,4})"; // 0〜99999、先頭の0なし
  var PAIR_RE = new RegExp("^" + NUM + "\\." + NUM + "$");
  var WARDRX = [{ key: "te", kind: "teiki", label: "定期" }, { key: "ri", kind: "rinji", label: "臨時" }, { key: "ta", kind: "taiin", label: "退院" }];

  var MEDS = { key: "mg", kind: "meds", label: "持参薬" }; // あるときだけ（V3.8.0）

  function fail(error) { return { ok: false, error: error }; }
  function isRealDate(y, m, d) {
    var t = new Date(y, m - 1, d);
    return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
  }
  function pair(s) {
    var m = PAIR_RE.exec(s);
    return m ? { cnt: parseInt(m[1], 10), dose: parseInt(m[2], 10) } : null;
  }
  function wards(s) {
    var parts = s.split(",");
    if (parts.length !== WARDS.length) return null;
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = pair(parts[i]);
      if (!p) return null;
      out.push({ ward: WARDS[i], cnt: p.cnt, dose: p.dose });
    }
    return out;
  }

  // 全部確かめてから返す。だめなら { ok: false, error }
  function parse(text) {
    if (typeof text !== "string" || text.indexOf("PLOG1;") !== 0) return fail("業務日誌の集計の QR ではありません");
    var items = text.split(";").slice(1), kv = {};
    for (var i = 0; i < items.length; i++) {
      var eq = items[i].indexOf("=");
      if (eq <= 0) return fail("QR の形が違います（" + items[i] + "）");
      var k = items[i].slice(0, eq), v = items[i].slice(eq + 1);
      if (Object.prototype.hasOwnProperty.call(kv, k)) return fail("QR の項目「" + k + "」が2回あります");
      kv[k] = v;
    }
    for (var r = 0; r < REQUIRED.length; r++) {
      if (!Object.prototype.hasOwnProperty.call(kv, REQUIRED[r])) return fail("QR に項目「" + REQUIRED[r] + "」がありません");
    }
    var dm = /^(\d{4})(\d{2})(\d{2})$/.exec(kv.d);
    if (!dm || !isRealDate(+dm[1], +dm[2], +dm[3])) return fail("QR の日付が正しくありません");
    var tm = /^(\d{2})(\d{2})$/.exec(kv.t);
    if (!tm || +tm[1] > 23 || +tm[2] > 59) return fail("QR の時刻が正しくありません");
    if (kv.f !== "0" && kv.f !== "1") return fail("QR の印（f）が正しくありません");
    var has = function (k) { return Object.prototype.hasOwnProperty.call(kv, k); };
    if (has("oi") !== has("wi")) return fail("QR の注射の項目（oi・wi）が片方だけです");
    var res = { ok: true, date: dm[1] + "-" + dm[2] + "-" + dm[3], hm: tm[1] + ":" + tm[2], incomplete: kv.f === "1" };
    if (has("op")) { res.op = pair(kv.op); if (!res.op) return fail("QR の外来処方箋の数が正しくありません"); }
    if (has("oi")) {
      res.oi = pair(kv.oi); if (!res.oi) return fail("QR の外来注射箋の数が正しくありません");
      res.wi = wards(kv.wi); if (!res.wi) return fail("QR の病棟注射の数が正しくありません");
    }
    for (var w = 0; w < WARDRX.length; w++) {
      var x = WARDRX[w];
      res[x.key] = wards(kv[x.key]);
      if (!res[x.key]) return fail("QR の病棟処方箋（" + x.label + "）の数が正しくありません");
    }
    if (has("mw") && (!has("mg") || kv.mw !== "1")) return fail("QR の持参薬の印（mw）が正しくありません");
    if (has("mg")) {
      res.mg = wards(kv.mg);
      if (!res.mg || res.mg.some(function (w) { return w.cnt > w.dose || (w.cnt === 0 && w.dose > 0); })) return fail("QR の持参薬の数が正しくありません");
      res.medsCaution = has("mw");
    }
    return res;
  }

  function attr(s) { return String(s).replace(/"/g, '\\"'); }

  // 入れる欄（確認の表の1行＝枚数と件数の組）。病棟は名前で欄を探す（画面の並びは保存の並びと違うため）
  function rows(p) {
    var out = [];
    if (p.op) out.push({ section: "gairai", label: "外来処方箋", cntSel: '[data-field="rxOpCnt"]', doseSel: '[data-field="rxOpDose"]', cnt: p.op.cnt, dose: p.op.dose });
    if (p.oi) out.push({ section: "gairai", label: "外来注射箋", cntSel: '[data-field="rxInjCnt"]', doseSel: '[data-field="rxInjDose"]', cnt: p.oi.cnt, dose: p.oi.dose });
    if (p.wi) p.wi.forEach(function (w) {
      var b = '[data-winj-ward="' + attr(w.ward) + '"]';
      out.push({ section: "winj", label: "病棟別注射 " + w.ward, cntSel: b + '[data-winj-kind="cnt"]', doseSel: b + '[data-winj-kind="dose"]', cnt: w.cnt, dose: w.dose });
    });
    WARDRX.concat(p.mg ? [MEDS] : []).forEach(function (x) {
      p[x.key].forEach(function (w) {
        var b = '[data-wardrx-ward="' + attr(w.ward) + '"][data-wardrx-kind="' + x.kind + '"]';
        out.push({ section: "wardRx", label: "病棟処方箋 " + x.label + " " + w.ward, cntSel: b + '[data-wardrx-metric="cnt"]', doseSel: b + '[data-wardrx-metric="dose"]', cnt: w.cnt, dose: w.dose });
      });
    });
    return out;
  }
  // 反映するセクション（QR にある欄のセクションだけ）
  function sections(p) {
    var s = [];
    rows(p).forEach(function (r) { if (s.indexOf(r.section) < 0) s.push(r.section); });
    return s;
  }
  // 欄と値の一覧
  function fields(p) {
    var out = [];
    rows(p).forEach(function (r) { out.push({ selector: r.cntSel, value: r.cnt }, { selector: r.doseSel, value: r.dose }); });
    return out;
  }

  // 入力画面に入れる。QR にある欄だけを変え、ほかの欄（1包化・薬剤管理指導など。mg がなければ持参薬も）には触れない
  // 欄が1つでも見つからなければ、何も変えずに例外（画面の作りが変わったとき）
  function apply(container, p) {
    var list = fields(p).map(function (f) {
      var el = container.querySelector(f.selector);
      if (!el) throw new Error("入力欄が見つかりません（" + f.selector + "）");
      return { el: el, value: f.value };
    });
    var toggles = sections(p).map(function (key) {
      var t = container.querySelector('[data-section-toggle="' + key + '"]');
      if (!t) throw new Error("セクションが見つかりません（" + key + "）");
      return t;
    });
    list.forEach(function (x) {
      x.el.value = String(x.value);
      x.el.dispatchEvent(new Event("input", { bubbles: true })); // 病棟処方箋の合計を更新する
    });
    toggles.forEach(function (t) {
      t.checked = true;
      t.dispatchEvent(new Event("change", { bubbles: true })); // セクションの有効・無効の表示を更新する
    });
  }

  var api = { WARDS: WARDS, parse: parse, rows: rows, sections: sections, fields: fields, apply: apply };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.DailyQr = api;
  }
})(typeof window !== "undefined" ? window : this);
