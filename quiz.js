/* پرسش زنده و بازخورد «متوجه شدم / نشدم» */
(() => {
"use strict";
const VC = window.VC, $ = VC.$, { toFa, make } = VC;
let me = { role: "student" };

/* ---------------- حالت معلم ---------------- */
let active = null;          // پرسش در حال برگزاری
let lastDone = null;        // آخرین پرسش پایان‌یافته (برای نمایش نتیجه)
let history = [];           // همهٔ پرسش‌های پایان‌یافته (برای خروجی اکسل)
let endTimer = null, tick = null;
const fb = new Map();       // شناسه ← 'ok' | 'no'

function readForm() {
  const q = $("qText").value.trim();
  const opts = [];
  for (let i = 0; i < 4; i++) {
    const t = $("qO" + i).value.trim();
    if (t) opts.push({ t: t.slice(0, 80), orig: i });
  }
  if (opts.length < 2) return null;
  const corr = Number($("qCorrect").value);
  const idx = opts.findIndex(o => o.orig === corr);
  return {
    q: (q || "پرسش").slice(0, 200),
    o: opts.map(o => o.t),
    c: idx,
    secs: Math.max(0, Math.min(600, Math.floor(Number($("qSecs").value) || 0)))
  };
}
function counts(a) {
  const n = a.o.map(() => 0);
  a.answers.forEach(v => { if (v.a >= 0 && v.a < n.length) n[v.a]++; });
  return n;
}
function startQuestion() {
  if (me.role !== "teacher") return;
  if (active) { VC.toast("ابتدا پرسش فعلی را پایان دهید"); return; }
  const f = readForm();
  if (!f) { VC.toast("حداقل دو گزینه بنویسید"); return; }
  active = { id: Date.now().toString(36), q: f.q, o: f.o, c: f.c, secs: f.secs, startedAt: Date.now(), answers: new Map() };
  VC.net.broadcast("q:start", { id: active.id, q: active.q, o: active.o, secs: active.secs, left: active.secs }, VC.net.toStudents);
  clearTimeout(endTimer);
  if (active.secs > 0) endTimer = setTimeout(endQuestion, active.secs * 1000);
  clearInterval(tick);
  tick = setInterval(renderLive, 500);
  renderLive();
}
function endQuestion() {
  if (!active) return;
  clearTimeout(endTimer); clearInterval(tick);
  const a = active;
  const n = counts(a);
  VC.net.broadcast("q:end", { id: a.id, c: a.c, n }, VC.net.toStudents);
  const answered = new Set([...a.answers.values()].map(v => v.name));
  history.push({
    q: a.q, o: a.o, c: a.c,
    rows: [...a.answers.values()],
    silent: VC.att.onlineNames().filter(nm => !answered.has(nm))
  });
  lastDone = { q: a.q, o: a.o, c: a.c, n, total: a.answers.size };
  active = null;
  renderLive();
}
function renderLive() {
  const box = $("qLive");
  box.replaceChildren();
  const src = active || lastDone;
  $("qEnd").hidden = !active;
  $("qSend").disabled = !!active;
  if (!src) return;
  const n = active ? counts(active) : src.n;
  const total = n.reduce((x, y) => x + y, 0);
  const head = make("p", src.q, "q-title");
  box.append(head);
  src.o.forEach((t, i) => {
    const row = make("div", null, "bar-row" + (src.c === i ? " right" : ""));
    row.append(make("span", t, "bar-label"));
    const track = make("span", null, "bar-track");
    const fill = make("span", null, "bar-fill");
    fill.style.width = (total ? Math.round((n[i] / total) * 100) : 0) + "%";
    track.append(fill);
    row.append(track, make("span", toFa(n[i]), "bar-n"));
    box.append(row);
  });
  let info;
  if (active) {
    const left = active.secs ? Math.max(0, Math.ceil((active.startedAt + active.secs * 1000 - Date.now()) / 1000)) : null;
    info = `پاسخ‌ها: ${toFa(total)} از ${toFa(VC.att.onlineIds().length)}` + (left != null ? ` — ${toFa(VC.clock(left))}` : "");
  } else {
    info = `پایان یافت — ${toFa(total)} پاسخ`;
  }
  box.append(make("p", info, "hint"));
}
function exportResults() {
  if (!history.length) { VC.toast("هنوز پرسشی پایان نیافته است"); return; }
  const rows = [["پرسش", "نام", "پاسخ", "نتیجه"]];
  history.forEach(h => {
    h.rows.forEach(r => rows.push([h.q, r.name, h.o[r.a] || "", h.c < 0 ? "" : (r.a === h.c ? "درست" : "نادرست")]));
    h.silent.forEach(nm => rows.push([h.q, nm, "", "بدون پاسخ"]));
  });
  VC.download(`quiz-${VC.today()}.csv`, VC.csv(rows), "text/csv;charset=utf-8");
}
function preset(opts, correct) {
  for (let i = 0; i < 4; i++) $("qO" + i).value = opts[i] || "";
  $("qCorrect").value = String(correct);
}

VC.net.on("q:ans", (d, from, peer) => {
  if (me.role !== "teacher" || !active || !d || d.id !== active.id) return;
  const a = Number(d.a);
  if (!Number.isInteger(a) || a < 0 || a >= active.o.length) return;
  active.answers.set(from, { name: VC.att.nameOf(from) || (peer && peer.name) || "ناشناس", a });
  renderLive();
});

/* بازخورد سریع */
function renderFb() {
  let ok = 0, no = 0;
  const names = [];
  fb.forEach((v, id) => { if (v === "ok") ok++; else { no++; names.push(VC.att.nameOf(id) || "شرکت‌کننده"); } });
  $("fbOkN").textContent = toFa(ok);
  $("fbNoN").textContent = toFa(no);
  $("fbNames").textContent = names.length ? "متوجه نشده‌اند: " + names.join("، ") : "";
}
VC.net.on("fb", (d, from) => {
  if (me.role !== "teacher" || !d) return;
  if (d.v === "ok" || d.v === "no") fb.set(from, d.v); else fb.delete(from);
  renderFb();
});

/* ---------------- حالت دانش‌آموز ---------------- */
let cur = null, teacherId = null, qTick = null;
function showQuestion(d, from) {
  if (!d || typeof d.id !== "string" || !Array.isArray(d.o)) return;
  teacherId = from;
  cur = { id: d.id, answer: null, ended: false };
  const o = d.o.slice(0, 4).map(x => String(x).slice(0, 80));
  $("quizQ").textContent = String(d.q || "پرسش").slice(0, 200);
  $("quizMsg").textContent = "";
  const box = $("quizOpts");
  box.replaceChildren();
  o.forEach((t, i) => {
    const b = make("button", t, "btn quiz-opt");
    b.type = "button";
    b.dataset.i = String(i);
    b.addEventListener("click", () => {
      if (!cur || cur.ended) return;
      cur.answer = i;
      box.querySelectorAll(".quiz-opt").forEach(x => x.classList.toggle("on", x === b));
      VC.net.send(teacherId, "q:ans", { id: cur.id, a: i });
      $("quizMsg").textContent = "پاسخ شما ثبت شد. تا پایان پرسش می‌توانید آن را تغییر دهید.";
    });
    box.append(b);
  });
  clearInterval(qTick);
  const secs = Number(d.left) || 0;
  const endAt = Date.now() + secs * 1000;
  $("quizTimer").textContent = "";
  if (secs > 0) {
    const t = () => { $("quizTimer").textContent = "زمان باقی‌مانده: " + toFa(VC.clock(Math.max(0, Math.ceil((endAt - Date.now()) / 1000)))); };
    t();
    qTick = setInterval(t, 500);
  }
  $("quizModal").hidden = false;
  VC.beep();
}
function endQuestionStudent(d) {
  if (!cur || !d || d.id !== cur.id) return;
  cur.ended = true;
  clearInterval(qTick);
  $("quizTimer").textContent = "پرسش پایان یافت.";
  const btns = [...$("quizOpts").querySelectorAll(".quiz-opt")];
  const n = Array.isArray(d.n) ? d.n : [];
  const total = n.reduce((x, y) => x + (Number(y) || 0), 0);
  btns.forEach((b, i) => {
    b.disabled = true;
    if (d.c === i) b.classList.add("right");
    if (total) b.textContent = `${b.textContent} — ${toFa(Math.round(((Number(n[i]) || 0) / total) * 100))}٪`;
  });
  if (cur.answer == null) $("quizMsg").textContent = "پاسخی ثبت نکردید.";
  else if (d.c < 0) $("quizMsg").textContent = "پاسخ شما ثبت شد.";
  else if (cur.answer === d.c) $("quizMsg").textContent = "آفرین، پاسخ شما درست بود.";
  else $("quizMsg").textContent = "پاسخ شما درست نبود. پاسخ درست با رنگ سبز مشخص شده است.";
}
VC.net.on("q:start", VC.net.fromTeacher((d, from) => { if (me.role === "student") showQuestion(d, from); }));
VC.net.on("q:end", VC.net.fromTeacher(d => { if (me.role === "student") endQuestionStudent(d); }));
VC.net.on("fb:reset", VC.net.fromTeacher(() => {
  $("fbOk").classList.remove("on");
  $("fbNo").classList.remove("on");
}));

function sendFb(v) {
  const btn = $(v === "ok" ? "fbOk" : "fbNo");
  const other = $(v === "ok" ? "fbNo" : "fbOk");
  const turnOff = btn.classList.contains("on");
  btn.classList.toggle("on", !turnOff);
  other.classList.remove("on");
  const t = VC.net.teacherId();
  if (t) VC.net.send(t, "fb", { v: turnOff ? "" : v });
  else VC.toast("معلم هنوز متصل نشده است");
}

/* دانش‌آموز تازه‌وارد وسط پرسش */
VC.net.onPeer((peer, id, isNew) => {
  if (me.role !== "teacher") return;
  if (!peer) { fb.delete(id); renderFb(); return; }
  if (isNew && peer.role === "student" && active) {
    const left = active.secs ? Math.max(1, Math.ceil((active.startedAt + active.secs * 1000 - Date.now()) / 1000)) : 0;
    VC.net.send(id, "q:start", { id: active.id, q: active.q, o: active.o, secs: active.secs, left });
  }
});

/* ---------------- مدیریت ---------------- */
function init(info) { reset(); me = Object.assign({ role: "student" }, info); }
function reset() {
  clearTimeout(endTimer); clearInterval(tick); clearInterval(qTick);
  active = null; lastDone = null; history = []; fb.clear(); cur = null; teacherId = null;
  me = { role: "student" };
  $("quizModal").hidden = true;
  $("qLive").replaceChildren();
  $("qEnd").hidden = true;
  $("qSend").disabled = false;
  $("fbOk").classList.remove("on");
  $("fbNo").classList.remove("on");
  renderFb();
}

$("qSend").addEventListener("click", startQuestion);
$("qEnd").addEventListener("click", endQuestion);
$("qExport").addEventListener("click", exportResults);
$("qPresetTF").addEventListener("click", () => preset(["درست", "نادرست"], -1));
$("qPresetYN").addEventListener("click", () => preset(["بله", "خیر"], -1));
$("quizHide").addEventListener("click", () => { $("quizModal").hidden = true; });
$("fbOk").addEventListener("click", () => sendFb("ok"));
$("fbNo").addEventListener("click", () => sendFb("no"));
$("fbReset").addEventListener("click", () => {
  fb.clear();
  renderFb();
  VC.net.broadcast("fb:reset", {}, VC.net.toStudents);
});

VC.quiz = { init, reset, isActive: () => !!active };
})();
