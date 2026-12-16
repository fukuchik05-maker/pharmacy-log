(function (root) {
  "use strict";

  // チェックリストは全員共通の1つの配列。
  // 以前の形 (記入者名 → 配列) で保存されている場合は、今いる記入者の項目を
  // 記入者一覧の順にまとめ、重複を除いて返す。
  function commonList(checklist, members) {
    if (Array.isArray(checklist)) return checklist.slice();
    var out = [];
    (members || []).forEach(function (member) {
      ((checklist && checklist[member]) || []).forEach(function (item) {
        if (out.indexOf(item) === -1) out.push(item);
      });
    });
    return out;
  }

  var api = { commonList: commonList };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.Checklist = api;
  }
})(typeof window !== "undefined" ? window : this);
