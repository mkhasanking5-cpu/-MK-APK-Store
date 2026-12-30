import { config } from "./config.js";

export const ready = !!config.firebase.apiKey;
const V = "https://www.gstatic.com/firebasejs/10.14.1";

export async function firebase() {
  const [app, auth, db] = await Promise.all(
    ["app", "auth", "firestore"].map(n => import(`${V}/firebase-${n}.js`)));
  const a = app.initializeApp(config.firebase);
  return { auth, db, au: auth.getAuth(a), fs: db.getFirestore(a) };
}

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? "").replace(/[&<>"']/g,
  c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const safeUrl = u => /^(https:|data:image\/)/.test(u || "") ? esc(u) : "";
export const size = b => b > 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.ceil(b / 1024) + " KB";

export const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

export function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 3500);
}

// GitHub নিজেই প্রতিটি ফাইলের ডাউনলোড গোনে
export async function downloadCounts(fresh = false) {
  const { owner, repo } = config.github;
  if (!owner || !repo) return {};
  try {
    const c = JSON.parse(sessionStorage.getItem("counts"));
    if (!fresh && c && Date.now() - c.at < 300000) return c.data;
  } catch {}
  try {
    const data = {};
    for (let page = 1; page <= 5; page++) {
      const r = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases?per_page=100&page=${page}`);
      if (!r.ok) break;
      const list = await r.json();
      list.forEach(rel => rel.assets.forEach(a => data[a.id] = a.download_count));
      if (list.length < 100) break;
    }
    try { sessionStorage.setItem("counts", JSON.stringify({ at: Date.now(), data })); } catch {}
    return data;
  } catch { return {}; }
}
export const total = (app, counts) => (app.versions || []).reduce((n, v) => n + (counts[v.assetId] || 0), 0);
export const icon = app => safeUrl(app.icon)
  ? `<img class="icon" src="${safeUrl(app.icon)}" alt="">`
  : `<span class="icon letter">${esc((app.name || "?")[0])}</span>`;
