// 疑義照会の医師欄（V3.7.0）：医師マスタから選ぶ。かんたん入力と本アプリの編集画面で使う。
// 保存する値は data-field="doctor" の入力欄が持つ（収集する側は手入力だった頃のまま）。
(function (root) {
  "use strict";

  var OTHER = "__other__";

  function esc(v) {
    return String(v === undefined || v === null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // マスタにない保存済みの名前は、選択肢として残す（開いて保存しただけで消えないように）
  function options(doctors, value) {
    var list = doctors || [];
    var out = [{ value: "", label: "（未選択）" }];
    list.forEach(function (name) { out.push({ value: name, label: name }); });
    if (value && list.indexOf(value) < 0) out.push({ value: value, label: value + "（マスタにない）" });
    out.push({ value: OTHER, label: "その他（手入力）" });
    return out;
  }

  function html(doctors, value) {
    var current = value || "";
    var opts = options(doctors, current).map(function (o) {
      return '<option value="' + esc(o.value) + '"' + (o.value === current ? " selected" : "") + ">" +
        esc(o.label) + "</option>";
    }).join("");
    return '<span class="doctor-field"><select class="text-input" data-doctor-pick>' + opts + "</select>" +
      '<input type="text" class="text-input" data-field="doctor" value="' + esc(current) +
      '" hidden placeholder="医師名"></span>';
  }

  // 選び直したときに、値を持つ入力欄へ写す。「その他」なら空にして手入力欄を出す
  function handleChange(event) {
    var select = event.target.closest("[data-doctor-pick]");
    if (!select) return;
    var input = select.parentNode.querySelector('[data-field="doctor"]');
    var other = select.value === OTHER;
    input.hidden = !other;
    input.value = other ? "" : select.value;
    if (other) input.focus();
  }

  var api = { OTHER: OTHER, options: options, html: html, handleChange: handleChange };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.DoctorField = api;
})(typeof window !== "undefined" ? window : this);
