import { open, seal, unb64, b64, newId, db } from "./box.js";
const $ = i => document.getElementById(i), show = (id, msg) => { for (const s of document.querySelectorAll("section")) s.hidden = s.id !== id; if (msg) $(id).querySelector("p").textContent = msg; };
const wait = ms => new Promise(r => setTimeout(r, ms));
// A temporary address changes every time, so installing there is pointless: open by QR and pick photos on the page.
const temp = /\.trycloudflare\.com$/.test(location.hostname);
if (temp) { document.querySelector('link[rel="manifest"]')?.remove(); $("ready").querySelector("p").textContent = "아래 버튼으로 보낼 사진을 골라 주세요."; $("pick").parentElement.firstChild.textContent = "사진 고르기"; }
let deferred = null, busy = false, again = false, cat = false;
// The 3D cat is decoration: sending never waits for it, and the flat picture stays if it cannot load.
const catReady = import("/cat.js").then(() => { cat = true; $("flat").hidden = true; }).catch(e => console.warn("cat", e));
addEventListener("beforeinstallprompt", e => { e.preventDefault(); if (temp) return; deferred = e; $("add").hidden = false; });
addEventListener("appinstalled", () => { $("add").hidden = true; show("ready", "설치됐어요! 이제 갤러리에서 사진을 고르고 공유 → 냥배달을 누르세요."); });
$("add").onclick = async () => { await deferred?.prompt(); deferred = null; $("add").hidden = true; };
$("retry").onclick = () => send();
$("pick").onchange = async e => { const fs = [...e.target.files]; await db("readwrite", t => { for (const f of fs) t.objectStore("out").add({ kind: "file", name: f.name, type: f.type, blob: f }); }); e.target.value = ""; send(); };
async function card(it, n) {
  if (it.kind !== "file") return { text: it.text, n };
  try { return { img: await createImageBitmap(it.blob, { resizeWidth: 520, resizeQuality: "medium" }), n }; } catch { return { text: it.name || "사진", n }; }
}
async function send() {
  if (busy) { again = true; return; } busy = true;
  let over = false, cue = () => {};
  try {
    const raw = await db("readonly", t => t.objectStore("kv").get("key"));
    if (!raw) return show("pair");
    const keys = await db("readonly", t => t.objectStore("out").getAllKeys());
    if (!keys.length) return show("ready");
    const { room, key } = await open(raw), total = keys.length;
    show("going", total > 1 ? `1 / ${total}개 보내는 중…` : "보내는 중…");
    const first = await db("readonly", t => t.objectStore("out").get(keys[0]));
    if (first.kind === "file") { $("shot").src = URL.createObjectURL(first.blob); $("shot").hidden = false; } else $("shot").hidden = true;
    // The PC gets the pictures early but shows them on this cue, sent the moment the paw hits.
    const cueId = newId(), sealed = await seal(key, { kind: "cue", cue: cueId }, new ArrayBuffer(0)); let sent = 0, cued = false;
    cue = () => { if (sent && !cued) { cued = true; fetch(`/api/${room}/${newId()}`, { method: "PUT", body: sealed, keepalive: true }).catch(() => {}); } };
    let hit; const knocked = new Promise(r => hit = () => { cue(); r(); });
    const face = card(first, total), playing = catReady.then(async () => { const f = await face; if (cat && !over) { fx.send(f, hit); return true; } });
    let n = 0;
    for (const k of keys) {
      if (total > 1) show("going", `${++n} / ${total}개 보내는 중…`);
      const it = await db("readonly", t => t.objectStore("out").get(k));
      const blob = it.kind === "file" ? it.blob : new Blob([it.text]);
      if (blob.size > 38 * 1024 * 1024) { await db("readwrite", t => t.objectStore("out").delete(k)); throw new Error("38MB보다 큰 파일은 아직 못 보내요."); }
      const r = await fetch(`/api/${room}/${newId()}`, { method: "PUT", body: await seal(key, { kind: it.kind, name: it.name || "", type: it.type || "", at: Date.now(), cue: cueId }, await blob.arrayBuffer()) });
      if (!r.ok) throw new Error("서버가 받지 못했어요. (" + r.status + ")");
      await db("readwrite", t => t.objectStore("out").delete(k)); sent++;
    }
    // Everything is on its way. Give the cat a moment to turn up, then let it finish the job.
    if (!cat) show("going", "다 보냈어요. 고양이가 오는 중…");
    if (await Promise.race([playing, wait(10000)])) { fx.release(); await Promise.race([knocked, wait(8000)]); }
    show("done", total > 1 ? `${total}개를 PC로 떨어뜨렸어요!` : "PC로 떨어뜨렸어요!");
  } catch (e) { if (cat) fx.cancel(); show("fail", navigator.onLine ? (e.message || "보내지 못했어요.") : "인터넷이 끊겼어요. 보낼 것은 폰에 남아 있어요."); }
  finally { cue(); over = true; busy = false; if (again) { again = false; send(); } }
}
(async () => {
  // Only the share menu needs this, so its failure must not stop anything else.
  if (!temp && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(e => console.warn("sw", e));
  const h = location.hash.slice(1);
  if (/^[\w-]{43}$/.test(h)) { await db("readwrite", t => t.objectStore("kv").put(unb64(h), "key")); history.replaceState(0, "", "/"); }
  const e = new URLSearchParams(location.search).get("e"); if (location.search) history.replaceState(0, "", "/");
  if (!temp && /SamsungBrowser/i.test(navigator.userAgent)) {
    // The key travels in the fragment, so it reaches Chrome without touching the server.
    const raw = await db("readonly", t => t.objectStore("kv").get("key"));
    $("go").onclick = () => { location.href = `intent://${location.host}/${raw ? "#" + b64(raw) : ""}#Intent;scheme=https;package=com.android.chrome;end`; };
    return show("chrome");
  }
  if (e) return show("fail", "공유한 내용을 읽지 못했어요. 앱을 한 번 연 뒤 다시 공유해 주세요.");
  send();
})();
