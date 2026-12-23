import QR from "qrcode";
import { open, unseal, b64, unb64 } from "./box.js";
const $ = i => document.getElementById(i);
let k = localStorage.getItem("key"); if (!k) { k = b64(crypto.getRandomValues(new Uint8Array(32))); localStorage.setItem("key", k); }
const host = new URLSearchParams(location.hash.slice(1)).get("host") || location.origin, local = /^(localhost|127\.)/.test(new URL(host).hostname);
$("warn").hidden = !local; $("qr").hidden = local;
if (!local) QR.toCanvas($("qr"), `${host}/#${k}`, { width: 220, margin: 2, color: { dark: "#1b2243", light: "#fffaf2" } });
const { room, key } = await open(unb64(k)), seen = new Set();
function drop({ head, body }) {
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
  el.style.setProperty("--r", (x / 6).toFixed(1) + "deg"); $("list").prepend(el); $("empty").hidden = true;
}
async function poll() {
  try {
    const items = await (await fetch(`/api/${room}`)).json();
    for (const { id } of items) {
      if (seen.has(id)) continue;
      const r = await fetch(`/api/${room}/${id}`); if (!r.ok) continue;
      let got; try { got = await unseal(key, await r.arrayBuffer()); } catch { seen.add(id); continue; }
      seen.add(id); drop(got); await fetch(`/api/${room}/${id}`, { method: "DELETE" });
    }
    $("st").textContent = "기다리는 중";
  } catch { $("st").textContent = "연결이 끊겼어요. 다시 시도하고 있어요"; }
  setTimeout(poll, 1500);
}
poll();
