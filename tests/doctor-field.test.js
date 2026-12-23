var assert = require("assert");
var h = require("./helper.js");
var test = h.test;
var D = require("../src/model/doctor-field.js");

var MASTER = ["医師 一郎", "医師 二郎"];

function values(opts) { return opts.map(function (o) { return o.value; }); }

test("options lists unselected, master doctors, then free input", function () {
  var out = D.options(MASTER, "");
  assert.deepStrictEqual(values(out), ["", "医師 一郎", "医師 二郎", D.OTHER]);
});

test("options keeps a saved name that is not in the master", function () {
  var out = D.options(MASTER, "SL");
  assert.deepStrictEqual(values(out), ["", "医師 一郎", "医師 二郎", "SL", D.OTHER]);
  assert.strictEqual(out[3].label, "SL（マスタにない）");
});

test("options does not duplicate a saved master name", function () {
  assert.strictEqual(D.options(MASTER, "医師 二郎").length, 4);
});

test("html holds the saved value in the data-field input and escapes it", function () {
  var html = D.html(MASTER, 'A"<b>');
  assert.ok(html.indexOf('data-field="doctor" value="A&quot;&lt;b&gt;" hidden') >= 0);
  assert.ok(html.indexOf("<b>") < 0);
});

test("html works without a master", function () {
  assert.ok(D.html(undefined, undefined).indexOf("その他（手入力）") >= 0);
});

h.summary();
