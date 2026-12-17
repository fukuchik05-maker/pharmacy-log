// かんたん入力：［集計の QR を読む］（V3.6.0）
// rx-diff の daily.html が出す QR（形式 PLOG1）をカメラで読み、確認の表を出してから、QR にある欄だけに入れる。
// 読む部品は pharmacy-inventory の audit.html と同じ zxing-wasm 3.1.3（CDN）。押したときに初めて読み込む。
// 入力画面（#form の中）は［続けてもう1件入力］で作り直されるので、イベントは #form に1回だけ付けて委譲で受ける。
var ZX_URL = "https://cdn.jsdelivr.net/npm/zxing-wasm@3.1.3/dist/es/reader/index.js";
var ZX_OPTS = { formats: ["QRCode"], tryHarder: true, tryRotate: true, tryInvert: false, maxNumberOfSymbols: 1 };
var zx = null;    // 読み込んだ zxing-wasm
var cam = null;   // { stream, running }
var parsed = null; // 読めた QR
var openGen = 0;   // カメラを開いた回。待つ間に閉じた・開き直したときに、古い回のカメラを止める

function esc(v) {
  return String(v === undefined || v === null ? "" : v)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function md(date) { var p = date.split("-"); return (+p[1]) + "/" + (+p[2]); }
function numOf(el) { var n = Number(el && el.value); return isFinite(n) ? n : 0; }

async function loadZx() {
  if (!zx) {
    zx = await import(ZX_URL);
    await zx.prepareZXingModule({ fireImmediately: true });
  }
  return zx;
}

function area(form) { return form.querySelector("[data-qr-area]"); }

function stopCam() {
  openGen++;
  if (!cam) return;
  cam.running = false;
  try { cam.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* 止まっていればよい */ }
  cam = null;
}

function showMsg(form, html) {
  var a = area(form); if (a) a.innerHTML = html;
}

async function openCam(form) {
  stopCam(); parsed = null;
  var my = ++openGen;
  showMsg(form,
    '<div class="qr-cam"><video data-qr-video playsinline muted></video></div>' +
    '<div class="hint" data-qr-status>読み込み中…</div>' +
    '<div class="qr-actions"><label class="btn">画像から読む<input type="file" accept="image/*" data-qr-file hidden></label>' +
    '<button type="button" class="btn" data-qr-close>やめる</button></div>');
  var status = function (t, bad) { var s = form.querySelector("[data-qr-status]"); if (s) s.innerHTML = bad ? '<span class="err">' + esc(t) + "</span>" : esc(t); };
  try {
    var z = await loadZx();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("この環境ではカメラを使えません（https でないか、ブラウザが非対応）。［画像から読む］は使えます");
    var stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    var video = form.querySelector("[data-qr-video]");
    if (my !== openGen || !video) { stream.getTracks().forEach(function (t) { t.stop(); }); return; } // 待つ間に閉じられた
    video.srcObject = stream;
    await video.play();
    cam = { stream: stream, running: true };
    var me = cam;
    status("QR を枠に入れてください");
    var canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
    var loop = async function () {
      if (!me.running) return;
      try {
        if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
          if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) { canvas.width = video.videoWidth; canvas.height = video.videoHeight; }
          ctx.drawImage(video, 0, 0);
          var r = await z.readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), ZX_OPTS);
          if (me.running && r && r.length) { got(form, r[0].text); return; }
        }
      } catch (e) { /* 1コマ読めないのは続ける */ }
      if (me.running) setTimeout(loop, 0);
    };
    loop();
  } catch (e) {
    stopCam();
    status((e && e.name === "NotAllowedError" ? "カメラの使用が許可されていません。" : "") + (e && e.message ? e.message : String(e)), true);
  }
}

async function readFile(form, file) {
  try {
    var z = await loadZx();
    var r = await z.readBarcodes(file, Object.assign({}, ZX_OPTS, { tryInvert: true }));
    if (!r || !r.length) { showMsg(form, '<span class="err">画像から QR を読めませんでした</span>' + closeBtn()); return; }
    got(form, r[0].text);
  } catch (e) { showMsg(form, '<span class="err">' + esc(e && e.message ? e.message : e) + "</span>" + closeBtn()); }
}

function closeBtn() { return '<div class="qr-actions"><button type="button" class="btn" data-qr-close>閉じる</button></div>'; }

// 読めた：確かめてから確認の表を出す（まだ欄は変えない）
function got(form, text) {
  stopCam();
  var p = window.DailyQr.parse(text);
  if (!p.ok) { parsed = null; showMsg(form, '<span class="err">' + esc(p.error) + "</span>" + closeBtn()); return; }
  parsed = p;
  var date = (form.querySelector("#entryDate") || {}).value;
  var head = '<div class="sec-title">' + esc(md(p.date) + " " + p.hm + " の集計") + "</div>";
  if (p.date !== date) {
    showMsg(form, head + '<div class="err">QR は ' + esc(md(p.date)) + " の集計です。入力画面の日付（" + esc(date ? md(date) : "未入力") + "）と違うので反映しません</div>" + closeBtn());
    return;
  }
  var warns = [];
  if (p.incomplete) warns.push("不完全な集計です（daily.html の画面で内容を確かめてください）");
  if (!p.oi) warns.push("注射の欄は QR にありません。外来注射箋と病棟別注射は手で入れてください（入れないなら、病棟別注射のチェックを外してください。初めからオンなので、空のまま送ると 0 になります）");
  if (!p.op) warns.push("外来処方箋は QR にありません。手で入れてください（外来のほかの欄と一緒に送られるので、空のままだと 0 になります）");
  var rows = window.DailyQr.rows(p).map(function (r) {
    var nc = numOf(form.querySelector(r.cntSel)), nd = numOf(form.querySelector(r.doseSel));
    var diff = nc !== r.cnt || nd !== r.dose;
    return "<tr" + (diff ? ' style="font-weight:700"' : "") + "><td>" + esc(r.label) + '</td><td class="num">' + nc + " / " + nd +
      '</td><td class="num">' + r.cnt + " / " + r.dose + "</td></tr>";
  }).join("");
  showMsg(form, head +
    warns.map(function (w) { return '<div class="err">' + esc(w) + "</div>"; }).join("") +
    '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>欄</th><th class="num">いまの値</th><th class="num">QR の値</th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
    '<div class="hint">変わる行は太字です。［反映］で QR にある欄だけを書き換えます（持参薬・1包化・薬剤管理指導などはそのまま）。' +
    "QR の反映と、同じセクションの手打ち（持参薬・1包化・薬剤管理指導）は、この画面で続けて入れ、1つの下書きで送ってください（別々に送ると、承認のときに片方が 0 になります）。</div>" +
    '<div class="qr-actions"><button type="button" class="btn btn-primary" data-qr-apply>反映</button><button type="button" class="btn" data-qr-close>閉じる</button></div>');
}

function applyNow(form) {
  if (!parsed) return;
  var date = (form.querySelector("#entryDate") || {}).value;
  if (parsed.date !== date) { // 確認の表を出したあとで日付を変えた
    showMsg(form, '<div class="err">QR は ' + esc(md(parsed.date)) + " の集計です。入力画面の日付（" + esc(date ? md(date) : "未入力") + "）と違うので反映しません</div>" + closeBtn());
    parsed = null; return;
  }
  try {
    window.DailyQr.apply(form, parsed);
    showMsg(form, '<span class="ok">' + esc(md(parsed.date) + " " + parsed.hm) + " の集計を反映しました。必要なら手で直してから送信してください</span>" + closeBtn());
  } catch (e) {
    showMsg(form, '<span class="err">反映できませんでした（' + esc(e.message) + "）</span>" + closeBtn());
  }
  parsed = null;
}

export function initEntryQr(form) {
  form.addEventListener("click", function (e) {
    if (e.target.closest("[data-qr-open]")) { openCam(form); return; }
    if (e.target.closest("[data-qr-apply]")) { applyNow(form); return; }
    if (e.target.closest("[data-qr-close]")) { stopCam(); parsed = null; showMsg(form, ""); }
  });
  form.addEventListener("change", function (e) {
    var f = e.target.closest("[data-qr-file]");
    if (f && f.files && f.files[0]) { stopCam(); readFile(form, f.files[0]); }
  });
}
// 入力画面を作り直すとき（［続けてもう1件入力］）に、カメラと読めた QR を捨てる
export function resetEntryQr() { stopCam(); parsed = null; }
