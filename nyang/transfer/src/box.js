// Shared by phone and PC: encryption, room name, wire format.
export const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
export const b64 = b => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
export const newId = () => hex(crypto.getRandomValues(new Uint8Array(16)));
export async function open(raw) {
  const base = await crypto.subtle.importKey("raw", raw, "HKDF", false, ["deriveBits", "deriveKey"]), te = new TextEncoder();
  const p = info => ({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: te.encode(info) });
  return { room: hex(await crypto.subtle.deriveBits(p("room"), base, 256)), key: await crypto.subtle.deriveKey(p("seal"), base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]) };
}
export async function seal(key, head, body) {
  const h = new TextEncoder().encode(JSON.stringify(head)), plain = new Uint8Array(4 + h.length + body.byteLength);
  new DataView(plain.buffer).setUint32(0, h.length); plain.set(h, 4); plain.set(new Uint8Array(body), 4 + h.length);
  const iv = crypto.getRandomValues(new Uint8Array(12)), ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain);
  return new Blob([iv, ct]);
}
export async function unseal(key, buf) {
  const p = await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, key, buf.slice(12)), n = new DataView(p).getUint32(0);
  return { head: JSON.parse(new TextDecoder().decode(p.slice(4, 4 + n))), body: p.slice(4 + n) };
}
export function db(mode, fn) {
  return new Promise((ok, no) => {
    const r = indexedDB.open("nyang", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("kv"); r.result.createObjectStore("out", { autoIncrement: true }); };
    r.onerror = () => no(r.error);
    r.onsuccess = () => { const t = r.result.transaction(["kv", "out"], mode), v = fn(t); t.oncomplete = () => { r.result.close(); ok(v?.result); }; t.onerror = t.onabort = () => no(t.error); };
  });
}
