import { $, $$, esc, safeUrl, size, store, toast, icon, total, ready, firebase, downloadCounts } from "./common.js";

const T = {
  bn: { dl:"ডাউনলোড", search:"অ্যাপ খুঁজুন…", all:"সব", featured:"বাছাই করা অ্যাপ", fresh:"নতুন অ্যাপ", updates:"সর্বশেষ আপডেট", top:"সবচেয়ে বেশি ডাউনলোড", list:"সব APK ও Tools", none:"কোনো অ্যাপ পাওয়া যায়নি।", ver:"ভার্সন", download:"ডাউনলোড করুন", history:"ডাউনলোড হিস্ট্রি", empty:"এখনো কিছু ডাউনলোড করেননি।", vh:"ভার্সন হিস্ট্রি", update:"আপডেট আছে", demo:"Demo Mode: এগুলো নমুনা অ্যাপ। config.js পূরণ করলে আসল অ্যাপ দেখাবে।", sha:"SHA-256 (ফাইল যাচাই)", acct:"ঐচ্ছিক অ্যাকাউন্ট", email:"ইমেইল", pass:"পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)", name:"নাম", join:"অ্যাকাউন্ট খুলুন", login:"লগইন", logout:"লগআউট", note:"অ্যাকাউন্ট খুললে আপনার নাম ও ইমেইল স্টোরের অ্যাডমিন দেখতে পাবেন।", fail:"লোড করা যায়নি। ইন্টারনেট সংযোগ দেখুন।", shots:"স্ক্রিনশট", admin:"Admin", count:"বার ডাউনলোড" },
  en: { dl:"Downloads", search:"Search apps…", all:"All", featured:"Featured", fresh:"New apps", updates:"Latest updates", top:"Most downloaded", list:"All APKs & tools", none:"No apps found.", ver:"Version", download:"Download", history:"Download history", empty:"Nothing downloaded yet.", vh:"Version history", update:"Update available", demo:"Demo Mode: these are sample apps. Fill in config.js to show real ones.", sha:"SHA-256 checksum", acct:"Optional account", email:"Email", pass:"Password (min 6 characters)", name:"Name", join:"Sign up", login:"Log in", logout:"Log out", note:"If you sign up, the store admin can see your name and email.", fail:"Could not load. Check your connection.", shots:"Screenshots", admin:"Admin", count:"downloads" }
};
let lang = store.get("lang", "bn"), cat = "", q = "", apps = [], counts = {}, fb, user;
const t = k => T[lang][k];

const demo = [
  ["a","MK 2FA","Security","Google Authenticator-এর মতো 6 সংখ্যার কোড তৈরির অ্যাপ।",true,5],
  ["b","MK Calculator","Tools","সহজ ও সুন্দর ক্যালকুলেটর।",false,3],
  ["c","Duplicate Finder","Tools","ডুপ্লিকেট ছবি, ভিডিও ও ডকুমেন্ট খুঁজে বের করুন।",false,12]
].map(([id,name,category,desc,featured,mb], i) => ({ id, name, category, desc, featured, shots: [], createdAt: 3 - i, updatedAt: 3 - i,
  versions: [{ version: "1.0", size: mb * 1048576, url: "", assetId: id, sha256: "" }] }));

const latest = a => a.versions?.[0] || {};
const seen = () => store.get("history", []);
const hasUpdate = a => { const h = seen().find(x => x.id === a.id); return h && h.version !== latest(a).version; };

const item = a => `<a class="card row" href="#/app/${esc(a.id)}">${icon(a)}<span class="grow"><b>${esc(a.name)}</b>${hasUpdate(a) ? `<span class="badge">${t("update")}</span>` : ""}
  <small>${esc(a.desc)}</small><small>v${esc(latest(a).version)} · ${size(latest(a).size || 0)} · ${esc(a.category)}</small></span></a>`;
const section = (title, list) => list.length ? `<h2>${title}</h2>${list.map(item).join("")}` : "";

function results() {
  const f = apps.filter(a => (!cat || a.category === cat) && (a.name + " " + a.desc).toLowerCase().includes(q.toLowerCase()));
  if (q || cat) return f.length ? section(t("list"), f) : `<p>${t("none")}</p>`;
  const by = fn => [...apps].sort((a, b) => fn(b) - fn(a)).slice(0, 3);
  return section(t("featured"), apps.filter(a => a.featured))
    + section(t("fresh"), by(a => a.createdAt))
    + section(t("updates"), by(a => a.updatedAt).filter(a => a.versions.length > 1))
    + section(t("top"), by(a => total(a, counts)).filter(a => total(a, counts)))
    + (section(t("list"), apps) || `<p>${t("none")}</p>`);
}

function home(view) {
  const cats = [...new Set(apps.map(a => a.category))];
  view.innerHTML = `${ready ? "" : `<p class="card">${t("demo")}</p>`}
    <input id="q" type="search" placeholder="${t("search")}" value="${esc(q)}">
    <div class="chips">${["", ...cats].map(c => `<button data-c="${esc(c)}" class="${c === cat ? "on" : ""}">${esc(c || t("all"))}</button>`).join("")}</div>
    <div id="out">${results()}</div>`;
  $("#q").oninput = e => { q = e.target.value; $("#out").innerHTML = results(); };
  $$(".chips button").forEach(b => b.onclick = () => { cat = b.dataset.c; home(view); });
}

function details(view, id) {
  const a = apps.find(x => x.id === id);
  if (!a) return void (view.innerHTML = `<p>${t("none")}</p>`);
  const v = latest(a);
  view.innerHTML = `<div class="card row">${icon(a)}<span class="grow"><b>${esc(a.name)}</b><small>${esc(a.category)}</small></span></div>
    <p>${t("ver")} ${esc(v.version)} · ${size(v.size || 0)} · ${total(a, counts)} ${t("count")}</p>
    <button data-v="0">${t("download")}</button>
    <p class="desc">${esc(a.desc)}</p>
    ${a.shots?.length ? `<h2>${t("shots")}</h2><div class="shots">${a.shots.map(s => `<img src="${safeUrl(s.url)}" alt="">`).join("")}</div>` : ""}
    ${v.sha256 ? `<h2>${t("sha")}</h2><p class="hash">${esc(v.sha256)}</p>` : ""}
    <h2>${t("vh")}</h2>${a.versions.map((x, i) => `<div class="card row"><span class="grow"><b>v${esc(x.version)}</b><small>${size(x.size || 0)}${x.date ? " · " + new Date(x.date).toLocaleDateString(lang) : ""}</small><small>${esc(x.notes)}</small></span><button class="ghost" data-v="${i}">${t("download")}</button></div>`).join("")}`;
  $$("[data-v]", view).forEach(b => b.onclick = () => {
    const x = a.versions[b.dataset.v];
    if (!safeUrl(x.url)) return toast(t("demo"));
    store.set("history", [{ id: a.id, name: a.name, version: x.version, at: Date.now() }, ...seen().filter(h => h.id !== a.id)].slice(0, 100));
    location.href = x.url;
  });
}

function downloads(view) {
  const h = seen();
  view.innerHTML = `<h2>${t("history")}</h2>${h.map(x => `<a class="card row" href="#/app/${esc(x.id)}"><span class="grow"><b>${esc(x.name)}</b><small>v${esc(x.version)} · ${new Date(x.at).toLocaleString(lang)}</small></span></a>`).join("") || `<p>${t("empty")}</p>`}
    ${fb ? `<h2>${t("acct")}</h2><div class="card">${user ? `<p>${esc(user.email)}</p><button class="ghost" id="out">${t("logout")}</button>` : `
    <p>${t("note")}</p><form id="f"><label>${t("name")}<input name="n" maxlength="60"></label><label>${t("email")}<input name="e" type="email" required></label><label>${t("pass")}<input name="p" type="password" minlength="6" required></label>
    <div class="actions"><button name="join">${t("join")}</button><button class="ghost" name="login">${t("login")}</button></div></form>`}</div>` : ""}
    <p><a href="admin.html">${t("admin")}</a></p>`;
  const f = $("#f");
  if (f) f.onsubmit = async e => {
    e.preventDefault();
    const { n, e: m, p } = Object.fromEntries(new FormData(f));
    try {
      if (e.submitter.name === "join") {
        const c = await fb.auth.createUserWithEmailAndPassword(fb.au, m, p);
        await fb.db.setDoc(fb.db.doc(fb.fs, "users", c.user.uid), { name: n, email: c.user.email, lastSeen: Date.now() });
      } else await fb.auth.signInWithEmailAndPassword(fb.au, m, p);
    } catch (x) { toast(x.code || x.message); }
  };
  if (user && $("#out")) $("#out").onclick = () => fb.auth.signOut(fb.au);
}

function render() {
  $("#nav-dl").textContent = t("dl");
  $("#lang").textContent = lang === "bn" ? "EN" : "বাং";
  document.documentElement.lang = lang;
  const view = $("#view"), [, page, id] = location.hash.split("/");
  if (page === "app") details(view, id); else if (page === "downloads") downloads(view); else home(view);
}

function theme(v) { document.documentElement.dataset.theme = v; store.set("theme", v); }
theme(store.get("theme", matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
$("#theme").onclick = () => theme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
$("#lang").onclick = () => { lang = lang === "bn" ? "en" : "bn"; store.set("lang", lang); render(); };
addEventListener("hashchange", () => { render(); scrollTo(0, 0); });

try {
  if (ready) {
    fb = await firebase();
    fb.auth.onAuthStateChanged(fb.au, u => { user = u; if (location.hash === "#/downloads") render(); });
    const snap = await fb.db.getDocs(fb.db.collection(fb.fs, "apps"));
    apps = snap.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => b.updatedAt - a.updatedAt);
  } else apps = demo;
  render();
  counts = await downloadCounts();
  if (Object.keys(counts).length && document.activeElement?.id !== "q") render();
} catch (e) { console.error(e); $("#view").textContent = t("fail"); }
