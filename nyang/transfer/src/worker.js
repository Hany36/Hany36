// Temporary mailbox. It only ever sees encrypted bytes; the key lives in the QR code.
const MAX = 40 * 1024 * 1024, KEEP = 7 * 864e5;
const out = (b, s = 200) => new Response(b === null ? null : JSON.stringify(b), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    // Normally the service worker catches this in the phone. If it did not, drop the photo unread.
    if (u.pathname === "/share") return Response.redirect(u.origin + "/?e=sw", 303);
    const m = u.pathname.match(/^\/api\/([0-9a-f]{64})(?:\/([0-9a-f]{32}))?$/);
    if (!m) return out({ error: "not found" }, 404);
    const [, room, id] = m, key = `${room}/${id}`;
    if (!id && req.method === "GET") {
      const l = await env.BOX.list({ prefix: room + "/", limit: 100 }), now = Date.now(), ok = [];
      for (const o of l.objects) now - o.uploaded.getTime() > KEEP ? await env.BOX.delete(o.key) : ok.push({ id: o.key.slice(65), size: o.size, at: o.uploaded.getTime() });
      return out(ok.sort((a, b) => a.at - b.at));
    }
    if (id && req.method === "PUT") {
      const n = +req.headers.get("content-length");
      if (!n || n > MAX) return out({ error: "size" }, 413);
      await env.BOX.put(key, req.body);
      return out({ ok: 1 }, 201);
    }
    if (id && req.method === "GET") {
      const o = await env.BOX.get(key);
      return o ? new Response(o.body, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store" } }) : out({ error: "gone" }, 404);
    }
    if (id && req.method === "DELETE") { await env.BOX.delete(key); return out(null, 204); }
    return out({ error: "method" }, 405);
  },
};
