// Cloudflare Worker: শুধু 2FA দিয়ে লগইন করা Admin-ই GitHub-এ আপলোড বা মুছতে পারবে।
// Variables: PROJECT_ID, ADMIN_UID, GH_OWNER, GH_REPO, ALLOWED_ORIGIN ; Secret: GH_TOKEN
const JWKS = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

const bytes = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const part = s => JSON.parse(new TextDecoder().decode(bytes(s)));

export async function verifyAdmin(token, env) {
  const [h, p, s] = (token || "").split(".");
  if (!s) return false;
  const head = part(h), c = part(p), now = Date.now() / 1000;
  if (head.alg !== "RS256" || c.aud !== env.PROJECT_ID || c.iss !== "https://securetoken.google.com/" + env.PROJECT_ID) return false;
  if (!(c.exp > now && c.iat <= now + 60)) return false;
  if (c.sub !== env.ADMIN_UID || c.firebase?.sign_in_second_factor !== "totp") return false;
  const jwk = (await (await fetch(JWKS, { cf: { cacheTtl: 3600 } })).json()).keys.find(k => k.kid === head.kid);
  if (!jwk) return false;
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, bytes(s), new TextEncoder().encode(h + "." + p));
}

export default {
  async fetch(req, env) {
    const cors = {
      "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN,
      "Access-Control-Allow-Methods": "POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Vary": "Origin"
    };
    const reply = (body, status = 200) => Response.json(body, { status, headers: cors });
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    try {
      const ok = await verifyAdmin((req.headers.get("Authorization") || "").replace("Bearer ", ""), env).catch(() => false);
      if (!ok) return reply({ error: "অনুমতি নেই" }, 401);

      const url = new URL(req.url), repo = `/repos/${env.GH_OWNER}/${env.GH_REPO}`;
      const headers = { Authorization: "Bearer " + env.GH_TOKEN, Accept: "application/vnd.github+json", "User-Agent": "mk-store" };
      const gh = async (path, init = {}) => {
        const r = await fetch("https://api.github.com" + repo + path, { ...init, headers });
        if (!r.ok && !(init.method === "DELETE" && r.status === 404)) throw new Error("GitHub " + r.status + ": " + (await r.text()).slice(0, 200));
        return r.status === 204 || r.status === 404 ? {} : r.json();
      };
      const [, kind, id] = url.pathname.split("/");

      if (req.method === "POST" && kind === "release") {
        const b = await req.json();
        if (!/^[A-Za-z0-9]{1,40}$/.test(b.appId)) return reply({ error: "bad appId" }, 400);
        const r = await gh("/releases", { method: "POST", body: JSON.stringify({ tag_name: "app-" + b.appId, name: String(b.name).slice(0, 60) }) });
        return reply({ id: r.id });
      }
      if (req.method === "PUT" && kind === "asset") {
        const releaseId = url.searchParams.get("releaseId");
        const name = (url.searchParams.get("name") || "").replace(/[^A-Za-z0-9._-]/g, "_").slice(-120);
        const length = Number(req.headers.get("Content-Length"));
        if (!/^\d+$/.test(releaseId) || !name || !length) return reply({ error: "bad request" }, 400);
        const { readable, writable } = new FixedLengthStream(length);
        req.body.pipeTo(writable).catch(() => {});
        const r = await fetch(`https://uploads.github.com${repo}/releases/${releaseId}/assets?name=${encodeURIComponent(name)}`, {
          method: "POST", body: readable, headers: { ...headers, "Content-Type": req.headers.get("Content-Type") || "application/octet-stream" }
        });
        const a = await r.json();
        return r.ok ? reply({ id: a.id, url: a.browser_download_url }) : reply({ error: "GitHub " + r.status + ": " + a.message }, 502);
      }
      if (req.method === "DELETE" && /^\d+$/.test(id || "")) {
        if (kind === "asset") { await gh("/releases/assets/" + id, { method: "DELETE" }); return reply({ ok: true }); }
        if (kind === "release") {
          const r = await gh("/releases/" + id).catch(() => ({}));
          await gh("/releases/" + id, { method: "DELETE" });
          if (r.tag_name) await gh("/git/refs/tags/" + r.tag_name, { method: "DELETE" }).catch(() => {});
          return reply({ ok: true });
        }
      }
      return reply({ error: "not found" }, 404);
    } catch (e) { return reply({ error: e.message }, 502); }
  }
};
