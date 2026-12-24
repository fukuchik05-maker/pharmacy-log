// かんたん入力：［集計の QR を読む］（V3.6.0。V3.8.0 で持参薬も）
// rx-diff の daily.html が出す QR（形式 PLOG1）をカメラ（または画像）で読み、確認の表を出してから、QR にある欄だけに入れる。
// 読む部品は pharmacy-inventory の audit.html と同じ zxing-wasm 3.1.3（CDN）。押したときに初めて読み込む。
// 入力画面（#form の中）は［続けてもう1件入力］で作り直されるので、イベントは #form に1回だけ付けて委譲で受ける。
var ZX_URL = "https://cdn.jsdelivr.net/npm/zxing-wasm@3.1.3/dist/es/reader/index.js";
var ZX_OPTS = { formats: ["QRCode"], tryHarder: true, tryRotate: true, tryInvert: false, maxNumberOfSymbols: 1 };
var zx = null;          // 読み込んだ zxing-wasm
var gen = 0;            // 読み取りの回。閉じる・開き直す・別の画像・作り直しで進め、古い回の結果は捨てる
var stream = null;      // いまのカメラ
var parsed = null;      // 確認の表に出している QR
var appliedDate = "";   // 反映した QR の日付（送信のときに入力画面の日付と比べる）

function esc(v) {
  return String(v === undefined || v === null ? "" : v)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function md(date) { var p = date.split("-"); return (+p[1]) + "/" + (+p[2]); }
function numOf(el) { var n = Number(el && el.value); return isFinite(n) ? n : 0; }
function errOf(e) { return e && e.message ? e.message : String(e); }
function area(form) { return form.querySelector("[data-qr-area]"); }
function show(form, html) { var a = area(form); if (a) a.innerHTML = html; }
function closeBtn() { return '<div class="qr-actions"><button type="button" class="btn" data-qr-close>閉じる</button></div>'; }
function entryDate(form) { return (form.querySelector("#entryDate") || {}).value || ""; }

async function loadZx() {
  if (!zx) {
    var m = await import(ZX_URL);
    await m.prepareZXingModule({ fireImmediately: true });
    zx = m;
  }
  return zx;
}

// いまの読み取りをやめる（カメラを止め、待っている途中の結果を捨てる）
function cancel() {
  gen++;
  if (stream) { try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* 止まっていればよい */ } }
  stream = null;
}

async function openCam(form) {
  cancel(); parsed = null;
  var my = gen;
  show(form,
    '<div class="qr-cam"><video data-qr-video playsinline muted></video></div>' +
    '<div class="hint" data-qr-status>読み込み中…</div>' +
    '<div class="qr-actions"><button type="button" class="btn" data-qr-pick>画像から読む</button>' +
    '<input type="file" accept="image/*" data-qr-file hidden>' +
    '<button type="button" class="btn" data-qr-close>やめる</button></div>');
  var status = function (t, bad) {
    if (my !== gen) return;
    var s = form.querySelector("[data-qr-status]");
    if (s) s.innerHTML = bad ? '<span class="err">' + esc(t) + "</span>" : esc(t);
  };
  try {
    var z = await loadZx();
    if (my !== gen) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("この環境ではカメラを使えません（https でないか、ブラウザが非対応）。［画像から読む］は使えます");
    var s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    if (my !== gen) { s.getTracks().forEach(function (t) { t.stop(); }); return; } // 待つ間に閉じた・開き直した
    stream = s; // 映り始める前に覚える（その間に閉じても止められるように）
    var video = form.querySelector("[data-qr-video]");
    video.srcObject = s;
    await video.play();
    if (my !== gen) return;
    status("QR を枠に入れてください");
    var canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
    var loop = async function () {
      if (my !== gen) return;
      try {
        if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
          if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) { canvas.width = video.videoWidth; canvas.height = video.videoHeight; }
          ctx.drawImage(video, 0, 0);
          var r = await z.readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), ZX_OPTS);
          if (my === gen && r && r.length) { cancel(); got(form, r[0].text); return; }
        }
      } catch (e) { /* 1コマ読めないのは続ける */ }
      if (my === gen) setTimeout(loop, 0);
    };
    loop();
  } catch (e) {
    if (my !== gen) return;
    cancel(); // 映り始めに失敗したカメラも止める（gen が進むので、表示は下で直接出す）
    var st = form.querySelector("[data-qr-status]");
    if (st) st.innerHTML = '<span class="err">' + esc((e && e.name === "NotAllowedError" ? "カメラの使用が許可されていません。" : "") + errOf(e)) + "</span>";
  }
}

async function readFile(form, file) {
  cancel(); parsed = null;
  var my = gen;
  show(form, '<div class="hint">画像を読んでいます…</div>' + closeBtn());
  try {
    var z = await loadZx();
    var r = await z.readBarcodes(file, Object.assign({}, ZX_OPTS, { tryInvert: true }));
    if (my !== gen) return; // 読む間に閉じた・開き直した
    if (!r || !r.length) { show(form, '<span class="err">画像から QR を読めませんでした</span>' + closeBtn()); return; }
    got(form, r[0].text);
  } catch (e) {
    if (my !== gen) return;
    show(form, '<span class="err">' + esc(errOf(e)) + "</span>" + closeBtn());
  }
}

function dateMismatch(qrDate, date) {
  return '<div class="err">QR は ' + esc(md(qrDate)) + " の集計です。入力画面の日付（" + esc(date ? md(date) : "未入力") + "）と違うので反映しません</div>";
}

// 別の日の QR を反映したあとの画面か。前の日の値（QR にない欄）が残るので、続けて反映しない（V3.8.0）
function otherDayApplied(p) {
  return appliedDate && appliedDate !== p.date
    ? '<div class="err">この画面には ' + esc(md(appliedDate)) + " の QR を反映済みです。前の日の数が残るので、" + esc(md(p.date)) + " の QR は反映しません。ページを開き直してから読んでください</div>"
    : "";
}

// 読めた：確かめてから確認の表を出す（まだ欄は変えない）
function got(form, text) {
  var p = window.DailyQr.parse(text);
  if (!p.ok) { parsed = null; show(form, '<span class="err">' + esc(p.error) + "</span>" + closeBtn()); return; }
  parsed = p;
  renderPreview(form);
}

// 確認の表。欄を手で直したら作り直す（表の「いまの値」を古いままにしない）
function renderPreview(form) {
  var p = parsed; if (!p) return;
  var date = entryDate(form);
  var head = '<div class="sec-title">' + esc(md(p.date) + " " + p.hm + " の集計") + "</div>";
  if (p.date !== date) { show(form, head + dateMismatch(p.date, date) + closeBtn()); return; }
  if (otherDayApplied(p)) { show(form, head + otherDayApplied(p) + closeBtn()); return; }
  var warns = [];
  if (p.incomplete) warns.push("不完全な集計です（daily.html の画面で内容を確かめてください）");
  if (!p.oi) warns.push("注射の欄は QR にありません。外来注射箋と病棟別注射は手で入れてください（入れないなら、病棟別注射のチェックを外してください。初めからオンなので、空のまま送ると 0 になります）");
  if (!p.op) warns.push("外来処方箋は QR にありません。手で入れてください（外来のほかの欄と一緒に送られるので、空のままだと 0 になります）");
  if (!p.mg) warns.push("持参薬は QR にありません。手で入れてください（空のままだと 0 になります）");
  if (p.medsCaution) warns.push("持参薬の集計に注意があります（daily.html の画面で確かめてください）");
  var hand = (p.mg ? "" : "持参薬・") + "1包化・薬剤管理指導";
  var rows = window.DailyQr.rows(p).map(function (r) {
    var nc = numOf(form.querySelector(r.cntSel)), nd = numOf(form.querySelector(r.doseSel));
    var diff = nc !== r.cnt || nd !== r.dose;
    return "<tr" + (diff ? ' style="font-weight:700"' : "") + "><td>" + esc(r.label) + '</td><td class="num">' + nc + " / " + nd +
      '</td><td class="num">' + r.cnt + " / " + r.dose + "</td></tr>";
  }).join("");
  show(form, head +
    warns.map(function (w) { return '<div class="err">' + esc(w) + "</div>"; }).join("") +
    '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>欄</th><th class="num">いまの値</th><th class="num">QR の値</th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
    '<div class="hint">変わる行は太字です。［反映］で QR にある欄だけを書き換えます（' + hand + "などはそのまま）。" +
    "QR の反映と、同じセクションの手打ち（" + hand + "）は、この画面で続けて入れ、1つの下書きで送ってください（別々に送ると、承認のときに片方が 0 になります）。</div>" +
    '<div class="qr-actions"><button type="button" class="btn btn-primary" data-qr-apply>反映</button><button type="button" class="btn" data-qr-close>閉じる</button></div>');
}

function applyNow(form) {
  var p = parsed; if (!p) return;
  parsed = null;
  var date = entryDate(form);
  if (p.date !== date) { show(form, dateMismatch(p.date, date) + closeBtn()); return; } // 確認の表を出したあとで日付を変えた
  if (otherDayApplied(p)) { show(form, otherDayApplied(p) + closeBtn()); return; }
  try {
    window.DailyQr.apply(form, p);
    appliedDate = p.date;
    show(form, '<span class="ok">' + esc(md(p.date) + " " + p.hm) + " の集計を反映しました。必要なら手で直してから送信してください</span>" + closeBtn());
  } catch (e) {
    show(form, '<span class="err">反映できませんでした（' + esc(errOf(e)) + "）</span>" + closeBtn());
  }
}

export function initEntryQr(form) {
  form.addEventListener("click", function (e) {
    if (e.target.closest("[data-qr-open]")) { openCam(form); return; }
    if (e.target.closest("[data-qr-pick]")) { var f = form.querySelector("[data-qr-file]"); if (f) f.click(); return; }
    if (e.target.closest("[data-qr-apply]")) { applyNow(form); return; }
    if (e.target.closest("[data-qr-close]")) { cancel(); parsed = null; show(form, ""); }
  });
  form.addEventListener("change", function (e) {
    var f = e.target.closest("[data-qr-file]");
    if (f && f.files && f.files[0]) { readFile(form, f.files[0]); return; }
    if (parsed && e.target.id === "entryDate") renderPreview(form);
  });
  // 確認の表を出している間に欄を手で直したら、表を作り直す
  form.addEventListener("input", function (e) {
    if (parsed && !e.target.closest("[data-qr-slot]")) renderPreview(form);
  });
}
// 送信してよいか。QR を反映した日付と入力画面の日付が違えば、理由を返す（別の日の件数として送らない）
export function entryQrProblem(form) {
  var date = entryDate(form);
  if (appliedDate && appliedDate !== date) {
    return "QR を反映した日付（" + md(appliedDate) + "）と入力画面の日付（" + (date ? md(date) : "未入力") + "）が違います。日付を戻すか、［続けてもう1件入力］で入れ直してください";
  }
  return "";
}
// 入力画面を作り直すとき・送信したときに、カメラと読めた QR・反映した日付を捨てる
export function resetEntryQr() { cancel(); parsed = null; appliedDate = ""; }
