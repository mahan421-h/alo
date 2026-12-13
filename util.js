/* ابزارهای مشترک — همهٔ بخش‌ها از window.VC استفاده می‌کنند */
(() => {
"use strict";
const VC = (window.VC = window.VC || {});

VC.cfg = Object.assign({
  domain: "meet.jit.si",
  roomPrefix: "my-school-class-",
  schoolName: "",
  studentsStartMuted: true,
  teacherLabel: "معلم",
  teacherPinHash: ""
}, window.CLASS_CONFIG || {});

VC.$ = id => document.getElementById(id);
VC.toFa = v => String(v).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[d]);
VC.pad = n => String(n).padStart(2, "0");
VC.clock = s => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? VC.pad(h) + ":" : "") + VC.pad(m) + ":" + VC.pad(x);
};
// اگر مرورگر ذخیره‌سازی را مسدود کرده باشد (مثلاً حالت خصوصی)، تا بستن صفحه در حافظه نگه می‌دارد
const mem = {};
VC.store = {
  get(k) {
    try { const v = localStorage.getItem(k); if (v != null) return v; } catch (e) {}
    return mem[k] || "";
  },
  set(k, v) {
    mem[k] = v;
    try { localStorage.setItem(k, v); } catch (e) {}
  }
};
VC.make = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
VC.toast = msg => {
  const t = VC.$("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(VC.toast.id);
  VC.toast.id = setTimeout(() => (t.hidden = true), 2600);
};
VC.cleanRoom = s => s.trim().replace(/\s+/g, "-").replace(/[^\p{L}\p{N}_-]/gu, "").slice(0, 40);
VC.norm = s => String(s)
  .replace(/ي/g, "ی").replace(/ك/g, "ک")
  .replace(/[\u064b-\u065f\u200e\u200f]/g, "")
  .replace(/\u200c/g, " ")
  .replace(/\s+/g, " ").trim().toLowerCase();
VC.isTeacherName = n => String(n).startsWith(VC.cfg.teacherLabel + " ");
VC.safeUrl = u => {
  try {
    const x = new URL(String(u).trim());
    return x.protocol === "https:" || x.protocol === "http:" ? x.href : null;
  } catch (e) { return null; }
};
VC.sha256 = async s => {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
};
VC.download = (name, content, type) => {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
};
VC.csv = rows => "\uFEFF" + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
VC.beep = () => {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.3, 0.6].forEach(t => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880;
      o.connect(g); g.connect(ctx.destination);
      g.gain.value = 0.15;
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.18);
    });
  } catch (e) {}
};
VC.today = () => new Date().toISOString().slice(0, 10);
})();
