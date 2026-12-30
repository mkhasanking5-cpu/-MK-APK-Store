# MK APK Store — সেটআপ গাইড

## কোন ফোল্ডারে কী
| ফোল্ডার / ফাইল | কাজ |
|---|---|
| `web/` | User Panel ও Admin Panel (GitHub Pages) |
| `worker/worker.js` | আপলোড ও ডিলিটের সার্ভার (Cloudflare Worker) |
| `firestore.rules` | কে কী পড়তে/লিখতে পারবে |
| `android/` | ওয়েবসাইটটিকে APK বানানোর প্রজেক্ট |
| `.github/workflows/` | ওয়েবসাইট প্রকাশ ও APK বিল্ড |

## ১. GitHub
1. একটি **Public** repo খুলুন (যেমন `mk-apk-store`) এবং এই ফোল্ডারের সব ফাইল আপলোড করুন। `.github` ফোল্ডার যেন বাদ না পড়ে।
2. Settings → Pages → Source: **GitHub Actions**।
3. নিজের প্রোফাইল Settings → Developer settings → **Fine-grained token** বানান। শুধু এই repo, Permission: **Contents = Read and write**। টোকেনটি শুধু ধাপ ৩-এ বসাবেন।

## ২. Firebase
1. console.firebase.google.com-এ প্রজেক্ট খুলুন।
2. Authentication → Sign-in method → **Email/Password** চালু করুন।
3. Authentication → Settings থেকে **Identity Platform-এ Upgrade** করুন (TOTP 2FA-র জন্য লাগে)।
4. Authentication → Users → **Add user**: আপনার Admin ইমেইল ও শক্ত পাসওয়ার্ড দিন। তার **User UID** কপি করুন।
5. Firestore Database তৈরি করুন। Rules ট্যাবে `firestore.rules` বসিয়ে `PUT_ADMIN_UID_HERE`-এর জায়গায় UID দিন → Publish।
6. Project settings → Web app যোগ করুন। `apiKey`, `authDomain`, `projectId`, `appId` → `web/config.js`-এ বসান।
7. Authentication → Settings → Authorized domains-এ `আপনার-নাম.github.io` যোগ করুন।
8. **TOTP চালু করুন** (Console-এ বোতাম নেই)। console.cloud.google.com-এ উপরের `>_` (Cloud Shell) খুলে, `PROJECT_ID` বদলে চালান:

```bash
curl -X PATCH "https://identitytoolkit.googleapis.com/admin/v2/projects/PROJECT_ID/config?updateMask=mfa" \
  -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  -H "X-Goog-User-Project: PROJECT_ID" \
  -H "Content-Type: application/json" \
  -d '{"mfa":{"providerConfigs":[{"state":"ENABLED","totpProviderConfig":{"adjacentIntervals":1}}]}}'
```

## ৩. Cloudflare Worker
1. dash.cloudflare.com → Workers & Pages → Create Worker (যেমন `mk-apk-store`)।
2. Edit code → `worker/worker.js`-এর সব লেখা বসিয়ে Deploy।
3. Settings → Variables and Secrets:

| নাম | মান |
|---|---|
| `PROJECT_ID` | Firebase project ID |
| `ADMIN_UID` | ধাপ ২.৪-এর UID |
| `GH_OWNER` | GitHub ইউজারনেম |
| `GH_REPO` | repo-র নাম |
| `ALLOWED_ORIGIN` | `https://আপনার-নাম.github.io` (শেষে `/` বা repo-র নাম নয়) |
| `GH_TOKEN` | টোকেন — অবশ্যই **Secret** হিসেবে |

4. Worker-এর URL এবং GitHub owner/repo → `web/config.js`-এ বসান।

## ৪. প্রথম লগইন
1. `https://আপনার-নাম.github.io/mk-apk-store/admin.html` খুলুন।
2. ইমেইল-পাসওয়ার্ড দিন → ইমেইলের যাচাই লিংকে চাপুন → আবার লগইন।
3. Setup key Google Authenticator-এ যোগ করে কোড দিন।
4. এরপর থেকে ইমেইল + পাসওয়ার্ড + ৬ সংখ্যার কোড লাগবে।

**সেটআপ শেষ হওয়া মাত্রই এটি করুন।** 2FA যুক্ত করার আগে পর্যন্ত Admin অ্যাকাউন্ট শুধু পাসওয়ার্ডে সুরক্ষিত।

**ফোন হারালে:** Firebase → Users থেকে Admin ইউজার মুছে নতুন বানান, নতুন UID Rules ও Worker-এ বসান।

## ৫. MK APK Store-এর APK বানানো
1. repo → Settings → Secrets and variables → Actions → **Variables**: `SITE_URL` = `https://আপনার-নাম.github.io/mk-apk-store/`
2. Actions → **Build APK** → Run workflow → শেষে artifact ডাউনলোড করুন।

### স্থায়ী সাইনিং কী (মানুষকে APK দেওয়ার আগে করুন)
এটি ছাড়া debug APK হয়, পরের বিল্ডটি আগেরটির ওপর ইনস্টল হবে না। Cloud Shell-এ:
```bash
keytool -genkeypair -keystore release.jks -alias mkstore -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 release.jks
```
repo **Secrets**-এ দিন: `KEYSTORE_BASE64` (দ্বিতীয় কমান্ডের আউটপুট) ও `KEYSTORE_PASSWORD`। `release.jks` ও পাসওয়ার্ড নিরাপদে রাখুন, repo-তে আপলোড করবেন না।

## জেনে রাখুন
- প্রতি ফাইল সর্বোচ্চ ১০০ MB (Cloudflare ফ্রি প্ল্যান)।
- APK, আইকন ও স্ক্রিনশট GitHub Releases-এ থাকে, তাই সবই Public।
- ডাউনলোড সংখ্যা GitHub থেকে আসে, কয়েক মিনিট দেরিতে বদলাতে পারে।
- "আপডেট আছে" লেখাটি অ্যাপের ভেতরে দেখায়; push notification নেই।
- ব্যবহারকারী "মুছুন" করলে তার তথ্য মোছে, লগইন অ্যাকাউন্ট থাকে (Firebase Console থেকে মোছা যায়)।
