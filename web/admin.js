import { $, $$, esc, size, store, toast, icon, total, ready, firebase, downloadCounts } from "./common.js";
import { config } from "./config.js";

document.documentElement.dataset.theme = store.get("theme", "light");
const view = $("#view");
const CATS = ["Tools", "Security", "Games", "Education", "Media", "Social", "Other"];
let fb, apps = [], counts = {}, idle;

const err = e => {
  console.error(e);
  toast({ "auth/invalid-credential": "ইমেইল বা পাসওয়ার্ড ভুল।", "auth/invalid-verification-code": "৬ সংখ্যার কোডটি ভুল।",
    "auth/too-many-requests": "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার করুন।", "permission-denied": "অনুমতি নেই। Admin UID ও 2FA যাচাই করুন।" }[e.code] || e.message);
};
const submit = (form, fn) => form.onsubmit = async e => {
  e.preventDefault();
  const b = $("button:not([type=button])", form); b.disabled = true;
  try { await fn(Object.fromEntries(new FormData(form))); } catch (x) { err(x); }
  b.disabled = false;
};
const codeInput = `<label>Google Authenticator কোড<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>`;

function loginForm() {
  $("#logout").hidden = true;
  view.innerHTML = `<form class="card"><h2>Admin Login</h2>
    <label>ইমেইল<input name="email" type="email" required></label>
    <label>পাসওয়ার্ড<input name="password" type="password" required></label><button>পরের ধাপ</button></form>`;
  submit($("form"), async ({ email, password }) => {
    try {
      const { user } = await fb.auth.signInWithEmailAndPassword(fb.au, email, password);
      await enroll(user);
    } catch (e) {
      if (e.code !== "auth/multi-factor-auth-required") throw e;
      askCode(fb.auth.getMultiFactorResolver(fb.au, e));
    }
  });
}

function askCode(resolver) {
  view.innerHTML = `<form class="card"><h2>২য় ধাপ</h2>${codeInput}<button>প্রবেশ করুন</button></form>`;
  submit($("form"), async ({ code }) => {
    const hint = resolver.hints.find(h => h.factorId === fb.auth.TotpMultiFactorGenerator.FACTOR_ID);
    await resolver.resolveSignIn(fb.auth.TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code));
    await panel();
  });
}

// প্রথমবার: Google Authenticator যুক্ত করা
async function enroll(user) {
  const { multiFactor, TotpMultiFactorGenerator: G } = fb.auth;
  if (multiFactor(user).enrolledFactors.length) return panel();
  if (!user.emailVerified) {
    await fb.auth.sendEmailVerification(user);
    await fb.auth.signOut(fb.au);
    view.innerHTML = `<p class="card">আপনার ইমেইলে একটি যাচাই লিংক পাঠানো হয়েছে। লিংকে চাপ দিয়ে আবার লগইন করুন।</p><button onclick="location.reload()">আবার লগইন</button>`;
    return;
  }
  const secret = await G.generateSecret(await multiFactor(user).getSession());
  const uri = secret.generateQrCodeUrl(user.email, "MK APK Store");
  const qr = window.qrcode(0, "M"); qr.addData(uri); qr.make();
  view.innerHTML = `<form class="card"><h2>Google Authenticator যুক্ত করুন</h2>
    <p>এই ফোনেই থাকলে <a href="${esc(uri)}">এখানে চাপুন</a>, অথবা Authenticator অ্যাপে "setup key" দিয়ে নিচের কীটি লিখুন:</p>
    <p class="hash">${esc(secret.secretKey)}</p><div style="background:#fff;display:inline-block;padding:8px">${qr.createSvgTag(4, 0)}</div>
    <p>কীটি কাউকে দেখাবেন না।</p>${codeInput}<button>চালু করুন</button></form>`;
  submit($("form"), async ({ code }) => {
    await multiFactor(user).enroll(G.assertionForEnrollment(secret, code), "Authenticator");
    await fb.auth.signOut(fb.au);
    toast("2FA চালু হয়েছে। এবার আবার লগইন করুন।"); loginForm();
  });
}

async function api(path, options = {}) {
  const token = await fb.au.currentUser.getIdToken();
  const r = await fetch(config.workerUrl.replace(/\/$/, "") + path, { ...options, headers: { Authorization: "Bearer " + token, ...options.headers } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || "Server error " + r.status);
  return body;
}

function upload(releaseId, file, name, onProgress) {
  return fb.au.currentUser.getIdToken().then(token => new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open("PUT", `${config.workerUrl.replace(/\/$/, "")}/asset?releaseId=${releaseId}&name=${encodeURIComponent(name)}`);
    x.setRequestHeader("Authorization", "Bearer " + token);
    x.setRequestHeader("Content-Type", file.type || "application/vnd.android.package-archive");
    x.upload.onprogress = e => onProgress(e.loaded / e.total);
    x.onload = () => { let b = {}; try { b = JSON.parse(x.responseText); } catch {} x.status < 300 ? ok(b) : no(new Error(b.error || "Upload failed " + x.status)); };
    x.onerror = () => no(new Error("আপলোড করা যায়নি। ইন্টারনেট ও workerUrl দেখুন।"));
    x.send(file);
  }));
}

const sha256 = async file => [...new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()))].map(b => b.toString(16).padStart(2, "0")).join("");

async function panel() {
  const token = await fb.au.currentUser.getIdTokenResult();
  if (token.signInSecondFactor !== "totp") { await fb.auth.signOut(fb.au); return loginForm(); }
  $("#logout").hidden = false;
  const [a, u] = await Promise.all(["apps", "users"].map(c => fb.db.getDocs(fb.db.collection(fb.fs, c))));
  apps = a.docs.map(d => ({ ...d.data(), id: d.id })).sort((x, y) => y.updatedAt - x.updatedAt);
  counts = await downloadCounts(true);
  view.innerHTML = `<div class="stats"><div class="card"><b>${apps.length}</b>অ্যাপ</div><div class="card"><b>${apps.reduce((n, x) => n + total(x, counts), 0)}</b>ডাউনলোড</div><div class="card"><b>${u.size}</b>ব্যবহারকারী</div></div>
    <button id="new">+ নতুন APK</button>
    <h2>অ্যাপ ও Download Stats</h2>${apps.map(x => `<div class="card"><div class="row">${icon(x)}<span class="grow"><b>${esc(x.name)}</b><small>v${esc(x.versions[0]?.version)} · ${total(x, counts)} বার ডাউনলোড</small></span></div>
      <div class="actions"><button data-a="update" data-id="${x.id}">নতুন ভার্সন</button><button class="ghost" data-a="edit" data-id="${x.id}">Edit</button><button class="danger" data-a="del" data-id="${x.id}">Delete</button></div></div>`).join("") || "<p>এখনো কোনো অ্যাপ নেই।</p>"}
    <h2>ব্যবহারকারী</h2>${u.docs.map(d => { const x = d.data(); return `<div class="card row"><span class="grow"><b>${esc(x.name || "—")}</b><small>${esc(x.email)}</small><small>${new Date(x.lastSeen).toLocaleDateString("bn")}</small></span><button class="danger" data-user="${d.id}">মুছুন</button></div>`; }).join("") || "<p>কেউ অ্যাকাউন্ট খোলেননি।</p>"}`;
  $("#new").onclick = () => editor(null, "new");
  $$("[data-a]").forEach(b => b.onclick = () => {
    const app = apps.find(x => x.id === b.dataset.id);
    b.dataset.a === "del" ? remove(app).catch(err) : editor(app, b.dataset.a);
  });
  $$("[data-user]").forEach(b => b.onclick = async () => {
    if (!confirm("ব্যবহারকারীর তথ্য মুছবেন?")) return;
    try { await fb.db.deleteDoc(fb.db.doc(fb.fs, "users", b.dataset.user)); await panel(); } catch (e) { err(e); }
  });
}

async function remove(app) {
  if (!confirm(`"${app.name}" ও তার সব ভার্সন স্থায়ীভাবে মুছবেন?`)) return;
  await api("/release/" + app.releaseId, { method: "DELETE" });
  await fb.db.deleteDoc(fb.db.doc(fb.fs, "apps", app.id));
  toast("মুছে ফেলা হয়েছে।"); await panel();
}

function editor(app, mode) {
  const info = mode !== "update", file = mode !== "edit";
  view.innerHTML = `<form class="card"><h2>${mode === "new" ? "নতুন APK আপলোড" : mode === "edit" ? "তথ্য পরিবর্তন" : "নতুন ভার্সন: " + esc(app.name)}</h2>
    ${file ? `<label>APK ফাইল (সর্বোচ্চ ১০০ MB)<input type="file" name="apk" accept=".apk" required></label>
      <label>Version<input name="version" placeholder="1.0" maxlength="30" required></label><label>এই ভার্সনে কী নতুন<textarea name="notes" rows="2"></textarea></label>` : ""}
    ${info ? `<label>App Name<input name="name" maxlength="60" value="${esc(app?.name)}" required></label>
      <label>Description<textarea name="desc" rows="4" required>${esc(app?.desc)}</textarea></label>
      <label>Category<select name="category">${CATS.map(c => `<option ${c === app?.category ? "selected" : ""}>${c}</option>`).join("")}</select></label>
      <label>App Icon<input type="file" name="icon" accept="image/*"></label>
      <label>Screenshot (একাধিক নেওয়া যাবে; নতুন দিলে পুরনোগুলো বদলে যাবে)<input type="file" name="shots" accept="image/*" multiple></label>
      <label><input type="checkbox" name="featured" ${app?.featured ? "checked" : ""}>Featured অ্যাপ</label>` : ""}
    <progress max="1" value="0" hidden></progress>
    <div class="actions"><button>${file ? "Upload" : "Save"}</button><button type="button" class="ghost" id="back">বাতিল</button></div></form>`;
  $("#back").onclick = () => panel().catch(err);
  const form = $("form"), bar = $("progress");
  submit(form, async d => {
    const apk = file ? form.apk.files[0] : null;
    if (apk && !/\.apk$/i.test(apk.name)) throw new Error("শুধু .apk ফাইল দিন।");
    if (apk && apk.size > 100e6) throw new Error("ফাইলটি ১০০ MB-এর বড়।");
    if (mode === "update" && app.versions.some(v => v.version === d.version.trim())) throw new Error("এই ভার্সন নম্বর আগেই আছে।");
    const ref = app ? fb.db.doc(fb.fs, "apps", app.id) : fb.db.doc(fb.db.collection(fb.fs, "apps"));
    const releaseId = app?.releaseId ?? (await api("/release", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ appId: ref.id, name: d.name }) })).id;
    const made = [], old = [];
    const send = async (f, label) => {
      bar.hidden = false;
      const r = await upload(releaseId, f, `${Date.now()}-${label}`, p => bar.value = p);
      made.push(r.id); return r;
    };
    try {
      const data = app ? { ...app } : { releaseId, versions: [], shots: [], icon: "", createdAt: Date.now() };
      delete data.id;
      if (info) {
        Object.assign(data, { name: d.name.trim(), desc: d.desc.trim(), category: d.category, featured: !!d.featured });
        const ic = form.icon.files[0], shots = [...form.shots.files];
        if (ic) { const r = await send(ic, "icon-" + ic.name); if (data.iconId) old.push(data.iconId); data.icon = r.url; data.iconId = r.id; }
        if (shots.length) {
          old.push(...data.shots.map(s => s.id));
          data.shots = [];
          for (const s of shots) { const r = await send(s, "shot-" + s.name); data.shots.push({ id: r.id, url: r.url }); }
        }
      }
      if (apk) {
        const hash = await sha256(apk);
        const r = await send(apk, apk.name);
        data.versions = [{ version: d.version.trim(), notes: d.notes.trim(), url: r.url, assetId: r.id, size: apk.size, sha256: hash, date: Date.now() }, ...data.versions];
        data.updatedAt = Date.now();
      }
      await fb.db.setDoc(ref, data);
    } catch (e) {
      // অর্ধেক আপলোড হলে পরিষ্কার করা
      if (!app) await api("/release/" + releaseId, { method: "DELETE" }).catch(() => {});
      else for (const id of made) await api("/asset/" + id, { method: "DELETE" }).catch(() => {});
      throw e;
    }
    for (const id of old) await api("/asset/" + id, { method: "DELETE" }).catch(() => {});
    toast("প্রকাশিত হয়েছে।"); await panel();
  });
}

if (!ready || !config.workerUrl) {
  view.innerHTML = `<p class="card">Admin Panel চালু করতে আগে <b>config.js</b> পূরণ করুন (README দেখুন)।</p>`;
} else {
  fb = await firebase();
  await fb.auth.setPersistence(fb.au, fb.auth.inMemoryPersistence); // পেজ বন্ধ করলেই লগআউট
  $("#logout").onclick = () => fb.auth.signOut(fb.au).then(loginForm);
  const touch = () => { clearTimeout(idle); idle = setTimeout(() => fb.au.currentUser && fb.auth.signOut(fb.au).then(loginForm), 15 * 60000); };
  ["click", "input"].forEach(e => addEventListener(e, touch));
  loginForm();
}
