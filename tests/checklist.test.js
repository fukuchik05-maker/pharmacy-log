var assert = require("assert");
var h = require("./helper.js");
var test = h.test;
var C = require("../src/model/checklist.js");

test("commonList returns an array as is (copied)", function () {
  var src = ["項目A", "項目B"];
  var out = C.commonList(src, ["検査 太郎"]);
  assert.deepStrictEqual(out, ["項目A", "項目B"]);
  assert.notStrictEqual(out, src);
});

test("commonList merges per-member lists in member order without duplicates", function () {
  var src = { "検査 花子": ["項目C", "項目A"], "検査 太郎": ["項目A", "項目B"] };
  assert.deepStrictEqual(
    C.commonList(src, ["検査 太郎", "検査 花子"]),
    ["項目A", "項目B", "項目C"]
  );
});

test("commonList ignores lists left over from removed members", function () {
  var src = { "検査 太郎": ["項目A"], "退職 一郎": ["古い項目"] };
  assert.deepStrictEqual(C.commonList(src, ["検査 太郎", "新人 次郎"]), ["項目A"]);
});

test("commonList returns an empty array for missing data", function () {
  assert.deepStrictEqual(C.commonList(undefined, undefined), []);
  assert.deepStrictEqual(C.commonList({}, ["検査 太郎"]), []);
});

h.summary();
