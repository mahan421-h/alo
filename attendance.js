/* حضور و غیاب (فقط در مرورگر معلم ساخته می‌شود) */
(() => {
"use strict";
const VC = window.VC, $ = VC.$, { toFa, make, norm } = VC;
let room = "", selfId = null, startTs = 0;
const pname = new Map();   // شناسهٔ شرکت‌کننده ← نام (آنلاین‌ها)
const rec = new Map();     // نام نرمال‌شده ← سابقه

function init(r) { reset(); room = r; }
function reset() { pname.clear(); rec.clear(); selfId = null; startTs = 0; room = ""; }
const setSelf = id => { selfId = id; };
const setStart = ts => { startTs = ts; };

function join(id, name) {
  const k = norm(name);
  let r = rec.get(k);
  if (!r) {
    r = { name, first: Date.now(), last: null, total: 0, joins: 0, since: null, ids: new Set() };
    rec.set(k, r);
  }
  if (r.ids.has(id)) return;
  r.ids.add(id);
  if (r.ids.size === 1) { r.since = Date.now(); r.joins++; r.last = null; }
}
function leave(id, name) {
  const r = rec.get(norm(name));
  if (!r || !r.ids.has(id)) return;
  r.ids.delete(id);
  if (r.ids.size === 0) {
    const now = Date.now();
    r.total += now - r.since;
    r.since = null;
    r.last = now;
  }
}
function track(id, name) {
  if (!id || id === selfId) return;
  name = (name || "").trim();
  const prev = pname.get(id);
  if (prev === name || (!prev && !name)) return;
  if (prev) { leave(id, prev); pname.delete(id); }
  if (name) {
    pname.set(id, name);
    if (!VC.isTeacherName(name)) join(id, name);
  }
}
function untrack(id) {
  const prev = pname.get(id);
  if (prev) { leave(id, prev); pname.delete(id); }
}
const nameOf = id => pname.get(id) || "";
const onlineIds = () => [...pname.entries()].filter(([, n]) => !VC.isTeacherName(n)).map(([id]) => id);
const onlineNames = () => [...new Set(onlineIds().map(id => pname.get(id)))];
const hasData = () => rec.size > 0;

const rosterKey = () => "vc_roster_" + room;
const roster = () => VC.store.get(rosterKey()).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
function sameName(a, b) {
  a = norm(a); b = norm(b);
  if (a === b) return true;
  const sorted = s => s.split(" ").sort().join(" ");
  if (sorted(a) === sorted(b)) return true;
  const short = a.length < b.length ? a : b;
  const long = short === a ? b : a;
  return short.length >= 4 && long.includes(short);
}
const minutesOf = r => Math.round((r.total + (r.since ? Date.now() - r.since : 0)) / 60000);

function rows() {
  const recs = [...rec.values()];
  const list = roster();
  if (!list.length) return recs.map(r => ({ name: r.name, rec: r, guest: false }));
  const used = new Set();
  const out = list.map(n => {
    const r = recs.find(x => !used.has(x) && sameName(x.name, n));
    if (r) used.add(r);
    return { name: n, rec: r || null, guest: false };
  });
  recs.filter(r => !used.has(r)).forEach(r => out.push({ name: r.name, rec: r, guest: true }));
  return out;
}

function render() {
  const rs = rows();
  const present = rs.filter(r => r.rec && !r.guest).length;
  const total = roster().length;
  $("attSummary").textContent = total ? `حاضر: ${toFa(present)} از ${toFa(total)}` : `حاضر: ${toFa(present)}`;
  const box = $("attList");
  box.replaceChildren();
  if (!rs.length) { box.append(make("li", "هنوز کسی وارد نشده است.", "empty")); return; }
  rs.forEach(r => {
    let st, label;
    if (!r.rec) { st = "absent"; label = "غایب"; }
    else if (r.guest) { st = "guest"; label = "خارج از فهرست"; }
    else if (r.rec.since) { st = "online"; label = "آنلاین"; }
    else { st = "left"; label = "خارج شد"; }
    const li = make("li");
    li.append(make("span", r.name, "nm"), make("span", label, "st " + st));
    box.append(li);
  });
}

function csvRows() {
  const t = ts => (ts ? new Date(ts).toLocaleTimeString("en-GB") : "");
  const out = [["نام", "وضعیت", "اولین ورود", "تأخیر (دقیقه)", "آخرین خروج", "مدت حضور (دقیقه)", "دفعات ورود"]];
  rows().forEach(r => {
    const x = r.rec;
    const late = x && startTs && x.first - startTs > 60000 ? Math.round((x.first - startTs) / 60000) : 0;
    out.push([
      r.name,
      x ? (r.guest ? "خارج از فهرست" : "حاضر") : "غایب",
      x ? t(x.first) : "", x ? late : "",
      x ? (x.since ? "هنوز آنلاین" : t(x.last)) : "",
      x ? minutesOf(x) : 0, x ? x.joins : 0
    ]);
  });
  return out;
}
function exportCsv() {
  if (!rec.size && !roster().length) { VC.toast("هنوز داده‌ای برای ذخیره وجود ندارد"); return; }
  VC.download(`attendance-${room}-${VC.today()}.csv`, VC.csv(csvRows()), "text/csv;charset=utf-8");
}
function loadRosterUi() { $("rosterText").value = VC.store.get(rosterKey()); }

$("attSave").addEventListener("click", exportCsv);
$("rosterSave").addEventListener("click", () => {
  VC.store.set(rosterKey(), $("rosterText").value);
  render();
  VC.toast("فهرست کلاس ذخیره شد");
});

VC.att = { init, reset, setSelf, setStart, track, untrack, nameOf, onlineIds, onlineNames, hasData, render, exportCsv, loadRosterUi, csvRows };
})();
