# Job Application Tracker

A private, cloud-synced job search tracker with per-user login, weekly charts,
a response funnel, follow-up reminders, and CSV/JSON export.

Built with vanilla JavaScript + Firebase (Auth, Firestore, Hosting).

**Live demo:** https://job-tracker-thulasizwe.web.app

<img width="627" height="521" alt="{EFAB8C1F-117B-4A85-86D3-094340173C6B}" src="https://github.com/user-attachments/assets/8d571993-cf7f-41b2-b53a-a91d0eef424d" />

<img width="1437" height="943" alt="image" src="https://github.com/user-attachments/assets/a6275b71-6d45-4eaa-93a1-90c3c1395763" />

<img width="1522" height="817" alt="image" src="https://github.com/user-attachments/assets/dcd181f5-286b-470a-b4f3-e135346d7e5b" />


<img width="1375" height="570" alt="image" src="https://github.com/user-attachments/assets/56573578-c4b9-420f-8455-4d3a426727fd" />


---

## Features

- 🔐 **Email/password login** — every account is fully isolated (Firestore rules enforce this)
- ☁️ **Cloud sync** — applications sync in real time across devices
- 📊 **Dashboard** — headline stats, weekly application chart, response funnel, source reply rates
- 🎯 **Goals** — weekly application target, monthly interview target, follow-up reminder days
- 🔔 **Reminders** — stale applications need follow-ups, streak tracking, milestones
- 📝 **Quick add** — `Company, Role` one-liner
- 💾 **Export / import** — CSV or JSON backup
- 🌗 **Dark mode** — automatic via `prefers-color-scheme`
- 📱 **Responsive** — works on mobile with safe-area inset support

---

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | Vanilla HTML/CSS/JS (ES modules, no bundler) |
| Auth | Firebase Auth (email/password) |
| Database | Cloud Firestore |
| Hosting | Firebase Hosting (free Spark plan) |
| Styling | CSS custom properties, system fonts |

No build step. No `node_modules`. The Firebase SDK is loaded from the
official CDN.

---

## Project structure

```
job-tracker/
├── public/
│   ├── index.html              # Single page, two views (auth + app)
│   ├── favicon.svg
│   ├── css/
│   │   └── styles.css          # Ledger-style design system
│   └── js/
│       ├── config.js           # 🔒 GITIGNORED — your Firebase config
│       ├── config.example.js   # 📋 template to copy
│       ├── auth.js             # Login / register / password reset
│       ├── db.js               # Firestore read/write layer
│       ├── ui.js               # DOM helpers, CSV, dates, toast
│       └── app.js              # Dashboard, forms, charts, routing
├── firestore.rules             # Per-user security rules
├── firestore.indexes.json
├── firebase.json               # 🔒 GITIGNORED
├── .firebaserc                 # 🔒 GITIGNORED
└── .gitignore
```

🔒 = kept out of git; copy from the matching `.example` file after cloning.

---

## Setup from scratch

### 1. Prerequisites

- [Node.js](https://nodejs.org) v18 or newer
- A Google account
- [Firebase CLI](https://firebase.google.com/docs/cli):
  ```bash
  npm install -g firebase-tools
  ```

### 2. Clone this repo

```bash
git clone https://github.com/<your-username>/job-tracker.git
cd job-tracker
```

### 3. Create a Firebase project

1. Go to https://console.firebase.google.com and click **Add project**
2. Name it (e.g. `job-tracker-yourname`), accept defaults, click **Create**
3. Wait for provisioning to finish

### 4. Enable Authentication

1. In the left sidebar, click **Build → Authentication**
2. Click **Get started**
3. Under **Sign-in method**, click **Email/Password**, toggle **Enable**, click **Save**

### 5. Create the Firestore database

1. **Build → Firestore Database → Create database**
2. Choose **Production mode** (rules are deployed separately below)
3. Pick a region close to you (e.g. `eur3`, `us-central1`, `africa-south1`)
4. Click **Create**

### 6. Register a web app and copy the config

1. Click the ⚙️ gear next to **Project Overview** → **Project settings**
2. Scroll to **Your apps**, click the `</>` web icon
3. Nickname it `web`, **skip** "Firebase Hosting" checkbox, click **Register app**
4. Copy the `firebaseConfig` object shown
5. In your local repo, copy the template and paste your values:
   ```bash
   cp public/js/config.example.js public/js/config.js
   ```
   Open `public/js/config.js` and replace the placeholder values with yours.

### 7. Set up the CLI (once)

```bash
firebase login           # opens browser, sign in with your Google account
firebase use --add       # pick your project, name the alias "default"
```

This creates `.firebaserc` locally with your project ID.

If you don't already have `firebase.json`, create it from the template:

```bash
cp firebase.example.json firebase.json
```

### 8. Deploy security rules

**This step is critical** — without it, Firestore rejects every read and write.

```bash
firebase deploy --only firestore:rules
```

Expected output ends with:

```
✔  Deploy complete!
```

Verify by going to **Firestore → Rules** in the console. You should see the per-user rule (see [Security](#security) below).

### 9. Test locally

```bash
firebase emulators:start --only hosting
```

Open the URL it prints (usually `http://localhost:5000`).

- Click **Create account** → register with any email/password
- Add an application → refresh → it persists (synced to Firestore)
- Open in a different browser → sign in with the same email → same data
- Register a second account → you see an empty tracker (isolation works)

> ⚠️ **Do not open `public/index.html` directly via `file://`.** ES modules and
> Firebase require an `http://` or `https://` origin. Use the emulator or
> `npx serve public`.

### 10. Deploy to production

```bash
firebase deploy
```

Your app is live at `https://<your-project-id>.web.app`.

The first deploy also needs the hosting domain authorized for Auth:
- **Authentication → Settings → Authorized domains**
- `<your-project-id>.web.app` and `localhost` should appear automatically;
  if not, add them.

---

## Security

### Firestore rules

The rules in `firestore.rules` enforce strict per-user isolation:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/{document=**} {
      allow read, write: if request.auth != null
                         && request.auth.uid == userId;
    }
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

In plain English: **a signed-in user can only read and write their own
subcollection** (`users/{uid}/...`). Every other document in the database
is denied. Nobody — not even another legitimate user of the same app — can
read your applications.

### What about the API key in `config.js`?

Firebase web API keys are **not secrets** in the traditional sense. They
identify your project, not a user, and they don't grant access by themselves.
Access is controlled entirely by Firestore rules. That said, keeping
`config.js` out of git is still good practice — it avoids clutter in commits,
makes it easy to swap projects, and prevents accidentally committing any
other keys you might add later.

### Data model

```
users/{uid}/applications/{appId}
  company: string
  role: string
  source: "LinkedIn" | "Company site" | "Referral" | "Recruiter" | "Job board" | "Other"
  status: "saved" | "applied" | "screen" | "interview" | "offer" | "rejected" | "withdrawn"
  appliedOn: "YYYY-MM-DD"
  lastFollowUp: "YYYY-MM-DD" | ""
  link: "https://..." | ""
  notes: string
  updatedAt: ISO timestamp
  history: [{ s: status, d: "YYYY-MM-DD" }, ...]

users/{uid}/meta/settings
  weeklyApps: number
  monthlyInterviews: number
  followDays: number
```

---

## Customization

### Change the goal defaults for new users

Edit `DEFAULT_SETTINGS` in `public/js/config.js`:

```javascript
export const DEFAULT_SETTINGS = {
  weeklyApps: 10,
  monthlyInterviews: 3,
  followDays: 7
};
```

### Change colors

All colors are CSS custom properties at the top of `public/css/styles.css`:

```css
:root {
  --bg: #F1F3F2;
  --accent: #2438C8;
  --good: #13794A;
  /* ... */
}
```

The dark-mode palette is defined in the `@media (prefers-color-scheme: dark)`
block.

### Add a new application source

Edit the `SOURCES` array in `public/js/app.js`:

```javascript
const SOURCES = ["LinkedIn","Company site","Referral","Recruiter","Job board","Other"];
```

### Add a new status

Edit the `STATUSES` array in `public/js/app.js` and add a matching pill style
in `styles.css` if you want it visually distinct.

---

## Troubleshooting

### Stuck on "Loading your data…" or "Sync problem"

99% of the time this is **Firestore rules not deployed**:

```bash
firebase deploy --only firestore:rules
```

### `auth/configuration-not-found` on register

Email/password sign-in isn't enabled. Go to
**Authentication → Sign-in method → Email/Password → Enable**.

### `auth/unauthorized-domain`

Your hosting domain isn't authorized. Go to
**Authentication → Settings → Authorized domains** and add it.

### Both password fields visible on the login screen

Your `styles.css` is missing the `[hidden]` override. Make sure this line
exists near the top:

```css
[hidden] { display: none !important; }
```

### `Failed to resolve module specifier "firebase/app"`

Your `config.js` has an npm-style `import` line — that style only works with
a bundler. Use the CDN URLs shown in `config.example.js` instead.

### "Your database is ready to go" but nothing saves

Rules again. Deploy them (see above) and hard-refresh.

---

## License

MIT — see [LICENSE](LICENSE).

---

## Credits

Design language: "working ledger" — a headline row of figures followed by
plain ruled sections. Fonts: [Bricolage Grotesque](https://fonts.google.com/specimen/Bricolage+Grotesque),
[IBM Plex Sans](https://fonts.google.com/specimen/IBM+Plex+Sans),
[IBM Plex Mono](https://fonts.google.com/specimen/IBM+Plex+Mono).
