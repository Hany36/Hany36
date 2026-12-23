// Catches Android's share before it leaves the phone and parks it on the device.
addEventListener("install", () => skipWaiting());
addEventListener("activate", e => e.waitUntil(clients.claim()));
const add = items => new Promise((ok, no) => {
  const r = indexedDB.open("nyang", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("kv"); r.result.createObjectStore("out", { autoIncrement: true }); };
  r.onerror = () => no(r.error);
  r.onsuccess = () => { const t = r.result.transaction("out", "readwrite"); for (const i of items) t.objectStore("out").add(i); t.oncomplete = () => { r.result.close(); ok(); }; t.onerror = t.onabort = () => no(t.error); };
});
addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "POST" || u.pathname !== "/share") return;
  e.respondWith((async () => {
    try {
      const f = await e.request.formData(), items = [];
      for (const x of f.getAll("files")) if (x instanceof File && x.size) items.push({ kind: "file", name: x.name, type: x.type, blob: x });
      const text = ["title", "text", "url"].map(k => f.get(k)).filter(Boolean).join("\n").trim();
      if (text && !items.length) items.push({ kind: "text", text });
      await add(items);
      return Response.redirect("/?s=" + items.length, 303);
    } catch { return Response.redirect("/?e=read", 303); }
  })());
});
