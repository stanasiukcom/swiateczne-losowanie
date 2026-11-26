# Christmas Gift Draw · Świąteczne Losowanie 🎄

[![Test and deploy](https://github.com/stanasiukcom/swiateczne-losowanie/actions/workflows/deploy.yml/badge.svg)](https://github.com/stanasiukcom/swiateczne-losowanie/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

A small, free and open-source family Secret Santa web app. Everyone writes down their gift wishes
(or asks for a surprise), draws the family members they'll buy for, and **reserves** the gift they
are going to buy so that nobody else buys the same thing.

- Mobile first, in **English and Polish** (switchable; picked from the browser by default)
- No sign-ups: everyone gets a private link
- No build step: plain HTML, CSS and JavaScript modules
- Runs entirely on the Firebase free **Spark** plan: Hosting, Firestore and Anonymous Auth. No Cloud Functions.

**Try it:** <https://swiateczne-losowanie-app.web.app>

![Christmas Gift Draw](docs/images/promo-en.png)

## How it works

1. The **organiser** opens the site and creates an event, choosing the **number of gifts per person**
   (1–5) and an optional budget. They get a private *organiser link*.
2. In the panel they add every family member, themselves included, and send each one a personal
   link (the phone's share sheet, or copy).
3. Each **member** opens their link and fills in their wishes. Each wish is either a specific gift
   (name plus optional details or a shop link) or a **surprise** with an optional hint for Santa.
   The panel shows live who is done.
4. When everyone is ready, the organiser starts the **draw**. With *N* gifts per person, everyone
   draws *N* different people and is drawn by *N* different Santas. Wishes and the member list are
   then locked.
5. The same personal links now show the drawn people and their wishes. Tapping
   "I'll buy this gift" reserves a gift, and the other Santas see it as taken in real time.
   The recipient never sees who drew them or what is reserved.

The organiser can change the budget at any time and the number of gifts until the draw (people
who have already written fewer wishes are asked to add the missing ones). They can also undo the
draw and run it again if something went wrong.

![Screens](docs/images/overview-en.png)

## Run your own copy

1. Create a project in the [Firebase console](https://console.firebase.google.com) (the free Spark plan is enough).
2. **Build → Firestore Database → Create database** (production mode, any region).
3. **Build → Authentication → Sign-in method → Anonymous → Enable.**
4. **Project settings → Your apps → Web app (`</>`)**: register an app and paste its config object
   into [`public/firebase-config.js`](public/firebase-config.js). These values are not secret; the
   security rules protect the data.
5. Put your project ID in [`.firebaserc`](.firebaserc), then deploy:

```bash
npm install
```

```bash
npx firebase login
```

```bash
npm run deploy
```

The app is then live at `https://<your-project-id>.web.app`.

### Automatic deploys (optional)

[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) runs the tests on every push and pull
request. In the upstream repository it also deploys every push to `main`; in a fork, change the
repository name in the deploy job's `if:` line. The deploy needs a service-account key stored as
the secret `FIREBASE_SERVICE_ACCOUNT` in a GitHub environment named `prod`:

1. In the Google Cloud console (**IAM & Admin → Service accounts**) create a service account with
   the roles **Firebase Hosting Admin**, **Firebase Rules Admin**, **Service Account User**,
   **API Keys Viewer** and **Service Usage Consumer** (`roles/serviceusage.serviceUsageConsumer`;
   the CLI needs it to check that the Firestore and Hosting APIs are enabled, and fails with
   HTTP 403 without it).
2. Open the account → **Keys → Add key → Create new key → JSON**. A `.json` file downloads.
3. In GitHub: **Settings → Environments → New environment `prod` → Add environment secret**, name
   `FIREBASE_SERVICE_ACCOUNT`, value = the whole file. Then delete the file. Use a *secret*, not a
   *variable*: variables are stored unencrypted.

## Local development

```bash
npm install
```

```bash
npm run dev
```

This starts the Firebase emulators (the app on <http://localhost:5000>, plus Firestore and Auth). It
needs Java 21 or newer. On `localhost` the app always talks to the emulators with a demo project,
never to a real one, so local experiments and tests cannot touch real data.

## Tests

```bash
npm test
```

This runs the unit tests (draw algorithm, translations) and the Firestore security-rules tests on
the emulator. CI runs the same command on every push and pull request.

```bash
npm run test:e2e
```

This drives the whole flow in a real browser at phone size, in both languages: creating an event,
writing wishes and surprises, changing the budget and gift count, the draw, reservations and undoing
the draw. It needs Playwright: `npm i -D playwright` and `npx playwright install chromium`.

```bash
npm run images
```

This regenerates [`docs/images/promo-en.png`](docs/images/promo-en.png) and the screen overview
from fresh end-to-end screenshots.

## Project layout

| Path | What |
| --- | --- |
| `public/index.html`, `styles.css` | Page shell and styling |
| `public/app.js` | The three views: home, organiser panel, member page |
| `public/i18n.js` | All UI text, in Polish and English |
| `public/draw.js` | Draw algorithm and token generation (pure, unit tested) |
| `public/firebase.js` | Firebase SDK imports (CDN, version pinned here) and init |
| `public/firebase-config.js` | Firebase project config |
| `firestore.rules` | Security rules |
| `tests/` | Unit, translation, rules and end-to-end tests |
| `scripts/make-images.mjs` | Builds the promo image from screenshots |

### Adding a language

Add a dictionary with the same keys as `pl` and `en` in [`public/i18n.js`](public/i18n.js), add its
code to `LANGS`, and run `npm test`. The translation tests check that no key is missing.

## Data and security model

No passwords: the links are the keys. Everyone is signed in anonymously, documents can only be
fetched by their exact ID, and the IDs are long random tokens taken from the links.

```
events/{eventId}                       name, budget, giftCount (1–5), status,
                                       adminHash (SHA-256 of the organiser token)
events/{eventId}/admins/{uid}          created by presenting the organiser token; grants admin rights
events/{eventId}/members/{memberToken} name, wishes[giftCount], recipients[giftCount] (gift-list IDs after the draw)
events/{eventId}/giftlists/{listId}    recipient name, wishes, claims – ID known only to their Santas
```

The rules enforce the following:
- Only the organiser can manage members, change settings and run the draw.
- A member can change nothing but their own wishes, only before the draw, and exactly as many as
  the event asks for.
- A Santa can change only the `claims` field of a gift list.

Things to be aware of:

- **Anyone holding a link is that person.** Send personal links privately, not in a group chat.
- **The draw runs in the organiser's browser**, because the free plan has no server code. The
  panel hides the result, but a technically determined organiser could read it from the database.
- Anyone who finds the site can create their own event. Events are isolated from each other; to
  keep strangers out entirely, enable Firebase App Check.
- Old events are not deleted automatically. Remove them in the Firestore console after Christmas.
- A family of 30 uses a few hundred reads and writes in total, far below the free daily quotas.

## Contributing

Issues and pull requests are welcome. Please run `npm test` (and `npm run test:e2e` for UI changes)
before opening a pull request. All UI text lives in [`public/i18n.js`](public/i18n.js); add new strings
in both languages. To report a security problem, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
