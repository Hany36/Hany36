import QR from "qrcode";
import { open, unseal, b64, unb64 } from "./box.js";
const $ = i => document.getElementById(i);
let k = localStorage.getItem("key"); if (!k) { k = b64(crypto.getRandomValues(new Uint8Array(32))); localStorage.setItem("key", k); }
const host = new URLSearchParams(location.hash.slice(1)).get("host") || location.origin, local = /^(localhost|127\.)/.test(new URL(host).hostname);
$("warn").hidden = !local; $("qr").hidden = local;
if (!local) QR.toCanvas($("qr"), `${host}/#${k}`, { width: 220, margin: 2, color: { dark: "#1b2243", light: "#fffaf2" } });
if (/\.trycloudflare\.com$/.test(new URL(host).hostname)) $("how").innerHTML = "<li>폰 카메라로 QR을 찍어요</li><li>사진 고르기를 눌러 보낼 사진을 골라요</li>";
const { room, key } = await open(unb64(k)), seen = new Set();
// Received items stay in this browser until they are erased here, so a reload loses nothing.
const store = (mode, fn) => new Promise((ok, no) => {
  const r = indexedDB.open("nyang-pc", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("got", { keyPath: "id" });
  r.onerror = () => no(r.error);
  r.onsuccess = () => { const t = r.result.transaction("got", mode), v = fn(t.objectStore("got")); t.oncomplete = () => { r.result.close(); ok(v?.result); }; t.onerror = t.onabort = () => { r.result.close(); no(t.error); }; };
});
const count = () => { const n = $("list").querySelectorAll("article").length; $("empty").hidden = n > 0; $("wipe").hidden = n < 2; };
$("wipe").onclick = async () => { if (!confirm("받은 것을 모두 지울까요? 저장하지 않은 사진은 되돌릴 수 없어요.")) return; await store("readwrite", s => s.clear()); for (const a of $("list").querySelectorAll("article")) a.remove(); count(); };
function drop({ id, head, body }, fresh) {
  const el = document.createElement("article"), save = document.createElement("a"), x = Math.random() * 60 - 30;
  if (head.kind === "file") {
    const safe = /^image\/(jpeg|png|gif|webp|avif|bmp)$/.test(head.type), url = URL.createObjectURL(new Blob([body], { type: safe ? head.type : "application/octet-stream" }));
    if (safe) { const i = new Image(); i.src = url; i.alt = head.name; el.append(i); } else el.append(Object.assign(document.createElement("div"), { className: "nop", textContent: "미리보기를 못 하는 형식이에요" }));
    save.href = url; save.download = head.name || "사진"; save.textContent = "저장";
  } else {
    const text = new TextDecoder().decode(body), link = text.match(/https?:\/\/\S+/)?.[0];
    el.append(Object.assign(document.createElement("div"), { className: "txt", textContent: text }));
    if (link) { save.href = link; save.target = "_blank"; save.rel = "noopener noreferrer"; save.textContent = "링크 열기"; }
  }
  if (save.href) el.append(save);
  const del = Object.assign(document.createElement("button"), { textContent: "지우기" });
  del.onclick = async () => { await store("readwrite", s => s.delete(id)); if (save.href.startsWith("blob:")) URL.revokeObjectURL(save.href); el.remove(); count(); };
  el.append(del); if (!fresh) el.style.animation = "none";
  el.style.setProperty("--r", (x / 6).toFixed(1) + "deg"); $("list").prepend(el); count();
}
// Pictures wait here until the cat on the phone hits them. If no cue comes (phone closed), they drop by themselves.
const waiting = new Map(), cues = new Set(), HOLD = 15000;
function land(cue) { const w = waiting.get(cue); if (!w) return; clearTimeout(w.timer); waiting.delete(cue); w.items.forEach((it, i) => setTimeout(drop, i * 160, it, true)); }
function arrive(it) {
  const c = it.head.cue; if (!c || cues.has(c)) return drop(it, true);
  const w = waiting.get(c) || { items: [] }; waiting.set(c, w); w.items.push(it); clearTimeout(w.timer); w.timer = setTimeout(land, HOLD, c);
}
async function poll() {
  try {
    const items = await (await fetch(`/api/${room}`)).json();
    for (const { id } of items) {
      if (seen.has(id)) continue;
      if (await store("readonly", s => s.getKey(id))) { seen.add(id); await fetch(`/api/${room}/${id}`, { method: "DELETE" }); continue; }
      const r = await fetch(`/api/${room}/${id}`); if (!r.ok) continue;
      let got; try { got = await unseal(key, await r.arrayBuffer()); } catch { seen.add(id); continue; }
      seen.add(id);
      if (got.head.kind === "cue") { cues.add(got.head.cue); land(got.head.cue); await fetch(`/api/${room}/${id}`, { method: "DELETE" }); continue; }
      // Keep our copy first, erase the server's second. If saving fails the server copy stays.
      try { await store("readwrite", s => s.put({ id, at: Date.now(), ...got })); } catch { drop({ id, ...got }, true); $("st").textContent = "PC에 보관하지 못했어요. 바로 저장해 주세요"; continue; }
      arrive({ id, ...got }); await fetch(`/api/${room}/${id}`, { method: "DELETE" });
    }
    $("st").textContent = waiting.size ? "톡, 톡… 곧 떨어져요" : "기다리는 중";
  } catch { $("st").textContent = "연결이 끊겼어요. 다시 시도하고 있어요"; }
  setTimeout(poll, waiting.size ? 200 : 1500);
}
for (const it of (await store("readonly", s => s.getAll())).sort((a, b) => a.at - b.at)) drop(it, false);
poll();
