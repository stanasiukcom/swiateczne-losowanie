// Test całego przepływu w prawdziwej przeglądarce (Playwright) na emulatorach Firebase.
// Uruchomienie: npm run test:e2e   (wymaga: npm i -D playwright && npx playwright install chromium)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const BASE = process.env.APP_URL || "http://127.0.0.1:5000/";
const SHOTS = process.env.SCREENSHOT_DIR || "";
const PHONE = devices["iPhone 13"];
const SDK_DIR = path.dirname(require.resolve("firebase/package.json"));

let browser;
const contexts = [];

/** Każdy "telefon" to osobny kontekst = osobny anonimowy użytkownik Firebase. */
async function openPhone(url) {
  const context = await browser.newContext({
    ...PHONE,
    defaultBrowserType: undefined,
    locale: "pl-PL",
    reducedMotion: SHOTS ? "no-preference" : "reduce",
  });
  contexts.push(context);
  // SDK Firebase serwujemy z node_modules (te same pliki co na CDN) – test nie potrzebuje internetu.
  await context.route("https://www.gstatic.com/firebasejs/**", (route) => {
    const file = path.basename(new URL(route.request().url()).pathname);
    route.fulfill({ contentType: "text/javascript", body: readFileSync(path.join(SDK_DIR, file)) });
  });
  if (!SHOTS) await context.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
  const page = await context.newPage();
  page.on("dialog", (dialog) => dialog.accept());
  page.on("pageerror", (err) => assert.fail(`Błąd na stronie: ${err.message}`));
  await page.goto(url);
  return page;
}

async function shot(page, name) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

before(async () => {
  browser = await chromium.launch(
    SHOTS && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: "127.0.0.1,localhost" } } : {},
  );
});

after(async () => {
  await Promise.all(contexts.map((c) => c.close()));
  await browser?.close();
});

test("pełny przepływ: organizator → życzenia → losowanie → rezerwacje → cofnięcie", async () => {
  const NAMES = ["Ania", "Bartek", "Celina", "Dziadek Józek"];

  /* --- organizator tworzy losowanie --- */
  const admin = await openPhone(BASE);
  await admin.getByRole("heading", { name: "Świąteczne Losowanie" }).waitFor();
  await shot(admin, "01-start");
  await admin.getByLabel("Nazwa wydarzenia").fill("Wigilia u Kowalskich 2026");
  await admin.getByLabel(/Budżet/).fill("do 100 zł");
  await admin.getByRole("button", { name: /Utwórz losowanie/ }).click();
  await admin.getByText("Panel organizatora").waitFor();
  const adminUrl = admin.url();
  assert.match(adminUrl, /#e=\w{12}&a=\w{24}$/);

  const drawButton = admin.getByRole("button", { name: /Rozpocznij losowanie/ });
  assert.equal(await drawButton.isDisabled(), true);

  for (const name of NAMES) {
    await admin.getByLabel("Dodaj osobę").fill(name);
    await admin.getByRole("button", { name: "Dodaj", exact: true }).click();
    await admin.locator(".member-name", { hasText: name }).waitFor();
  }
  // duplikat jest odrzucany
  await admin.getByLabel("Dodaj osobę").fill("ania");
  await admin.getByRole("button", { name: "Dodaj", exact: true }).click();
  await admin.getByText(/już jest na liście/).waitFor();
  assert.equal(await admin.locator(".member").count(), NAMES.length);

  await admin.getByText("Życzenia wpisało 0 z 4 osób").waitFor();
  assert.equal(await drawButton.isDisabled(), true);

  const links = {};
  for (const name of NAMES) {
    links[name] = await admin.locator(".member", { hasText: name }).getByRole("link", { name: "Otwórz" }).getAttribute("href");
    assert.match(links[name], /#e=\w{12}&m=\w{16}$/);
  }

  /* --- uczestnicy wpisują życzenia --- */
  const phones = {};
  for (const name of NAMES) {
    const page = (phones[name] = await openPhone(links[name]));
    await page.getByRole("heading", { name: `Cześć, ${name}!` }).waitFor();
    await page.locator("[data-budget-value]", { hasText: "do 100 zł" }).waitFor();
    if (name === "Ania") await shot(page, "03-zyczenia-puste");
    await page.locator("#wish-title-0").fill(`Prezent A (${name})`);
    await page.locator("#wish-note-0").fill("Rozmiar M, np. https://example.com/sklep?id=1");
    if (name === "Bartek") {
      // prezent nr 2 jako niespodzianka – bez tytułu, z podpowiedzią
      await page.getByText("Wiem, co chcę").nth(1).waitFor();
      await page.locator("label[for=wish-kind-1-surprise]").click();
      assert.equal(await page.locator("#wish-title-1").isVisible(), false);
      await page.getByText("Podpowiedź dla Mikołaja").nth(1).waitFor();
      await page.locator("#wish-note-1").fill("Lubię kryminały i dobrą kawę");
      await shot(page, "04b-zyczenia-niespodzianka");
    } else {
      // brak tytułu przy konkretnym prezencie jest odrzucany
      await page.getByRole("button", { name: /Wyślij list/ }).click();
      await page.getByText("Wpisz prezent nr 2").waitFor();
      await page.locator("#wish-title-1").fill(`Prezent B (${name})`);
    }
    await page.getByRole("button", { name: /Wyślij list/ }).click();
    await page.getByText("List dotarł do Mikołaja!").waitFor();
    await page.getByRole("button", { name: "Zapisz zmiany" }).waitFor();
    if (name === "Ania") {
      await shot(page, "04-zyczenia-zapisane");
      await admin.getByText("Życzenia wpisało 1 z 4 osób").waitFor(); // na żywo
      await admin.getByText(/Czekamy jeszcze na: Bartek, Celina, Dziadek Józek/).waitFor();
      await shot(admin, "02-panel-organizatora");
    }
  }

  await phones.Bartek.reload();
  await phones.Bartek.locator("#wish-note-1").waitFor();
  assert.equal(await phones.Bartek.locator("#wish-kind-1-surprise").isChecked(), true);
  assert.equal(await phones.Bartek.locator("#wish-note-1").inputValue(), "Lubię kryminały i dobrą kawę");

  // organizator zmienia budżet – uczestnicy widzą to na żywo, a wpisywany tekst nie znika
  await phones.Ania.locator("#wish-title-1").fill("w trakcie pisania");
  await admin.getByLabel("Budżet na jeden prezent").fill("do 150 zł");
  await admin.getByRole("button", { name: "Zapisz", exact: true }).click();
  await admin.getByText("Budżet zapisany").waitFor();
  await phones.Ania.locator("[data-budget-value]", { hasText: "do 150 zł" }).waitFor();
  await admin.locator("header [data-budget-value]", { hasText: "do 150 zł" }).waitFor();
  assert.equal(await phones.Ania.locator("#wish-title-1").inputValue(), "w trakcie pisania");
  await phones.Ania.locator("#wish-title-1").fill(`Prezent B (Ania)`);

  // życzenia można poprawić przed losowaniem, a dane przetrwają odświeżenie
  await phones.Ania.locator("#wish-title-1").fill("Prezent B+ (Ania)");
  await phones.Ania.getByRole("button", { name: "Zapisz zmiany" }).click();
  await phones.Ania.getByText(/List wysłany/).waitFor();
  await phones.Ania.reload();
  await phones.Ania.locator("#wish-title-1").waitFor();
  assert.equal(await phones.Ania.locator("#wish-title-1").inputValue(), "Prezent B+ (Ania)");

  /* --- losowanie --- */
  await admin.getByText("Życzenia wpisało 4 z 4 osób").waitFor();
  await admin.getByText("Wszyscy gotowi").waitFor();
  await shot(admin, "05-panel-gotowy");
  await drawButton.click();
  await admin.getByRole("heading", { name: /Losowanie zakończone/ }).waitFor();
  await shot(admin, "06-panel-po-losowaniu");
  assert.equal(await admin.getByLabel("Dodaj osobę").isVisible(), false);
  assert.equal(await admin.locator("[data-act=remove]").count(), 0);

  /* --- każdy odkrywa swoje 2 osoby (strony odświeżają się same) --- */
  const givesTo = {};
  for (const name of NAMES) {
    const page = phones[name];
    await page.getByRole("heading", { name: `Ho, ho, ho, ${name}!` }).waitFor();
    await page.locator(".gift-cover").nth(1).waitFor();
    assert.equal(await page.locator(".gift-cover").count(), 2);
    if (name === "Ania") await shot(page, "07-wyniki-zakryte");
    await page.locator(".gift-cover").first().click();
    await page.locator(".gift-cover").first().click();
    await page.locator(".recipient").nth(1).waitFor();
    givesTo[name] = await page.locator(".recipient h2").allTextContents();
    assert.equal(givesTo[name].length, 2);
    assert.ok(!givesTo[name].includes(name), `${name} wylosował(a) siebie`);
    assert.notEqual(givesTo[name][0], givesTo[name][1]);
    // lista życzeń wylosowanej osoby + klikalny link
    const first = page.locator(".recipient").first();
    await first.getByText(`Prezent A (${givesTo[name][0]})`).waitFor();
    assert.equal(await first.locator(".wish-note a").first().getAttribute("href"), "https://example.com/sklep?id=1");
  }
  for (const name of NAMES) {
    const santas = NAMES.filter((n) => givesTo[n].includes(name));
    assert.equal(santas.length, 2, `${name} powinien mieć 2 Mikołajów, ma: ${santas}`);
  }

  // Mikołaj Bartka widzi niespodziankę z podpowiedzią
  const bartekSanta = NAMES.find((n) => givesTo[n].includes("Bartek"));
  const bartekCard = phones[bartekSanta].locator(".recipient", { has: phones[bartekSanta].getByRole("heading", { name: "Bartek" }) });
  await bartekCard.locator(".wish-item.surprise").getByText("✨ Niespodzianka").waitFor();
  await bartekCard.getByText("Lubię kryminały i dobrą kawę").waitFor();
  await bartekCard.getByRole("button", { name: /Przygotuję niespodziankę/ }).waitFor();
  await bartekCard.scrollIntoViewIfNeeded();
  await shot(phones[bartekSanta], "08b-niespodzianka-u-mikolaja");
  // a Bartek widzi swój list z niespodzianką
  await phones.Bartek.getByText("Twój list do Mikołaja").click();
  await phones.Bartek.locator(".own-wishes").getByText("✨ Niespodzianka").waitFor();
  // budżet można zmienić także po losowaniu
  await admin.getByLabel("Budżet na jeden prezent").fill("do 120 zł");
  await admin.getByLabel("Budżet na jeden prezent").press("Enter");
  await phones[bartekSanta].locator("[data-budget-value]", { hasText: "do 120 zł" }).waitFor();

  /* --- rezerwacje: dwóch Mikołajów tej samej osoby --- */
  const lucky = givesTo.Ania[0];
  const [santa1, santa2] = NAMES.filter((n) => givesTo[n].includes(lucky));
  const CLAIM = /Kupię ten prezent|Przygotuję niespodziankę/;
  const MINE = /Ty kupujesz ten prezent|Ty przygotowujesz tę niespodziankę/;
  const cardOf = (santa) => phones[santa].locator(".recipient", { has: phones[santa].getByRole("heading", { name: lucky }) });

  await cardOf(santa1).getByRole("button", { name: CLAIM }).first().click();
  await cardOf(santa1).getByText(MINE).waitFor();
  // drugi Mikołaj widzi blokadę na żywo i może wziąć tylko drugi prezent
  await cardOf(santa2).getByText("Zarezerwowane przez drugiego Mikołaja").waitFor();
  assert.equal(await cardOf(santa2).getByRole("button", { name: CLAIM }).count(), 1);
  await shot(phones[santa2], "08-wyniki-rezerwacje");
  await cardOf(santa2).getByRole("button", { name: CLAIM }).click();
  await cardOf(santa2).getByText(MINE).waitFor();
  await cardOf(santa1).getByText("Zarezerwowane przez drugiego Mikołaja").waitFor();
  assert.equal(await cardOf(santa1).getByRole("button", { name: CLAIM }).count(), 0);

  // zwolnienie rezerwacji odblokowuje prezent u drugiej osoby
  await cardOf(santa1).getByRole("button", { name: /zwolnij/ }).click();
  await cardOf(santa2).getByRole("button", { name: CLAIM }).waitFor();
  // zamiana: santa2 bierze zwolniony prezent, jego poprzednia rezerwacja znika (1 prezent na Mikołaja)
  await cardOf(santa2).getByRole("button", { name: CLAIM }).click();
  await cardOf(santa1).getByRole("button", { name: CLAIM }).waitFor();
  assert.equal(await cardOf(santa2).getByText(MINE).count(), 1);

  // obdarowywana osoba nie widzi nigdzie rezerwacji własnych prezentów
  const luckyText = await phones[lucky].locator("#app").innerText();
  assert.ok(!luckyText.includes(`Prezent A (${lucky})`) || !/Zarezerwowane|Ty kupujesz/.test(luckyText));
  await phones[lucky].getByText("Twój list do Mikołaja").click();
  await phones[lucky].locator(".own-wishes").getByText(`Prezent A (${lucky})`).waitFor();

  // odkryte karty i rezerwacje przetrwają odświeżenie strony
  await phones[santa2].reload();
  await cardOf(santa2).getByText(MINE).waitFor();
  assert.equal(await phones[santa2].locator(".gift-cover").count(), 0);

  /* --- złe linki --- */
  const eventId = new URLSearchParams(new URL(adminUrl).hash.slice(1)).get("e");
  const stranger = await openPhone(`${BASE}#e=${eventId}&a=zgadywanyTokenOrganizatora`);
  await stranger.getByRole("heading", { name: "Nieprawidłowy link organizatora" }).waitFor();
  await stranger.goto(`${BASE}#e=${eventId}&m=nieistniejacaOsoba`);
  await stranger.getByRole("heading", { name: "Ten link nie działa" }).waitFor();
  await stranger.goto(`${BASE}#e=niematakiego&m=nikt`);
  await stranger.getByRole("heading", { name: "Nie ma takiego losowania" }).waitFor();

  /* --- organizator wraca swoim linkiem na innym urządzeniu i cofa losowanie --- */
  const admin2 = await openPhone(adminUrl);
  await admin2.getByRole("heading", { name: /Losowanie zakończone/ }).waitFor();
  await admin2.getByText("Coś poszło nie tak?").click();
  await admin2.getByRole("button", { name: "Cofnij losowanie" }).click();
  await admin2.getByRole("heading", { name: "Przygotowania" }).waitFor();
  await admin.getByRole("heading", { name: "Przygotowania" }).waitFor();
  await phones.Ania.getByRole("heading", { name: "Cześć, Ania!" }).waitFor();
  assert.equal(await phones.Ania.locator("#wish-title-1").inputValue(), "Prezent B+ (Ania)");

  // ponowne losowanie działa i daje świeże, zakryte karty
  await admin2.getByRole("button", { name: /Rozpocznij losowanie/ }).click();
  await admin2.getByRole("heading", { name: /Losowanie zakończone/ }).waitFor();
  await phones.Ania.locator(".gift-cover").nth(1).waitFor();
  assert.equal(await phones.Ania.locator(".recipient").count(), 0);
});

test("duża rodzina: 14 osób losuje bez błędów", async () => {
  const admin = await openPhone(BASE);
  await admin.getByLabel("Nazwa wydarzenia").fill("Zjazd rodzinny");
  await admin.getByRole("button", { name: /Utwórz losowanie/ }).click();
  await admin.getByText("Panel organizatora").waitFor();
  const N = 14;
  for (let i = 1; i <= N; i++) {
    await admin.getByLabel("Dodaj osobę").fill(`Osoba ${i}`);
    await admin.getByLabel("Dodaj osobę").press("Enter");
  }
  await admin.getByText(`Życzenia wpisało 0 z ${N} osób`).waitFor();
  const hrefs = await admin.getByRole("link", { name: "Otwórz" }).evaluateAll((els) => els.map((a) => a.href));
  assert.equal(new Set(hrefs).size, N);

  const page = await openPhone(hrefs[0]);
  for (const [i, href] of hrefs.entries()) {
    await page.goto(href);
    await page.getByRole("heading", { name: `Cześć, Osoba ${i + 1}!` }).waitFor();
    await page.locator("#wish-title-0").fill(`A${i}`);
    await page.locator("#wish-title-1").fill(`B${i}`);
    await page.getByRole("button", { name: /Wyślij list/ }).click();
    await page.getByText("List dotarł do Mikołaja!").waitFor();
  }

  await admin.getByText(`Życzenia wpisało ${N} z ${N} osób`).waitFor();
  await admin.getByRole("button", { name: /Rozpocznij losowanie/ }).click();
  await admin.getByRole("heading", { name: /Losowanie zakończone/ }).waitFor();

  const received = {};
  for (const [i, href] of hrefs.entries()) {
    await page.goto(href);
    await page.locator(".gift-cover").nth(1).waitFor();
    await page.locator(".gift-cover").first().click();
    await page.locator(".gift-cover").first().click();
    await page.locator(".recipient").nth(1).waitFor();
    const names = await page.locator(".recipient h2").allTextContents();
    assert.ok(!names.includes(`Osoba ${i + 1}`));
    assert.equal(new Set(names).size, 2);
    names.forEach((n) => (received[n] = (received[n] || 0) + 1));
  }
  assert.equal(Object.keys(received).length, N);
  assert.ok(Object.values(received).every((count) => count === 2));
});
