/* تختهٔ مشترک: معلم می‌نویسد و همهٔ دانش‌آموزان همزمان می‌بینند */
(() => {
"use strict";
const VC = window.VC, $ = VC.$;
const W = 1280, H = 720;
const COLORS = ["#1b1b1b", "#d64541", "#2f6fd6", "#2e9e57", "#e8890c", "#8a4fd0"];
const strokes = new Map();
let cv, ctx, area;
let me = { id: null, role: "student" };
let tool = "pen", color = COLORS[0], width = 6;
let open = false, permAll = false, counter = 0, cur = null;
let buf = [], timer = null;

const canDraw = () => me.role === "teacher" || permAll;
const out = (type, data, to) => (to ? VC.net.send(to, type, data) : VC.net.broadcast(type, data));

/* ---------- رسم ---------- */
function drawStroke(s, from) {
  const p = s.p;
  if (!p.length) return;
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.strokeStyle = s.c; ctx.fillStyle = s.c; ctx.lineWidth = s.w;
  if (s.k === "pen") {
    if (p.length < 4) { ctx.beginPath(); ctx.arc(p[0] * W, p[1] * H, s.w / 2, 0, Math.PI * 2); ctx.fill(); return; }
    const i0 = Math.max(0, from || 0);
    ctx.beginPath();
    ctx.moveTo(p[i0 * 2] * W, p[i0 * 2 + 1] * H);
    for (let i = i0 + 1; i < p.length / 2; i++) ctx.lineTo(p[i * 2] * W, p[i * 2 + 1] * H);
    ctx.stroke();
    return;
  }
  const x0 = p[0] * W, y0 = p[1] * H, x1 = p[2] * W, y1 = p[3] * H;
  ctx.beginPath();
  if (s.k === "line") { ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); }
  else if (s.k === "rect") ctx.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
  else if (s.k === "ell") ctx.ellipse((x0 + x1) / 2, (y0 + y1) / 2, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, 0, 0, Math.PI * 2);
  ctx.stroke();
}
function redraw(preview) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  strokes.forEach(s => drawStroke(s));
  if (preview) drawStroke(preview);
}

/* ---------- اعتبارسنجی داده‌های دریافتی ---------- */
const okColor = c => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);
const okWidth = w => typeof w === "number" && w >= 1 && w <= 60;
const okKind = k => k === "pen" || k === "line" || k === "rect" || k === "ell";
const pts = a => (Array.isArray(a) ? a.slice(0, 20000).map(Number).filter(Number.isFinite).map(v => Math.min(1, Math.max(0, v))) : []);
const ownerOk = (id, from, peer) => typeof id === "string" && peer && (peer.role === "teacher" || id.startsWith(from + "-"));
const mayDraw = peer => peer && (peer.role === "teacher" || permAll);
function addStroke(d) {
  if (!d || typeof d.i !== "string" || !okColor(d.c) || !okWidth(d.w) || !okKind(d.k || "pen")) return null;
  const s = { id: d.i, k: d.k || "pen", c: d.c, w: d.w, p: pts(d.p) };
  if (s.k !== "pen" && s.p.length < 4) return null;
  strokes.set(s.id, s);
  return s;
}

/* ---------- ارسال ---------- */
function flush() {
  clearTimeout(timer); timer = null;
  if (cur && cur.k === "pen" && buf.length) { out("wb:m", { i: cur.id, p: buf }); }
  buf = [];
}
function schedule() { if (!timer) timer = setTimeout(flush, 80); }
function sendState(to) {
  const arr = [...strokes.values()].map(s => ({ i: s.id, k: s.k, c: s.c, w: s.w, p: s.p }));
  let chunk = [], size = 0, first = true;
  const push = () => { out("wb:sync", { reset: first, strokes: chunk }, to); first = false; chunk = []; size = 0; };
  arr.forEach(s => {
    const l = JSON.stringify(s).length;
    if (size + l > 9000 && chunk.length) push();
    chunk.push(s); size += l;
  });
  if (chunk.length || first) push();
}

/* ---------- نشانگر ---------- */
function pos(e) {
  const r = cv.getBoundingClientRect();
  const f = v => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000;
  return [f((e.clientX - r.left) / (r.width || 1)), f((e.clientY - r.top) / (r.height || 1))];
}
function down(e) {
  if (!canDraw() || cur) return;
  e.preventDefault();
  if (cv.setPointerCapture && e.pointerId != null) { try { cv.setPointerCapture(e.pointerId); } catch (err) {} }
  const [x, y] = pos(e);
  const pen = tool === "pen" || tool === "eraser";
  cur = {
    id: `${me.id || "x"}-${++counter}`,
    k: pen ? "pen" : tool,
    c: tool === "eraser" ? "#ffffff" : color,
    w: tool === "eraser" ? width * 3 : width,
    p: [x, y]
  };
  if (pen) {
    strokes.set(cur.id, cur);
    drawStroke(cur);
    out("wb:s", { i: cur.id, c: cur.c, w: cur.w, p: [x, y] });
  }
}
function move(e) {
  if (!cur) return;
  const [x, y] = pos(e);
  if (cur.k === "pen") {
    const n = cur.p.length / 2;
    cur.p.push(x, y);
    drawStroke(cur, n - 1);
    buf.push(x, y);
    schedule();
  } else {
    cur.p = [cur.p[0], cur.p[1], x, y];
    redraw(cur);
  }
}
function up() {
  if (!cur) return;
  flush();
  if (cur.k === "pen") {
    out("wb:e", { i: cur.id });
  } else {
    if (cur.p.length < 4) cur.p = [cur.p[0], cur.p[1], cur.p[0], cur.p[1]];
    strokes.set(cur.id, cur);
    redraw();
    out("wb:shape", { i: cur.id, k: cur.k, c: cur.c, w: cur.w, p: cur.p });
  }
  cur = null;
}

/* ---------- باز و بسته کردن ---------- */
function fit() {
  if (!area) return;
  const r = area.getBoundingClientRect();
  const aw = r.width - 16, ah = r.height - 16;
  if (aw <= 0 || ah <= 0) return;
  const s = Math.min(aw / W, ah / H);
  cv.style.width = Math.floor(W * s) + "px";
  cv.style.height = Math.floor(H * s) + "px";
}
function ui() {
  const b = $("board");
  b.dataset.canDraw = canDraw() ? "1" : "0";
  $("wbNote").textContent = canDraw() ? "" : "فقط مشاهده؛ معلم می‌نویسد.";
  $("wbPerm").checked = permAll;
  $("boardBtn").setAttribute("aria-pressed", String(open));
}
function setOpen(v, broadcast) {
  open = !!v;
  $("board").hidden = !open;
  $("workspace").classList.toggle("has-board", open);
  ui();
  if (open) setTimeout(fit, 0);
  if (broadcast && me.role === "teacher") {
    out("wb:open", { open, perm: permAll });
    if (open) sendState();
  }
}
const toggle = () => setOpen(!open, true);

function init(info) { reset(); me = Object.assign(me, info); ui(); }
function setSelf(id) { me.id = id; }
function reset() {
  strokes.clear();
  buf = []; clearTimeout(timer); timer = null;
  cur = null; counter = 0; open = false; permAll = false;
  me = { id: null, role: "student" };
  if (ctx) redraw();
  $("board").hidden = true;
  $("workspace").classList.remove("has-board");
}

/* ---------- پیام‌های دریافتی ---------- */
VC.net.on("wb:s", (d, from, peer) => {
  if (!mayDraw(peer) || !d || !ownerOk(d.i, from, peer)) return;
  const s = addStroke({ i: d.i, k: "pen", c: d.c, w: d.w, p: d.p });
  if (s) drawStroke(s);
});
VC.net.on("wb:m", (d, from, peer) => {
  if (!mayDraw(peer) || !d || !ownerOk(d.i, from, peer)) return;
  const s = strokes.get(d.i);
  if (!s || s.k !== "pen") return;
  const n = s.p.length / 2;
  s.p.push(...pts(d.p));
  drawStroke(s, Math.max(0, n - 1));
});
VC.net.on("wb:shape", (d, from, peer) => {
  if (!mayDraw(peer) || !d || !ownerOk(d.i, from, peer)) return;
  if (addStroke(d)) redraw();
});
VC.net.on("wb:del", (d, from, peer) => {
  if (!d || !ownerOk(d.i, from, peer)) return;
  strokes.delete(d.i);
  redraw();
});
VC.net.on("wb:clear", VC.net.fromTeacher(() => { strokes.clear(); redraw(); }));
VC.net.on("wb:open", VC.net.fromTeacher(d => {
  permAll = !!(d && d.perm);
  setOpen(d && d.open, false);
}));
VC.net.on("wb:perm", VC.net.fromTeacher(d => { permAll = !!(d && d.all); ui(); }));
VC.net.on("wb:sync", VC.net.fromTeacher(d => {
  if (!d || !Array.isArray(d.strokes)) return;
  if (d.reset) strokes.clear();
  d.strokes.slice(0, 500).forEach(addStroke);
  redraw();
}));
VC.net.onPeer((peer, id, isNew) => {
  if (!peer || !isNew || me.role !== "teacher" || !open) return;
  VC.net.send(id, "wb:open", { open: true, perm: permAll });
  sendState(id);
});

/* ---------- اتصال به صفحه ---------- */
cv = $("boardCanvas");
ctx = cv.getContext("2d");
area = $("boardArea");
if (ctx) redraw();
cv.addEventListener("pointerdown", down);
cv.addEventListener("pointermove", move);
cv.addEventListener("pointerup", up);
cv.addEventListener("pointercancel", up);
if (window.ResizeObserver) new ResizeObserver(fit).observe(area);
window.addEventListener("resize", fit);

document.querySelectorAll("#wbTools [data-tool]").forEach(b => b.addEventListener("click", () => {
  tool = b.dataset.tool;
  document.querySelectorAll("#wbTools [data-tool]").forEach(x => x.classList.toggle("on", x === b));
}));
COLORS.forEach((c, i) => {
  const b = VC.make("button", "", "sw" + (i === 0 ? " on" : ""));
  b.type = "button";
  b.style.background = c;
  b.setAttribute("aria-label", "رنگ " + (i + 1));
  b.addEventListener("click", () => {
    color = c;
    if (tool === "eraser") { tool = "pen"; document.querySelectorAll("#wbTools [data-tool]").forEach(x => x.classList.toggle("on", x.dataset.tool === "pen")); }
    document.querySelectorAll("#wbColors .sw").forEach(x => x.classList.toggle("on", x === b));
  });
  $("wbColors").append(b);
});
$("wbWidth").addEventListener("change", e => { width = Number(e.target.value) || 6; });
$("wbUndo").addEventListener("click", () => {
  const prefix = (me.id || "x") + "-";
  const mine = [...strokes.keys()].filter(k => k.startsWith(prefix));
  if (!mine.length) return;
  const id = mine[mine.length - 1];
  strokes.delete(id);
  redraw();
  out("wb:del", { i: id });
});
$("wbClear").addEventListener("click", () => {
  if (!confirm("همهٔ تخته پاک شود؟")) return;
  strokes.clear();
  redraw();
  out("wb:clear", {});
});
$("wbPerm").addEventListener("change", e => {
  permAll = e.target.checked;
  ui();
  out("wb:perm", { all: permAll });
});
$("wbSave").addEventListener("click", () => {
  if (cv.toBlob) cv.toBlob(b => b && VC.download(`board-${VC.today()}.png`, b), "image/png");
});
$("wbClose").addEventListener("click", () => {
  if (me.role === "teacher") setOpen(false, true); else setOpen(false, false);
});
$("boardBtn").addEventListener("click", () => {
  if (me.role === "teacher") toggle(); else setOpen(!open, false);
});

VC.board = { init, setSelf, reset, toggle, count: () => strokes.size, isOpen: () => open };
})();
