/* لایهٔ پیام‌رسانی زنده بین شرکت‌کنندگان
   از کانال داده‌ی خود Jitsi (sendEndpointTextMessage) استفاده می‌کند؛ سرور اضافه لازم نیست. */
(() => {
"use strict";
const VC = window.VC;
const handlers = new Map();
const peerCbs = [];
const peers = new Map();   // شناسه ← {id, role, name}   (کسانی که «سلام» داده‌اند)
const known = new Map();   // شناسهٔ همهٔ شرکت‌کنندگان ← تعداد تلاش برای سلام
let api = null, me = null, ticker = null;

function on(type, fn) {
  if (!handlers.has(type)) handlers.set(type, []);
  handlers.get(type).push(fn);
}
function onPeer(fn) { peerCbs.push(fn); }
function notify(peer, id, isNew) { peerCbs.forEach(f => { try { f(peer, id, isNew); } catch (e) {} }); }

function raw(id, obj) {
  if (!api) return false;
  try { api.executeCommand("sendEndpointTextMessage", id, JSON.stringify(obj)); return true; }
  catch (e) { return false; }
}
function send(id, type, data) { return raw(id, { vc: 1, t: type, d: data === undefined ? null : data }); }
function broadcast(type, data, filter) {
  known.forEach((_, id) => {
    if (filter && !filter(peers.get(id), id)) return;
    send(id, type, data);
  });
}
function hello(id, reply) { send(id, "hello", { role: me.role, name: me.name, reply: !!reply }); }

function incoming(e) {
  const text = e && ((e.eventData && e.eventData.text) || e.text);
  const from = e && ((e.senderInfo && e.senderInfo.id) || e.senderId);
  if (!text || !from) return;
  let m;
  try { m = JSON.parse(text); } catch (err) { return; }
  if (!m || m.vc !== 1 || typeof m.t !== "string") return;
  if (m.t === "hello") {
    const d = m.d || {};
    const isNew = !peers.has(from);
    const peer = { id: from, role: d.role === "teacher" ? "teacher" : "student", name: String(d.name || "").slice(0, 60) };
    peers.set(from, peer);
    if (!known.has(from)) known.set(from, 0);
    if (d.reply && me) hello(from, false);
    notify(peer, from, isNew);
    return;
  }
  const peer = peers.get(from);
  (handlers.get(m.t) || []).forEach(h => { try { h(m.d, from, peer); } catch (err) {} });
}

function start(a, info) {
  stop();
  api = a; me = info;
  api.addListener("endpointTextMessageReceived", incoming);
  ticker = setInterval(() => {
    known.forEach((n, id) => {
      if (!peers.has(id) && n < 8) { known.set(id, n + 1); hello(id, true); }
    });
  }, 3000);
}
function stop() {
  clearInterval(ticker);
  ticker = null; api = null; me = null;
  peers.clear(); known.clear();
}
function addKnown(id) {
  if (!id || !api || known.has(id)) return;
  known.set(id, 0);
  hello(id, true);
}
function removeKnown(id) {
  known.delete(id);
  if (peers.delete(id)) notify(null, id, false);
}
const fromTeacher = fn => (d, from, peer) => { if (peer && peer.role === "teacher") fn(d, from, peer); };
const fromStudent = fn => (d, from, peer) => { if (peer && peer.role === "student") fn(d, from, peer); };

VC.net = {
  start, stop, addKnown, removeKnown, on, onPeer, send, broadcast, fromTeacher, fromStudent,
  count: () => peers.size,
  peer: id => peers.get(id),
  teacherId: () => { for (const p of peers.values()) if (p.role === "teacher") return p.id; return null; },
  toStudents: p => !p || p.role !== "teacher"
};
})();
