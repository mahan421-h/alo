/* چرخهٔ زندگی کلاس: ورود، اتصال به Jitsi، دست‌های بالا، اعلان، انتخاب تصادفی و زمان‌سنج */
(() => {
"use strict";
const VC = window.VC, C = VC.cfg, $ = VC.$;
const { toFa, make, toast, clock, store, cleanRoom } = VC;

let api = null, current = null, selfId = null;
let classTimer = null, uiTimer = null, classStart = 0;
let cdId = null, cdEnd = 0;
let picked = new Set(), pickBusy = false;
let lastAnnounce = null;
const hands = new Map();

/* ==================== دست‌های بالا ==================== */
function renderHands() {
  const list = [...hands.entries()].sort((a, b) => a[1] - b[1]);
  $("handCount").textContent = toFa(list.length);
  const box = $("handList");
  box.replaceChildren();
  if (!list.length) { box.append(make("li", "دستی بالا نیست.", "empty")); return; }
  list.forEach(([id], i) => {
    const li = make("li");
    const b = make("button", "نوبت", "btn small");
    b.type = "button";
    b.addEventListener("click", () => giveTurn(id));
    li.append(make("span", toFa(i + 1) + ".", "idx"), make("span", VC.att.nameOf(id) || "شرکت‌کننده", "nm"), b);
    box.append(li);
  });
}
function giveTurn(id) {
  try { api.executeCommand("pinParticipant", id); } catch (e) {}
  VC.net.send(id, "turn", {});
}
function renderNet() {
  if (!api || !current || current.role !== "teacher") return;
  let others = 0;
  try { others = Math.max(0, api.getNumberOfParticipants() - 1); } catch (e) {}
  $("netStatus").textContent = others
    ? `ابزار تعاملی فعال: ${toFa(Math.min(VC.net.count(), others))} از ${toFa(others)} نفر`
    : "هنوز کسی وارد نشده است.";
}
function renderAll() {
  if (!current || current.role !== "teacher") return;
  VC.att.render();
  renderHands();
  renderNet();
}

/* ==================== اعلان ==================== */
function showAnnounce(d) {
  if (!d) return;
  $("anText").textContent = String(d.t || "").slice(0, 500);
  const url = VC.safeUrl(d.u || "");
  const a = $("anLink");
  if (url) { a.href = url; a.hidden = false; } else { a.hidden = true; a.removeAttribute("href"); }
  $("announce").hidden = false;
  VC.beep();
}
function sendAnnounce() {
  const t = $("anInput").value.trim();
  const u = $("anUrl").value.trim();
  if (!t && !u) { toast("متن اعلان را بنویسید"); return; }
  if (u && !VC.safeUrl(u)) { toast("آدرس لینک باید با https:// شروع شود"); return; }
  lastAnnounce = { t, u: u ? VC.safeUrl(u) : "" };
  VC.net.broadcast("an", lastAnnounce, VC.net.toStudents);
  toast("اعلان برای دانش‌آموزان فرستاده شد");
}
VC.net.on("an", VC.net.fromTeacher(d => { if (current && current.role === "student") showAnnounce(d); }));
VC.net.on("turn", VC.net.fromTeacher(() => { if (current && current.role === "student") { toast("نوبت شماست!"); VC.beep(); } }));
VC.net.onPeer((peer, id, isNew) => {
  renderNet();
  if (peer && isNew && current && current.role === "teacher" && lastAnnounce && peer.role === "student") VC.net.send(id, "an", lastAnnounce);
});

/* ==================== انتخاب تصادفی ==================== */
function spin() {
  if (pickBusy) return;
  const out = $("pickName"), info = $("pickInfo");
  out.classList.remove("done");
  const pool = VC.att.onlineNames();
  if (!pool.length) { out.textContent = "کسی در کلاس نیست"; info.textContent = ""; return; }
  let fresh = pool.filter(n => !picked.has(n));
  if (!fresh.length) { picked = new Set(); fresh = pool; }
  const winner = fresh[Math.floor(Math.random() * fresh.length)];
  picked.add(winner);
  info.textContent = `${toFa(fresh.length - 1)} نفر هنوز انتخاب نشده‌اند`;
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) {
    out.textContent = winner; out.classList.add("done"); return;
  }
  pickBusy = true;
  let i = 0;
  (function tick() {
    if (i < 18) {
      out.textContent = pool[Math.floor(Math.random() * pool.length)];
      i++;
      setTimeout(tick, 60 + i * i * 1.2);
    } else {
      out.textContent = winner; out.classList.add("done"); pickBusy = false;
    }
  })();
}
const openPicker = () => { $("pickName").textContent = "؟"; $("picker").hidden = false; spin(); };
const closePicker = () => { $("picker").hidden = true; };

/* ==================== زمان‌سنج ==================== */
function cdTick() {
  const left = Math.max(0, Math.ceil((cdEnd - Date.now()) / 1000));
  const txt = toFa(clock(left));
  $("cdShow").textContent = txt;
  $("barCd").textContent = "زمان‌سنج: " + txt;
  if (left <= 0) { cdStop(true); VC.beep(); toast("زمان تمام شد"); }
}
function cdStart() {
  const m = parseFloat($("cdMin").value);
  if (!(m > 0)) { toast("مدت را به دقیقه وارد کنید"); return; }
  cdEnd = Date.now() + m * 60000;
  clearInterval(cdId);
  cdId = setInterval(cdTick, 250);
  $("barCd").hidden = false;
  cdTick();
}
function cdStop(finished) {
  clearInterval(cdId); cdId = null;
  $("barCd").hidden = true;
  if (!finished) $("cdShow").textContent = toFa("00:00");
}

/* ==================== ورود ==================== */
function showError(msg) { const el = $("loginError"); el.textContent = msg; el.hidden = !msg; }
function inviteLink(room) {
  const u = new URL(location.href);
  u.search = ""; u.hash = "";
  u.searchParams.set("room", room);
  return u.toString();
}
function loadJitsi(domain) {
  return new Promise((resolve, reject) => {
    if (window.JitsiMeetExternalAPI) return resolve();
    const s = document.createElement("script");
    s.src = `https://${domain}/external_api.js`;
    s.async = true;
    s.onload = resolve;
    s.onerror = () => reject(new Error("load-failed"));
    document.head.appendChild(s);
  });
}
function syncPinField() {
  const teacher = document.querySelector('input[name="role"]:checked').value === "teacher";
  $("pinWrap").hidden = !(teacher && C.teacherPinHash);
}

(function init() {
  if (C.schoolName) {
    $("schoolName").textContent = C.schoolName;
    $("schoolName").hidden = false;
    document.title = C.schoolName + " – کلاس مجازی";
  }
  $("name").value = store.get("vc_name");
  const room = new URLSearchParams(location.search).get("room");
  $("room").value = room ? cleanRoom(room) : store.get("vc_room");
  document.querySelectorAll('input[name="role"]').forEach(r => r.addEventListener("change", syncPinField));
  syncPinField();
})();

$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  showError("");
  const name = $("name").value.trim();
  const room = cleanRoom($("room").value);
  const role = document.querySelector('input[name="role"]:checked').value;
  const pass = $("pass").value;
  if (!name) return showError("نام خود را وارد کنید.");
  if (!room) return showError("نام کلاس را وارد کنید (حروف، عدد و خط تیره).");

  if (role === "teacher" && C.teacherPinHash) {
    const pin = $("pin").value.trim();
    if (!pin) return showError("رمز معلم را وارد کنید.");
    if (!(window.crypto && crypto.subtle)) return showError("برای ورود معلم، صفحه باید با https باز شود.");
    const h = await VC.sha256(pin);
    if (h !== String(C.teacherPinHash).toLowerCase()) return showError("رمز معلم درست نیست.");
  }

  store.set("vc_name", name);
  store.set("vc_room", room);

  const btn = e.submitter || document.querySelector("#loginForm .primary");
  btn.disabled = true;
  btn.textContent = "در حال اتصال…";
  try {
    await loadJitsi(C.domain);
    startClass({ name, room, role, pass });
  } catch (err) {
    showError("اتصال به سرویس کلاس برقرار نشد. اینترنت را بررسی کنید. اگر مشکل ادامه داشت، ممکن است سرویس برای شبکهٔ شما مسدود باشد.");
  } finally {
    btn.disabled = false;
    btn.textContent = "ورود به کلاس";
  }
});

function startClass({ name, room, role, pass }) {
  current = { name, room, role, pass };
  const isTeacher = role === "teacher";
  const display = isTeacher ? `${C.teacherLabel} ${name}` : name;
  document.body.dataset.role = role;

  $("login").hidden = true;
  $("class").hidden = false;
  $("classTitle").textContent = `${room} ـ ${isTeacher ? "معلم" : "دانش‌آموز"}`;
  document.title = `کلاس ${room}`;

  VC.att.init(room);
  VC.board.init({ role });
  VC.quiz.init({ role });

  if (isTeacher) {
    VC.att.loadRosterUi();
    const wide = window.matchMedia ? matchMedia("(min-width: 901px)").matches : true;
    $("tools").hidden = !wide;
    $("toolsBtn").setAttribute("aria-expanded", String(wide));
    renderAll();
    uiTimer = setInterval(renderAll, 5000);
  }

  const buttons = ["microphone", "camera", "desktop", "chat", "raisehand",
    "participants-pane", "tileview", "toggle-camera", "fullscreen",
    "select-background", "settings", "hangup"];
  if (isTeacher) buttons.splice(buttons.length - 1, 0, "mute-everyone", "mute-video-everyone", "security");

  api = new JitsiMeetExternalAPI(C.domain, {
    roomName: C.roomPrefix + room,
    parentNode: $("stage"),
    width: "100%",
    height: "100%",
    userInfo: { displayName: display },
    configOverwrite: {
      defaultLanguage: "fa",
      prejoinConfig: { enabled: true },
      prejoinPageEnabled: true,
      disableDeepLinking: true,
      enableWelcomePage: false,
      enableClosePage: false,
      startWithAudioMuted: !isTeacher && C.studentsStartMuted,
      startWithVideoMuted: false,
      subject: room,
      toolbarButtons: buttons
    },
    interfaceConfigOverwrite: {
      SHOW_JITSI_WATERMARK: false,
      SHOW_BRAND_WATERMARK: false,
      MOBILE_APP_PROMO: false,
      TOOLBAR_BUTTONS: buttons
    }
  });

  VC.net.start(api, { role, name: display });

  api.addListener("videoConferenceJoined", e => {
    selfId = e.id;
    VC.att.setSelf(selfId);
    VC.board.setSelf(selfId);
    VC.att.setStart(Date.now());
    if (isTeacher && pass) api.executeCommand("password", pass);
    try {
      api.getParticipantsInfo().forEach(p => {
        if (p.participantId === selfId) return;
        VC.att.track(p.participantId, p.displayName);
        VC.net.addKnown(p.participantId);
      });
    } catch (err) {}
    updateCount();
    startClassTimer();
    renderAll();
  });
  api.addListener("passwordRequired", () => {
    if (pass) { api.executeCommand("password", pass); return; }
    const p = window.prompt("این کلاس رمز دارد. رمز را وارد کنید:");
    if (p) api.executeCommand("password", p);
  });
  api.addListener("participantJoined", e => {
    VC.att.track(e.id, e.displayName);
    VC.net.addKnown(e.id);
    updateCount(); renderAll();
  });
  api.addListener("displayNameChange", e => { VC.att.track(e.id, e.displayname); renderAll(); });
  api.addListener("participantLeft", e => {
    VC.att.untrack(e.id);
    VC.net.removeKnown(e.id);
    hands.delete(e.id);
    updateCount(); renderAll();
  });
  api.addListener("raiseHandUpdated", e => {
    if (e.handRaised) hands.set(e.id, e.handRaised); else hands.delete(e.id);
    if (isTeacher) renderHands();
  });
  api.addListener("readyToClose", () => leaveClass(true));
}

function updateCount() {
  if (!api) return;
  try { $("count").textContent = toFa(api.getNumberOfParticipants()) + " نفر"; } catch (e) {}
}
function startClassTimer() {
  clearInterval(classTimer);
  classStart = Date.now();
  classTimer = setInterval(() => {
    $("timer").textContent = toFa(clock(Math.floor((Date.now() - classStart) / 1000)));
  }, 1000);
}

/* ==================== خروج ==================== */
function leaveClass(askReport) {
  if (!current) return;
  if (askReport && current.role === "teacher" && VC.att.hasData()) {
    if (confirm("پیش از خروج، گزارش حضور و غیاب ذخیره شود؟")) VC.att.exportCsv();
  }
  clearInterval(classTimer); clearInterval(uiTimer);
  cdStop(false);
  closePicker();
  VC.net.stop();
  VC.board.reset();
  VC.quiz.reset();
  VC.att.reset();
  if (api) { try { api.dispose(); } catch (e) {} api = null; }
  $("stage").innerHTML = "";
  hands.clear(); picked = new Set(); lastAnnounce = null;
  selfId = null; current = null;
  $("timer").textContent = "00:00";
  $("count").textContent = toFa(1) + " نفر";
  $("announce").hidden = true;
  $("tools").hidden = true;
  $("class").hidden = true;
  $("login").hidden = false;
  document.title = C.schoolName ? C.schoolName + " – کلاس مجازی" : "کلاس مجازی";
}

/* ==================== دکمه‌ها ==================== */
$("leave").addEventListener("click", () => { if (confirm("از کلاس خارج می‌شوید؟")) leaveClass(true); });
$("copyLink").addEventListener("click", async () => {
  const link = inviteLink(current.room);
  try { await navigator.clipboard.writeText(link); toast("لینک دعوت کپی شد"); }
  catch (e) { window.prompt("لینک دعوت را کپی کنید:", link); }
});
// اگر نسخهٔ جاسازی‌شده محدودیت داشت، همان اتاق را مستقیم در خود جیتسی باز می‌کند
$("newTab").addEventListener("click", () => {
  window.open(`https://${C.domain}/${encodeURIComponent(C.roomPrefix + current.room)}`, "_blank", "noopener");
});
$("toolsBtn").addEventListener("click", () => {
  const t = $("tools");
  t.hidden = !t.hidden;
  $("toolsBtn").setAttribute("aria-expanded", String(!t.hidden));
});
$("anSend").addEventListener("click", sendAnnounce);
$("anClose").addEventListener("click", () => { $("announce").hidden = true; });
$("pickBtn").addEventListener("click", openPicker);
$("pickAgain").addEventListener("click", spin);
$("pickClose").addEventListener("click", closePicker);
$("picker").addEventListener("click", e => { if (e.target === $("picker")) closePicker(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("picker").hidden) closePicker(); });
$("cdStart").addEventListener("click", cdStart);
$("cdStop").addEventListener("click", () => cdStop(false));
})();
