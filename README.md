# Świąteczne Losowanie 🎄

A small family Secret Santa web app. Every family member writes down **2 gift wishes** and
draws **2 other family members** to buy for. Because each person has two "Santas", a Santa
can **reserve** the gift they will buy so the other one doesn't buy the same thing.

- UI in Polish, mobile first, no build step (plain HTML/CSS/JS modules)
- Backend: Firebase free **Spark** plan only — Hosting, Firestore, Anonymous Auth. No Cloud Functions.

![Screens](docs/screenshots/overview.png)

## How it works

1. **Organiser** opens the site, creates an event and gets a private *organiser link*.
2. In the panel they add every family member (themselves too) and send each one a personal link
   (share sheet on phones, copy otherwise).
3. Each **member** opens their link and fills in 2 wishes. Each one is either a specific gift
   (name + optional details/shop link) or a **surprise** ("Niespodzianka") with an optional hint
   for the Santa. The panel shows live who is done.
4. When everyone is ready the organiser starts the **draw**. Wishes and the member list are then locked.
5. The same personal links now show the 2 drawn people and their wishes. Tapping
   "Kupię ten prezent" reserves a gift; the other Santa sees it as taken in real time.
   The recipient never sees who drew them or what is reserved.

The organiser can change the gift budget at any time (everyone sees the new amount immediately)
and can undo the draw ("Cofnij losowanie") and run it again if something went wrong.

## Setup

The repo is wired to the Firebase project `swiateczne-losowanie-app`
(see [`public/firebase-config.js`](public/firebase-config.js) and `.firebaserc`).
One-time steps in the [Firebase console](https://console.firebase.google.com):

1. **Build → Firestore Database → Create database** (production mode, any region).
2. **Build → Authentication → Sign-in method → Anonymous → Enable.**

Then deploy the site and the security rules:

```bash
npm install
```

```bash
npx firebase login
```

```bash
npm run deploy
```

The app is then live at <https://swiateczne-losowanie-app.web.app>.

### Automatic deploys

Every push to `main` runs the tests and, if they pass, deploys the site and the security rules
([`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)). Pull requests only run the tests.
The workflow needs one repository secret, set up once:

1. In the [Google Cloud console](https://console.cloud.google.com/iam-admin/serviceaccounts?project=swiateczne-losowanie-app)
   create a service account (e.g. `github-deploy`) with the roles **Firebase Hosting Admin**,
   **Firebase Rules Admin**, **Service Account User**, **API Keys Viewer** and
   **Service Usage Consumer** (`roles/serviceusage.serviceUsageConsumer` – the CLI needs it to check
   that the Firestore and Hosting APIs are enabled; without it the deploy fails with HTTP 403).
2. Open the new account → **Keys → Add key → Create new key → JSON**. A `.json` file downloads.
3. In the GitHub repo: **Settings → Environments → `prod` → Environment secrets → Add secret**,
   name `FIREBASE_SERVICE_ACCOUNT`, value = the whole contents of that file. Then delete the file.
   (A *secret*, not a variable – variables are stored unencrypted.)

A deploy can also be started by hand from the repo's **Actions** tab ("Run workflow").

To use a different Firebase project, replace the config object in `public/firebase-config.js`
and the project ID in `.firebaserc`.

## Local development

```bash
npm run dev
```

Starts the Firebase emulators (Hosting on <http://localhost:5000>, Firestore, Auth; needs Java 21+).
On `localhost` the app always talks to the emulators, never to the real project, so local
experiments and tests cannot touch family data.

## Tests

```bash
npm test
```

Runs the draw-algorithm unit tests and the Firestore security-rules tests (emulator).

```bash
npm run test:e2e
```

Drives the whole flow in a real browser at phone size (needs `npm i -D playwright` and
`npx playwright install chromium`).

## Project layout

| Path | What |
| --- | --- |
| `public/index.html`, `styles.css` | Page shell and styling |
| `public/app.js` | The three views: home, organiser panel, member page |
| `public/draw.js` | Draw algorithm and token generation (pure, unit tested) |
| `public/firebase.js` | Firebase SDK imports (CDN, version pinned here) and init |
| `public/firebase-config.js` | Firebase project config |
| `firestore.rules` | Security rules |
| `tests/` | Unit, rules and end-to-end tests |

## Data and security model

No passwords: the links are the keys. Everyone is signed in anonymously, documents can only be
fetched by their exact ID, and the IDs are long random tokens taken from the link.

```
events/{eventId}                       name, budget, status, adminHash (SHA-256 of organiser token)
events/{eventId}/admins/{uid}          created by presenting the organiser token; grants admin rights
events/{eventId}/members/{memberToken} name, wishes[2], recipients[2] (gift-list IDs after the draw)
events/{eventId}/giftlists/{listId}    recipient name, wishes, claims – ID known only to their 2 Santas
```

The rules enforce that only the organiser can manage members and run the draw, that a member can
change nothing but their own wishes (and only before the draw), and that a Santa can change only
the `claims` field of a gift list.

Things to be aware of:

- **Anyone holding a link is that person.** Send personal links privately, not in the family group chat.
- **The draw runs in the organiser's browser** (the free plan has no server code). The panel hides
  the result, but a technically determined organiser could read it from the database.
- Anyone who finds the site can create their own event. Events are isolated from each other; if
  you want to stop strangers entirely, enable Firebase App Check.
- Old events are not deleted automatically — remove them in the Firestore console after Christmas.
- A family of 30 uses a few hundred reads/writes in total, far below the free daily quotas.
