// Tłumaczenia (polski i angielski) + wybór języka.
// Teksty z parametrami są funkcjami; t("klucz", ...argumenty) zwraca gotowy tekst.

const STORAGE_KEY = "swieta:lang";
export const LANGS = ["pl", "en"];

/** Polska odmiana liczebnikowa: 1 prezent, 2–4 prezenty, 5+ prezentów (ale 12–14 prezentów). */
function plPlural(n, one, few, many) {
  if (n === 1) return one;
  const d = n % 10;
  const dd = n % 100;
  return d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many;
}

const PL_GEN = { 1: "jednej osoby", 2: "dwóch osób", 3: "trzech osób", 4: "czterech osób", 5: "pięciu osób" };
const PL_SANTAS = { 2: "dwóch", 3: "trzech", 4: "czterech", 5: "pięciu" };
const PL_ORD = ["pierwszą", "drugą", "trzecią", "czwartą", "piątą"];
const EN_WORDS = { 1: "one", 2: "two", 3: "three", 4: "four", 5: "five" };
const EN_ORD = ["first", "second", "third", "fourth", "fifth"];

const pl = {
  appName: "Świąteczne Losowanie",
  footer: "Wesołych Świąt! 🎅🎄",
  langGroup: "Język",
  loading: "Ładowanie…",
  genericError: "Coś poszło nie tak. Sprawdź połączenie z internetem i spróbuj ponownie.",
  copiedMessage: "Skopiowano wiadomość z linkiem 📋",
  budgetPill: "💰 Budżet na prezent:",
  homePage: "Strona główna",
  notConfiguredTitle: "Jeszcze chwilka…",
  notConfiguredText:
    "Aplikacja nie została jeszcze połączona z Firebase. Uzupełnij plik firebase-config.js (instrukcja w README).",
  loadErrorTitle: "Ups, zawiało…",
  loadErrorText: "Nie udało się wczytać danych. Sprawdź połączenie z internetem i odśwież stronę.",
  optional: "(opcjonalnie)",

  // strona główna
  homeIntro:
    "Rodzinna wymiana prezentów: każdy wpisuje swoje życzenia i losuje osoby, dla których zostaje Mikołajem.",
  createTitle: "Zorganizuj losowanie",
  eventName: "Nazwa wydarzenia",
  eventNamePh: "np. Wigilia u Kowalskich 2026",
  budgetLabel: "Budżet na jeden prezent",
  budgetPh: "np. do 100 zł",
  giftCountLabel: "Liczba prezentów na osobę",
  giftCountHelp: "Każdy wpisze tyle życzeń, wylosuje tyle osób i dostanie tyle prezentów.",
  giftCountOption: (n) => `${n} ${plPlural(n, "prezent", "prezenty", "prezentów")}`,
  createBtn: "Utwórz losowanie 🎁",
  yourDraws: "Twoje losowania",
  createdHere: "Utworzone na tym urządzeniu:",
  howTitle: "Jak to działa?",
  how: [
    "Organizator dodaje wszystkich członków rodziny i wysyła każdemu osobisty link.",
    "Każdy wpisuje prezenty, o których marzy – albo prosi o niespodziankę.",
    "Organizator uruchamia losowanie – każdy dostaje osoby do obdarowania.",
    "Rezerwujesz prezent, który kupisz, żeby inny Mikołaj nie kupił tego samego.",
  ],
  invitedNote: "Masz zaproszenie? Otwórz link otrzymany od organizatora.",

  // panel organizatora
  noEventTitle: "Nie ma takiego losowania",
  noEventText: "Sprawdź, czy link jest kompletny.",
  noEventMemberText: "Sprawdź, czy link jest kompletny, albo poproś organizatora o nowy.",
  badAdminTitle: "Nieprawidłowy link organizatora",
  badAdminText: "Ten link nie daje dostępu do panelu organizatora. Sprawdź, czy został skopiowany w całości.",
  adminEyebrow: "Panel organizatora",
  adminDocTitle: (name) => `${name} – panel organizatora`,
  participants: "Uczestnicy",
  addPerson: "Dodaj osobę",
  addPersonPh: "np. Babcia Krysia",
  add: "Dodaj",
  settingsTitle: "⚙️ Ustawienia",
  save: "Zapisz",
  budgetAnytime: "Budżet możesz zmienić w każdej chwili – uczestnicy od razu zobaczą nową kwotę.",
  giftCountChangeHint:
    "Zmiana działa od razu. Jeśli zwiększysz liczbę, osoby, które już wpisały życzenia, będą musiały je uzupełnić.",
  giftCountLocked: "Liczbę prezentów można zmienić tylko przed losowaniem. Aby ją zmienić teraz, cofnij losowanie.",
  confirmGiftCountUp: (n, names) =>
    `Zmienić liczbę prezentów na ${n}?\n\nTe osoby będą musiały dopisać brakujące życzenia: ${names}.`,
  giftCountSaved: (n) => `Liczba prezentów na osobę: ${n} 🎁`,
  adminLinkTitle: "🔑 Twój link organizatora",
  adminLinkText: "Zachowaj go i nikomu nie wysyłaj – tylko tym linkiem wrócisz do tego panelu.",
  adminLinkAria: "Link organizatora",
  copy: "Kopiuj",
  dangerSummary: "Coś poszło nie tak?",
  dangerText:
    "Możesz unieważnić wyniki i wrócić do zbierania życzeń. Obecne wyniki losowania i rezerwacje prezentów zostaną usunięte.",
  undoDraw: "Cofnij losowanie",
  shufflingTitle: "Renifery mieszają losy…",
  dontClose: "Nie zamykaj tej strony.",
  interruptedTitle: "Losowanie przerwane",
  interruptedText: "Poprzednie losowanie nie zostało dokończone (np. zerwało się połączenie).",
  finishDraw: "🎲 Dokończ losowanie",
  backToCollecting: "Wróć do zbierania życzeń",
  drawnTitle: "🎉 Losowanie zakończone!",
  drawnTextHtml:
    "Daj znać rodzinie – każdy pod <strong>swoim linkiem</strong> zobaczy, komu robi prezenty i co te osoby chciałyby dostać.",
  drawnHidden: "Ty też zajrzyj pod swój link uczestnika. Tutaj wyniki są ukryte, żeby nie psuć niespodzianki. 🤫",
  prepTitle: "Przygotowania",
  prepHtml: [
    "Dodaj wszystkich uczestników – <strong>siebie też!</strong>",
    "Wyślij każdemu jego osobisty link.",
    "Gdy wszyscy wpiszą życzenia, uruchom losowanie.",
  ],
  progress: (ready, total) => `Życzenia wpisało ${ready} z ${total} ${total === 1 ? "osoby" : "osób"}`,
  startDraw: "🎲 Rozpocznij losowanie",
  hintMin: (min, k) =>
    `Dodaj co najmniej ${min} ${plPlural(min, "osobę", "osoby", "osób")}, żeby można było losować.` +
    (min > 3 ? ` Przy ${k} prezentach na osobę każdy musi mieć komu je dać.` : ""),
  hintWaiting: (names) => `Czekamy jeszcze na: ${names}.`,
  hintReady: "Wszyscy gotowi – można losować!",
  emptyMembers: "Nikogo tu jeszcze nie ma. Zacznij od dodania siebie! 👆",
  chipReady: "✅ Życzenia wpisane",
  chipWaiting: "⏳ Czeka",
  remove: "Usuń",
  removeAria: (name) => `Usuń: ${name}`,
  sendLink: "📨 Wyślij link",
  open: "Otwórz",
  inviteDrawn: (name, event, link) =>
    `${name}, losowanie „${event}” zakończone! 🎅 Sprawdź, komu robisz prezenty:\n${link}`,
  invite: (name, event, k, link) =>
    `Cześć ${name}! 🎄 Zapraszam na rodzinne losowanie prezentów „${event}”. ` +
    `Wpisz tutaj ${k === 1 ? "swój wymarzony prezent" : `${k} ${plPlural(k, "", "wymarzone prezenty", "wymarzonych prezentów")}`}:\n${link}`,
  duplicate: "Taka osoba już jest na liście – dopisz np. nazwisko albo przydomek.",
  notAllReady: "Nie wszyscy wpisali jeszcze życzenia.",
  drawDone: "Losowanie zakończone! 🎉",
  drawUndone: "Losowanie cofnięte – można znów edytować życzenia.",
  confirmReset:
    "Na pewno cofnąć losowanie?\n\nObecne wyniki i rezerwacje prezentów zostaną usunięte, a po ponownym losowaniu każdy może dostać inne osoby.",
  confirmDraw: "Rozpocząć losowanie?\n\nPo losowaniu nie będzie już można zmieniać życzeń ani listy uczestników.",
  budgetSaved: (b) => `Budżet zapisany: ${b} 💰`,
  budgetRemoved: "Budżet usunięty.",
  linkCopied: (name) => `Skopiowano link: ${name} 📋`,
  confirmRemove: (name) => `Usunąć osobę „${name}” z losowania? Jej link przestanie działać.`,
  adminLinkCopied: "Skopiowano link organizatora 🔑",

  // uczestnik
  memberMissingTitle: "Ten link nie działa",
  memberMissingText: "Nie znaleziono takiego uczestnika. Poproś organizatora o nowy link.",
  hello: (name) => `Cześć, ${name}!`,
  writeLetter: (k) =>
    k === 1
      ? "Napisz list do Mikołaja – wpisz prezent, o którym marzysz, albo daj się zaskoczyć."
      : `Napisz list do Mikołaja – wpisz ${k} ${plPlural(k, "prezent", "prezenty", "prezentów")}, o których marzysz, albo daj się zaskoczyć.`,
  giftNo: (i) => `🎁 Prezent nr ${i}`,
  kindAria: (i) => `Rodzaj prezentu nr ${i}`,
  kindGift: "Wiem, co chcę",
  kindSurprise: "Niespodzianka",
  surpriseInfo: "Mikołaj sam wymyśli prezent. Możesz mu podpowiedzieć, co lubisz – ale nie musisz. 😉",
  whatIsIt: "Co to takiego?",
  examples: [
    "np. Ciepłe kapcie w renifery",
    "np. Gra planszowa dla całej rodziny",
    "np. Książka kucharska",
    "np. Kubek termiczny",
    "np. Puzzle 1000 elementów",
  ],
  detailsLabel: "Szczegóły lub link",
  hintLabel: "Podpowiedź dla Mikołaja",
  detailsPh: "rozmiar, kolor, link do sklepu…",
  hintPh: "np. lubię kryminały, dobrą kawę i ciepłe skarpety",
  footnoteCollecting:
    "Gdy wszyscy wpiszą życzenia, organizator uruchomi losowanie. Wróć wtedy pod ten sam link – zobaczysz tu, komu robisz prezenty. 🎅",
  missingWish: (i) => `Wpisz prezent nr ${i} – albo wybierz niespodziankę ✨`,
  letterSent: "List wysłany do Mikołaja! 💌",
  tooLate: "Losowanie właśnie się zaczęło – życzeń nie można już zmieniać.",
  savedBanner: "List dotarł do Mikołaja! Możesz go poprawiać aż do losowania.",
  needMoreBanner: (k) => `Organizator zmienił liczbę prezentów na ${k}. Uzupełnij swój list i zapisz go ponownie.`,
  saveChanges: "Zapisz zmiany",
  sendLetter: "Wyślij list do Mikołaja 💌",
  drawingText: "Losowanie właśnie trwa. Ta strona odświeży się sama, gdy wyniki będą gotowe.",
  yourLetter: "Twój list do Mikołaja",
  surpriseTitle: "✨ Niespodzianka",
  hintPrefix: "Podpowiedź:",
  surpriseAsk: "Zaskocz mnie! Wymyśl coś od siebie.",
  loadPersonFailed: "Nie udało się wczytać tej osoby. Odśwież stronę.",
  revealCard: (i, total) => (total === 1 ? "Dotknij, aby odkryć osobę" : `Dotknij, aby odkryć ${PL_ORD[i]} osobę`),
  buyingFor: "Robisz prezent dla",
  mineGift: "✅ Ty kupujesz ten prezent",
  mineSurprise: "✅ Ty przygotowujesz tę niespodziankę",
  release: "Jednak nie – zwolnij",
  takenState: "🔒 Zarezerwowane przez innego Mikołaja",
  claimGift: "🎁 Kupię ten prezent",
  claimSurprise: "✨ Przygotuję niespodziankę",
  hoho: (name) => `Ho, ho, ho, ${name}!`,
  drawnIntro: (k) => `Losowanie zakończone. W tym roku jesteś Mikołajem dla ${PL_GEN[k] || `${k} osób`}:`,
  drawnFootnote: (k) =>
    k === 1
      ? "Zarezerwuj prezent, który kupisz – łatwiej będzie Ci o nim pamiętać. Ciii… 🤫"
      : `Każdy dostaje prezenty od ${PL_SANTAS[k] || k} Mikołajów. Zarezerwuj ten, który kupisz – pozostali Mikołaje zobaczą, że jest zajęty, i wybiorą inny. Ciii… 🤫`,
  loadingResults: "Ładowanie wyników…",
  takenToast: "Ktoś był szybszy – ten prezent jest już zarezerwowany.",
  claimedToast: "Zarezerwowano! 🎁",
  releasedToast: "Rezerwacja zwolniona.",
};

const en = {
  appName: "Christmas Gift Draw",
  footer: "Merry Christmas! 🎅🎄",
  langGroup: "Language",
  loading: "Loading…",
  genericError: "Something went wrong. Check your internet connection and try again.",
  copiedMessage: "Message with the link copied 📋",
  budgetPill: "💰 Gift budget:",
  homePage: "Home page",
  notConfiguredTitle: "Almost there…",
  notConfiguredText:
    "The app isn't connected to Firebase yet. Fill in firebase-config.js (see the README).",
  loadErrorTitle: "Oops, a snowstorm…",
  loadErrorText: "Couldn't load the data. Check your internet connection and refresh the page.",
  optional: "(optional)",

  homeIntro: "A family gift exchange: everyone writes down their wishes and draws the people they'll be Santa for.",
  createTitle: "Organise a draw",
  eventName: "Event name",
  eventNamePh: "e.g. Christmas Eve at the Smiths' 2026",
  budgetLabel: "Budget per gift",
  budgetPh: "e.g. up to £30",
  giftCountLabel: "Gifts per person",
  giftCountHelp: "Everyone writes this many wishes, draws this many people and receives this many gifts.",
  giftCountOption: (n) => `${n} ${n === 1 ? "gift" : "gifts"}`,
  createBtn: "Create the draw 🎁",
  yourDraws: "Your draws",
  createdHere: "Created on this device:",
  howTitle: "How does it work?",
  how: [
    "The organiser adds every family member and sends each one a personal link.",
    "Everyone writes down the gifts they'd love – or asks for a surprise.",
    "The organiser starts the draw – everyone gets the people they'll buy for.",
    "You reserve the gift you'll buy, so another Santa doesn't buy the same thing.",
  ],
  invitedNote: "Got an invitation? Open the link the organiser sent you.",

  noEventTitle: "This draw doesn't exist",
  noEventText: "Check that the link is complete.",
  noEventMemberText: "Check that the link is complete, or ask the organiser for a new one.",
  badAdminTitle: "Invalid organiser link",
  badAdminText: "This link doesn't open the organiser panel. Check that it was copied in full.",
  adminEyebrow: "Organiser panel",
  adminDocTitle: (name) => `${name} – organiser panel`,
  participants: "Participants",
  addPerson: "Add a person",
  addPersonPh: "e.g. Grandma Kate",
  add: "Add",
  settingsTitle: "⚙️ Settings",
  save: "Save",
  budgetAnytime: "You can change the budget at any time – participants see the new amount straight away.",
  giftCountChangeHint:
    "Changes apply immediately. If you increase it, people who have already written their wishes will need to add more.",
  giftCountLocked: "The number of gifts can only be changed before the draw. To change it now, undo the draw.",
  confirmGiftCountUp: (n, names) =>
    `Change the number of gifts to ${n}?\n\nThese people will need to add the missing wishes: ${names}.`,
  giftCountSaved: (n) => `Gifts per person: ${n} 🎁`,
  adminLinkTitle: "🔑 Your organiser link",
  adminLinkText: "Keep it and don't send it to anyone – it's the only way back to this panel.",
  adminLinkAria: "Organiser link",
  copy: "Copy",
  dangerSummary: "Something went wrong?",
  dangerText:
    "You can cancel the results and go back to collecting wishes. The current draw results and gift reservations will be deleted.",
  undoDraw: "Undo the draw",
  shufflingTitle: "The reindeer are shuffling…",
  dontClose: "Don't close this page.",
  interruptedTitle: "Draw interrupted",
  interruptedText: "The previous draw didn't finish (e.g. the connection dropped).",
  finishDraw: "🎲 Finish the draw",
  backToCollecting: "Back to collecting wishes",
  drawnTitle: "🎉 The draw is done!",
  drawnTextHtml:
    "Let the family know – on <strong>their own link</strong> everyone will see who they're buying for and what those people wish for.",
  drawnHidden: "Check your own participant link too. The results are hidden here so the surprise isn't spoiled. 🤫",
  prepTitle: "Getting ready",
  prepHtml: [
    "Add all participants – <strong>yourself too!</strong>",
    "Send everyone their personal link.",
    "When everyone has written their wishes, start the draw.",
  ],
  progress: (ready, total) => `${ready} of ${total} ${total === 1 ? "person has" : "people have"} written their wishes`,
  startDraw: "🎲 Start the draw",
  hintMin: (min, k) =>
    `Add at least ${min} people to start the draw.` +
    (min > 3 ? ` With ${k} gifts per person, everyone needs enough people to give to.` : ""),
  hintWaiting: (names) => `Still waiting for: ${names}.`,
  hintReady: "Everyone's ready – you can draw!",
  emptyMembers: "Nobody here yet. Start by adding yourself! 👆",
  chipReady: "✅ Wishes in",
  chipWaiting: "⏳ Waiting",
  remove: "Remove",
  removeAria: (name) => `Remove: ${name}`,
  sendLink: "📨 Send link",
  open: "Open",
  inviteDrawn: (name, event, link) => `${name}, the "${event}" draw is done! 🎅 See who you're buying for:\n${link}`,
  invite: (name, event, k, link) =>
    `Hi ${name}! 🎄 You're invited to the family gift draw "${event}". ` +
    `Write down ${k === 1 ? "the gift" : `the ${k} gifts`} you'd love here:\n${link}`,
  duplicate: "That person is already on the list – add e.g. a surname or nickname.",
  notAllReady: "Not everyone has written their wishes yet.",
  drawDone: "The draw is done! 🎉",
  drawUndone: "Draw undone – wishes can be edited again.",
  confirmReset:
    "Really undo the draw?\n\nThe current results and gift reservations will be deleted, and a new draw may give everyone different people.",
  confirmDraw: "Start the draw?\n\nAfter the draw, wishes and the participant list can no longer be changed.",
  budgetSaved: (b) => `Budget saved: ${b} 💰`,
  budgetRemoved: "Budget removed.",
  linkCopied: (name) => `Link copied: ${name} 📋`,
  confirmRemove: (name) => `Remove "${name}" from the draw? Their link will stop working.`,
  adminLinkCopied: "Organiser link copied 🔑",

  memberMissingTitle: "This link doesn't work",
  memberMissingText: "No such participant. Ask the organiser for a new link.",
  hello: (name) => `Hi, ${name}!`,
  writeLetter: (k) =>
    `Write your letter to Santa – list ${k === 1 ? "a gift" : `${k} gifts`} you'd love, or ask for a surprise.`,
  giftNo: (i) => `🎁 Gift #${i}`,
  kindAria: (i) => `Type of gift #${i}`,
  kindGift: "I know what I want",
  kindSurprise: "Surprise",
  surpriseInfo: "Santa will pick the gift. You can drop a hint about what you like – but you don't have to. 😉",
  whatIsIt: "What is it?",
  examples: [
    "e.g. Cosy reindeer slippers",
    "e.g. A board game for the whole family",
    "e.g. A cookbook",
    "e.g. A travel mug",
    "e.g. A 1000-piece puzzle",
  ],
  detailsLabel: "Details or link",
  hintLabel: "Hint for Santa",
  detailsPh: "size, colour, shop link…",
  hintPh: "e.g. I like crime novels, good coffee and warm socks",
  footnoteCollecting:
    "Once everyone has written their wishes, the organiser will start the draw. Come back to this same link – you'll see who you're buying for. 🎅",
  missingWish: (i) => `Fill in gift #${i} – or choose a surprise ✨`,
  letterSent: "Letter sent to Santa! 💌",
  tooLate: "The draw has just started – wishes can no longer be changed.",
  savedBanner: "Your letter reached Santa! You can edit it until the draw.",
  needMoreBanner: (k) => `The organiser changed the number of gifts to ${k}. Please complete your letter and save it again.`,
  saveChanges: "Save changes",
  sendLetter: "Send your letter to Santa 💌",
  drawingText: "The draw is in progress. This page will update itself when the results are ready.",
  yourLetter: "Your letter to Santa",
  surpriseTitle: "✨ Surprise",
  hintPrefix: "Hint:",
  surpriseAsk: "Surprise me! Come up with something yourself.",
  loadPersonFailed: "Couldn't load this person. Refresh the page.",
  revealCard: (i, total) => (total === 1 ? "Tap to reveal your person" : `Tap to reveal your ${EN_ORD[i]} person`),
  buyingFor: "You're buying a gift for",
  mineGift: "✅ You're buying this gift",
  mineSurprise: "✅ You're preparing this surprise",
  release: "Changed my mind – release",
  takenState: "🔒 Reserved by another Santa",
  claimGift: "🎁 I'll buy this gift",
  claimSurprise: "✨ I'll prepare the surprise",
  hoho: (name) => `Ho, ho, ho, ${name}!`,
  drawnIntro: (k) =>
    `The draw is done. This year you're Santa for ${k === 1 ? "one person" : `${EN_WORDS[k] || k} people`}:`,
  drawnFootnote: (k) =>
    k === 1
      ? "Reserve the gift you'll buy – it'll help you keep track. Shh… 🤫"
      : `Everyone gets gifts from ${EN_WORDS[k] || k} Santas. Reserve the one you'll buy – the other Santas will see it's taken and pick another. Shh… 🤫`,
  loadingResults: "Loading results…",
  takenToast: "Someone was faster – this gift is already reserved.",
  claimedToast: "Reserved! 🎁",
  releasedToast: "Reservation released.",
};

const MESSAGES = { pl, en };

function detectLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (LANGS.includes(saved)) return saved;
  } catch {
    /* brak dostępu do pamięci */
  }
  const browser = (navigator.languages || [navigator.language || ""]).map((l) => String(l).toLowerCase());
  // polska rodzina: polski domyślnie, angielski tylko gdy przeglądarka nie mówi po polsku
  return browser.some((l) => l.startsWith("pl")) || !browser[0] ? "pl" : "en";
}

let current = detectLang();

export const getLang = () => current;

export function setLang(lang) {
  if (!LANGS.includes(lang)) return;
  current = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* tryb prywatny */
  }
}

export function t(key, ...args) {
  const value = MESSAGES[current][key] ?? MESSAGES.pl[key];
  if (value === undefined) throw new Error(`Missing translation: ${key}`);
  return typeof value === "function" ? value(...args) : value;
}

/** Do testów: wszystkie klucze muszą istnieć w obu językach. */
export const _messages = MESSAGES;
