import {
  db,
  ensureAuth,
  isConfigured,
  doc,
  collection,
  getDoc,
  getDocsFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  runTransaction,
  serverTimestamp,
} from "./firebase.js";
import { drawAssignments, isValidAssignment, randomId } from "./draw.js";

const MIN_MEMBERS = 3;
const $app = document.getElementById("app");

/* ------------------------------------------------------------------ */
/* Narzędzia                                                          */
/* ------------------------------------------------------------------ */

const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

/** Escapuje tekst i zamienia adresy http(s) na klikalne linki. */
function linkify(text) {
  return String(text ?? "")
    .split(/(https?:\/\/[^\s<>"']+)/g)
    .map((part, i) =>
      i % 2
        ? `<a href="${esc(part)}" target="_blank" rel="noopener noreferrer">${esc(part)}</a>`
        : esc(part),
    )
    .join("");
}

let toastTimer;
function toast(message, isError = false) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.className = `toast show${isError ? " error" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = "toast"), isError ? 5000 : 2800);
}

function reportError(err, message = "Coś poszło nie tak. Sprawdź połączenie z internetem i spróbuj ponownie.") {
  console.error(err);
  toast(message, true);
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
}

/** Systemowe "Udostępnij" (telefon), a gdy go nie ma – kopiowanie do schowka. */
async function shareMessage(message) {
  if (navigator.share) {
    try {
      await navigator.share({ text: message });
      return;
    } catch (err) {
      if (err.name === "AbortError") return;
    }
  }
  await copyText(message);
  toast("Skopiowano wiadomość z linkiem 📋");
}

const baseUrl = () => `${location.origin}${location.pathname}`;
const adminLink = (eventId, adminToken) => `${baseUrl()}#e=${eventId}&a=${adminToken}`;
const memberLink = (eventId, memberToken) => `${baseUrl()}#e=${eventId}&m=${memberToken}`;

const isReady = (member) => Array.isArray(member.wishes) && member.wishes.length === 2;

/** Pamięć lokalna (losowania utworzone na tym urządzeniu, odkryte karty). */
const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* tryb prywatny – trudno */
    }
  },
};

function rememberEvent(eventId, adminToken, name) {
  const events = store.get("swieta:events", []).filter((e) => e.eventId !== eventId);
  events.unshift({ eventId, adminToken, name });
  store.set("swieta:events", events.slice(0, 10));
}

function hero({ icon = "🎄", eyebrow = "", title, text = "", budget = null }) {
  return `
    <header class="hero">
      <div class="hero-icon" aria-hidden="true">${icon}</div>
      ${eyebrow ? `<span class="eyebrow">${esc(eyebrow)}</span>` : ""}
      <h1>${esc(title)}</h1>
      ${text ? `<p>${esc(text)}</p>` : ""}
      ${budget === null ? "" : budgetPill(budget)}
    </header>`;
}

function budgetPill(budget) {
  return `<div class="budget" data-budget ${budget ? "" : "hidden"}>💰 Budżet na prezent:
    <span data-budget-value>${esc(budget)}</span></div>`;
}

/** Odświeża budżet w nagłówku bez przerysowywania strony (organizator może go zmienić w każdej chwili). */
function updateBudget(budget) {
  document.querySelectorAll("[data-budget]").forEach((el) => {
    el.hidden = !budget;
    el.querySelector("[data-budget-value]").textContent = budget || "";
  });
}

const isSurprise = (wish) => wish?.surprise === true;

function renderMessage({ icon, title, text }) {
  document.title = `${title} – Świąteczne Losowanie`;
  $app.innerHTML = `
    ${hero({ icon, title })}
    <section class="card candy center">
      <p>${esc(text)}</p>
      <p><a class="btn outline" href="${esc(baseUrl())}">Strona główna</a></p>
    </section>`;
}

function renderLoading() {
  $app.innerHTML = `<div class="loading"><div class="loading-icon">❄️</div><p>Ładowanie…</p></div>`;
}

/** Zapisuje dużo operacji w małych paczkach (limity reguł bezpieczeństwa Firestore). */
async function commitChunked(operations, chunkSize = 8) {
  for (let i = 0; i < operations.length; i += chunkSize) {
    const batch = writeBatch(db);
    operations.slice(i, i + chunkSize).forEach((apply) => apply(batch));
    await batch.commit();
  }
}

/* ------------------------------------------------------------------ */
/* Router                                                             */
/* ------------------------------------------------------------------ */

let cleanups = [];
let routeSeq = 0;

function route() {
  cleanups.forEach((fn) => fn());
  cleanups = [];
  const seq = ++routeSeq;
  const ctx = {
    /** false, gdy użytkownik przeszedł już do innego widoku */
    alive: () => seq === routeSeq,
    onCleanup: (fn) => cleanups.push(fn),
  };

  window.scrollTo(0, 0);

  if (!isConfigured) {
    renderMessage({
      icon: "🛠️",
      title: "Jeszcze chwilka…",
      text: "Aplikacja nie została jeszcze połączona z Firebase. Uzupełnij plik firebase-config.js (instrukcja w README).",
    });
    return;
  }

  const params = new URLSearchParams(location.hash.slice(1));
  const eventId = params.get("e");
  const adminToken = params.get("a");
  const memberToken = params.get("m");

  let view;
  if (eventId && adminToken) view = adminView(ctx, eventId, adminToken);
  else if (eventId && memberToken) view = memberView(ctx, eventId, memberToken);
  else view = homeView(ctx);

  Promise.resolve(view).catch((err) => {
    if (!ctx.alive()) return;
    console.error(err);
    renderMessage({
      icon: "🌨️",
      title: "Ups, zawiało…",
      text: "Nie udało się wczytać danych. Sprawdź połączenie z internetem i odśwież stronę.",
    });
  });
}

window.addEventListener("hashchange", route);

/* ------------------------------------------------------------------ */
/* Strona główna – tworzenie losowania                                */
/* ------------------------------------------------------------------ */

function homeView() {
  document.title = "Świąteczne Losowanie 🎄";
  const saved = store.get("swieta:events", []);

  $app.innerHTML = `
    ${hero({
      icon: "🎄",
      title: "Świąteczne Losowanie",
      text: "Rodzinna wymiana prezentów: każdy wpisuje 2 życzenia i losuje 2 osoby, dla których zostaje Mikołajem.",
    })}

    <section class="card candy">
      <h2>Zorganizuj losowanie</h2>
      <form id="create-form" autocomplete="off">
        <div class="field">
          <label for="ev-name">Nazwa wydarzenia</label>
          <input id="ev-name" name="name" type="text" maxlength="80" required
                 placeholder="np. Wigilia u Kowalskich 2026">
        </div>
        <div class="field">
          <label for="ev-budget">Budżet na jeden prezent <span class="opt">(opcjonalnie)</span></label>
          <input id="ev-budget" name="budget" type="text" maxlength="60" placeholder="np. do 100 zł">
        </div>
        <button class="btn primary block" type="submit">Utwórz losowanie 🎁</button>
      </form>
    </section>

    ${
      saved.length
        ? `<section class="card">
            <h2>Twoje losowania</h2>
            <p class="muted">Utworzone na tym urządzeniu:</p>
            ${saved
              .map(
                (e) => `<p><a class="btn outline block" href="#e=${esc(e.eventId)}&a=${esc(e.adminToken)}">
                  🔑 ${esc(e.name)}</a></p>`,
              )
              .join("")}
          </section>`
        : ""
    }

    <section class="card">
      <h2>Jak to działa?</h2>
      <ol class="steps">
        <li>Organizator dodaje wszystkich członków rodziny i wysyła każdemu osobisty link.</li>
        <li>Każdy wpisuje 2 prezenty, o których marzy.</li>
        <li>Organizator uruchamia losowanie – każdy dostaje 2 osoby do obdarowania.</li>
        <li>Rezerwujesz prezent, który kupisz, żeby drugi Mikołaj nie kupił tego samego.</li>
      </ol>
    </section>

    <p class="footnote">Masz zaproszenie? Otwórz link otrzymany od organizatora.</p>`;

  const form = document.getElementById("create-form");
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const name = form.name.value.trim();
    const budget = form.budget.value.trim();
    if (!name) return;
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      const eventId = randomId(12);
      const adminToken = randomId(24);
      await ensureAuth();
      await setDoc(doc(db, "events", eventId), {
        name,
        budget,
        status: "collecting",
        adminHash: await sha256Hex(adminToken),
        createdAt: serverTimestamp(),
      });
      rememberEvent(eventId, adminToken, name);
      location.hash = `e=${eventId}&a=${adminToken}`;
    } catch (err) {
      button.disabled = false;
      reportError(err);
    }
  });
}

/* ------------------------------------------------------------------ */
/* Panel organizatora                                                 */
/* ------------------------------------------------------------------ */

async function adminView(ctx, eventId, adminToken) {
  renderLoading();
  const uid = await ensureAuth();
  const eventRef = doc(db, "events", eventId);
  const membersRef = collection(eventRef, "members");

  const eventSnap = await getDoc(eventRef);
  if (!ctx.alive()) return;
  if (!eventSnap.exists()) {
    renderMessage({ icon: "🧐", title: "Nie ma takiego losowania", text: "Sprawdź, czy link jest kompletny." });
    return;
  }

  // Okazujemy token organizatora – reguły porównują jego skrót z zapisanym w wydarzeniu.
  try {
    await setDoc(doc(eventRef, "admins", uid), { token: adminToken });
  } catch (err) {
    if (!ctx.alive()) return;
    if (err.code !== "permission-denied") throw err;
    renderMessage({
      icon: "🔒",
      title: "Nieprawidłowy link organizatora",
      text: "Ten link nie daje dostępu do panelu organizatora. Sprawdź, czy został skopiowany w całości.",
    });
    return;
  }
  if (!ctx.alive()) return;

  const state = { event: eventSnap.data(), members: [], membersLoaded: false, busy: false };
  rememberEvent(eventId, adminToken, state.event.name);
  document.title = `${state.event.name} – panel organizatora`;

  $app.innerHTML = `
    ${hero({ icon: "🎅", eyebrow: "Panel organizatora", title: state.event.name, budget: state.event.budget })}

    <section class="card candy" id="a-status"></section>

    <section class="card">
      <h2>Uczestnicy</h2>
      <form id="add-form" autocomplete="off">
        <label for="add-name">Dodaj osobę</label>
        <div class="add-row">
          <input id="add-name" type="text" maxlength="40" placeholder="np. Babcia Krysia" enterkeyhint="done">
          <button class="btn green" type="submit">Dodaj</button>
        </div>
      </form>
      <ul class="members" id="a-members"></ul>
    </section>

    <section class="card">
      <h2>💰 Budżet</h2>
      <form id="budget-form" autocomplete="off">
        <label for="budget-input">Budżet na jeden prezent <span class="opt">(opcjonalnie)</span></label>
        <div class="add-row">
          <input id="budget-input" type="text" maxlength="60" placeholder="np. do 100 zł" enterkeyhint="done"
                 value="${esc(state.event.budget)}">
          <button class="btn green" type="submit">Zapisz</button>
        </div>
        <p class="muted" style="margin:8px 0 0">Możesz go zmienić w każdej chwili – uczestnicy od razu zobaczą nową kwotę.</p>
      </form>
    </section>

    <section class="card">
      <h2>🔑 Twój link organizatora</h2>
      <p class="muted">Zachowaj go i nikomu nie wysyłaj – tylko tym linkiem wrócisz do tego panelu.</p>
      <div class="linkbox">
        <input type="text" readonly value="${esc(adminLink(eventId, adminToken))}" aria-label="Link organizatora">
        <button class="btn outline" type="button" id="copy-admin">Kopiuj</button>
      </div>
    </section>

    <section class="card" id="a-danger" hidden>
      <details class="more">
        <summary>Coś poszło nie tak?</summary>
        <p class="muted">Możesz unieważnić wyniki i wrócić do zbierania życzeń. Obecne wyniki losowania
          i rezerwacje prezentów zostaną usunięte.</p>
        <button class="btn danger-ghost block" type="button" id="reset-draw">Cofnij losowanie</button>
      </details>
    </section>`;

  const $status = document.getElementById("a-status");
  const $members = document.getElementById("a-members");
  const $addForm = document.getElementById("add-form");
  const $addName = document.getElementById("add-name");
  const $danger = document.getElementById("a-danger");
  const $budgetForm = document.getElementById("budget-form");
  const $budgetInput = document.getElementById("budget-input");
  let syncedBudget = state.event.budget || "";

  function render() {
    const { event, members, busy } = state;

    // budżet: nagłówek zawsze aktualny, pole formularza tylko gdy organizator go właśnie nie edytuje
    updateBudget(event.budget);
    const budget = event.budget || "";
    if (budget !== syncedBudget) {
      if (document.activeElement !== $budgetInput && $budgetInput.value.trim() === syncedBudget) {
        $budgetInput.value = budget;
      }
      syncedBudget = budget;
    }
    const total = members.length;
    const ready = members.filter(isReady).length;
    const waiting = members.filter((m) => !isReady(m)).map((m) => m.name);
    const collecting = event.status === "collecting";

    $addForm.hidden = !collecting;
    $danger.hidden = event.status !== "drawn" || busy;

    // --- karta statusu ---
    if (busy || event.status === "drawing") {
      $status.innerHTML = busy
        ? `<h2>Renifery mieszają losy…</h2><p class="center" style="font-size:40px">🦌🎲</p>
           <p class="muted center">Nie zamykaj tej strony.</p>`
        : `<h2>Losowanie przerwane</h2>
           <div class="banner warn"><span class="banner-icon">⚠️</span>
             <span>Poprzednie losowanie nie zostało dokończone (np. zerwało się połączenie).</span></div>
           <button class="btn primary block" type="button" data-act="draw">🎲 Dokończ losowanie</button>
           <p></p>
           <button class="btn ghost block" type="button" data-act="reset">Wróć do zbierania życzeń</button>`;
    } else if (event.status === "drawn") {
      $status.innerHTML = `
        <h2>🎉 Losowanie zakończone!</h2>
        <p>Daj znać rodzinie – każdy pod <strong>swoim linkiem</strong> zobaczy, komu robi prezenty
          i co te osoby chciałyby dostać.</p>
        <p class="muted">Ty też zajrzyj pod swój link uczestnika. Tutaj wyniki są ukryte, żeby nie psuć niespodzianki. 🤫</p>`;
    } else {
      let hint = "";
      if (total < MIN_MEMBERS) {
        hint = `Dodaj co najmniej ${MIN_MEMBERS} osoby, żeby można było losować.`;
      } else if (waiting.length) {
        hint = `Czekamy jeszcze na: ${waiting.join(", ")}.`;
      } else {
        hint = "Wszyscy gotowi – można losować!";
      }
      const canDraw = total >= MIN_MEMBERS && waiting.length === 0;
      $status.innerHTML = `
        <h2>Przygotowania</h2>
        <ol class="steps">
          <li>Dodaj wszystkich uczestników – <strong>siebie też!</strong></li>
          <li>Wyślij każdemu jego osobisty link.</li>
          <li>Gdy wszyscy wpiszą życzenia, uruchom losowanie.</li>
        </ol>
        <p style="margin-top:14px"><strong>Życzenia wpisało ${ready} z ${total} osób</strong></p>
        <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${ready}">
          <span style="width:${total ? Math.round((ready / total) * 100) : 0}%"></span>
        </div>
        <button class="btn primary block" type="button" data-act="draw" ${canDraw ? "" : "disabled"}>
          🎲 Rozpocznij losowanie</button>
        <p class="muted center" style="margin-top:10px" id="draw-hint">${esc(hint)}</p>`;
    }

    // --- lista uczestników ---
    if (!state.membersLoaded) {
      $members.innerHTML = `<li class="empty">Ładowanie…</li>`;
    } else if (!total) {
      $members.innerHTML = `<li class="empty">Nikogo tu jeszcze nie ma. Zacznij od dodania siebie! 👆</li>`;
    } else {
      $members.innerHTML = members
        .map(
          (m) => `
          <li class="member" data-id="${esc(m.id)}">
            <div class="member-main">
              <span class="member-name">${esc(m.name)}</span>
              ${
                isReady(m)
                  ? `<span class="chip ok">✅ Życzenia wpisane</span>`
                  : `<span class="chip wait">⏳ Czeka</span>`
              }
              ${
                collecting
                  ? `<button class="member-remove" type="button" data-act="remove"
                       aria-label="Usuń: ${esc(m.name)}" title="Usuń">✕</button>`
                  : ""
              }
            </div>
            <div class="member-actions">
              <button class="btn small green" type="button" data-act="share">📨 Wyślij link</button>
              <button class="btn small outline" type="button" data-act="copy">Kopiuj</button>
              <a class="btn small outline" href="${esc(memberLink(eventId, m.id))}" target="_blank" rel="noopener">Otwórz</a>
            </div>
          </li>`,
        )
        .join("");
    }
  }

  function invitation(member) {
    const link = memberLink(eventId, member.id);
    return state.event.status === "drawn"
      ? `${member.name}, losowanie „${state.event.name}” zakończone! 🎅 Sprawdź, komu robisz prezenty:\n${link}`
      : `Cześć ${member.name}! 🎄 Zapraszam na rodzinne losowanie prezentów „${state.event.name}”. ` +
          `Wpisz tutaj swoje 2 wymarzone prezenty:\n${link}`;
  }

  async function addMember(name) {
    if (state.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
      toast("Taka osoba już jest na liście – dopisz np. nazwisko albo przydomek.", true);
      return;
    }
    await setDoc(doc(membersRef, randomId(16)), {
      name,
      pid: randomId(10),
      wishes: [],
      recipients: [],
      order: Date.now(),
    });
  }

  async function runDraw() {
    await updateDoc(eventRef, { status: "drawing" }); // blokuje edycję życzeń
    const snap = await getDocsFromServer(membersRef);
    const members = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (members.length < MIN_MEMBERS || !members.every(isReady)) {
      await updateDoc(eventRef, { status: "collecting" });
      toast("Nie wszyscy wpisali jeszcze życzenia.", true);
      return;
    }

    // Sprzątamy ewentualne pozostałości po przerwanym losowaniu.
    const leftovers = await getDocsFromServer(collection(eventRef, "giftlists"));
    await commitChunked(leftovers.docs.map((d) => (batch) => batch.delete(d.ref)));

    const assignment = drawAssignments(members.length);
    if (!isValidAssignment(assignment)) throw new Error("Nieprawidłowy wynik losowania");
    const listIds = members.map(() => randomId(20));

    const operations = [];
    members.forEach((m, i) =>
      operations.push((batch) =>
        batch.set(doc(eventRef, "giftlists", listIds[i]), {
          name: m.name,
          wishes: m.wishes,
          claims: { 0: null, 1: null },
        }),
      ),
    );
    members.forEach((m, i) =>
      operations.push((batch) =>
        batch.update(doc(membersRef, m.id), { recipients: assignment[i].map((j) => listIds[j]) }),
      ),
    );
    await commitChunked(operations);

    // Dopiero ta zmiana "publikuje" wyniki uczestnikom.
    await updateDoc(eventRef, { status: "drawn", drawnAt: serverTimestamp() });
    toast("Losowanie zakończone! 🎉");
  }

  async function resetDraw() {
    await updateDoc(eventRef, { status: "collecting" });
    const [members, lists] = await Promise.all([
      getDocsFromServer(membersRef),
      getDocsFromServer(collection(eventRef, "giftlists")),
    ]);
    await commitChunked([
      ...members.docs.map((d) => (batch) => batch.update(d.ref, { recipients: [] })),
      ...lists.docs.map((d) => (batch) => batch.delete(d.ref)),
    ]);
    toast("Losowanie cofnięte – można znów edytować życzenia.");
  }

  async function withBusy(fn) {
    if (state.busy) return;
    state.busy = true;
    render();
    try {
      await fn();
    } catch (err) {
      reportError(err);
    } finally {
      state.busy = false;
      if (ctx.alive()) render();
    }
  }

  const confirmReset = () =>
    confirm(
      "Na pewno cofnąć losowanie?\n\nObecne wyniki i rezerwacje prezentów zostaną usunięte, " +
        "a po ponownym losowaniu każdy może dostać inne osoby.",
    );

  $addForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const name = $addName.value.trim().replace(/\s+/g, " ");
    if (!name) return;
    $addName.value = "";
    $addName.focus();
    try {
      await addMember(name);
    } catch (err) {
      reportError(err);
    }
  });

  $budgetForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const budget = $budgetInput.value.trim().replace(/\s+/g, " ");
    const button = $budgetForm.querySelector("button");
    button.disabled = true;
    try {
      await updateDoc(eventRef, { budget });
      $budgetInput.value = budget;
      $budgetInput.blur();
      toast(budget ? `Budżet zapisany: ${budget} 💰` : "Budżet usunięty.");
    } catch (err) {
      reportError(err);
    } finally {
      button.disabled = false;
    }
  });

  $status.addEventListener("click", (ev) => {
    const act = ev.target.closest("[data-act]")?.dataset.act;
    if (act === "draw") {
      if (
        state.event.status === "collecting" &&
        !confirm(
          "Rozpocząć losowanie?\n\nPo losowaniu nie będzie już można zmieniać życzeń ani listy uczestników.",
        )
      ) {
        return;
      }
      withBusy(runDraw);
    } else if (act === "reset" && confirmReset()) {
      withBusy(resetDraw);
    }
  });

  document.getElementById("reset-draw").addEventListener("click", () => {
    if (confirmReset()) withBusy(resetDraw);
  });

  $members.addEventListener("click", async (ev) => {
    const button = ev.target.closest("button[data-act]");
    if (!button) return;
    const id = button.closest("[data-id]").dataset.id;
    const member = state.members.find((m) => m.id === id);
    if (!member) return;
    try {
      if (button.dataset.act === "share") {
        await shareMessage(invitation(member));
      } else if (button.dataset.act === "copy") {
        await copyText(memberLink(eventId, member.id));
        toast(`Skopiowano link: ${member.name} 📋`);
      } else if (button.dataset.act === "remove") {
        if (confirm(`Usunąć osobę „${member.name}” z losowania? Jej link przestanie działać.`)) {
          await deleteDoc(doc(membersRef, member.id));
        }
      }
    } catch (err) {
      reportError(err);
    }
  });

  document.getElementById("copy-admin").addEventListener("click", async () => {
    await copyText(adminLink(eventId, adminToken));
    toast("Skopiowano link organizatora 🔑");
  });

  const onError = (err) => ctx.alive() && reportError(err);
  ctx.onCleanup(
    onSnapshot(
      eventRef,
      (snap) => {
        if (!snap.exists()) return;
        state.event = snap.data();
        render();
      },
      onError,
    ),
  );
  ctx.onCleanup(
    onSnapshot(
      membersRef,
      (snap) => {
        state.members = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (a.order || 0) - (b.order || 0));
        state.membersLoaded = true;
        render();
      },
      onError,
    ),
  );

  render();
}

/* ------------------------------------------------------------------ */
/* Widok uczestnika                                                   */
/* ------------------------------------------------------------------ */

async function memberView(ctx, eventId, memberToken) {
  renderLoading();
  await ensureAuth();
  const eventRef = doc(db, "events", eventId);
  const memberRef = doc(eventRef, "members", memberToken);

  const state = {
    event: null,
    member: null,
    lists: {}, // listId -> dane listy życzeń wylosowanej osoby
    phase: null, // co jest aktualnie narysowane
  };
  let listUnsubs = [];
  let subscribedLists = "";
  ctx.onCleanup(() => listUnsubs.forEach((fn) => fn()));

  const listRef = (listId) => doc(eventRef, "giftlists", listId);
  // per uczestnik: na wspólnym telefonie każdy "rozpakowuje" swoje karty osobno
  const revealedKey = (listId) => `swieta:revealed:${memberToken}:${listId}`;

  function subscribeLists() {
    const ids = state.event.status === "drawn" ? state.member.recipients || [] : [];
    if (ids.join() === subscribedLists) return;
    subscribedLists = ids.join();
    listUnsubs.forEach((fn) => fn());
    state.lists = {};
    listUnsubs = ids.map((id) =>
      onSnapshot(
        listRef(id),
        (snap) => {
          state.lists[id] = snap.exists() ? snap.data() : null;
          render();
        },
        (err) => ctx.alive() && reportError(err),
      ),
    );
  }

  function render() {
    if (!ctx.alive() || !state.event || state.member === null) return;

    if (state.member === false) {
      state.phase = "missing";
      renderMessage({
        icon: "🧐",
        title: "Ten link nie działa",
        text: "Nie znaleziono takiego uczestnika. Poproś organizatora o nowy link.",
      });
      return;
    }

    subscribeLists();
    const status = state.event.status;
    document.title = `${state.event.name} – ${state.member.name}`;

    if (status === "drawn") renderDrawn();
    else if (status === "drawing") renderDrawing();
    else renderCollecting();
    updateBudget(state.event.budget);
  }

  /* --- etap 1: list do Mikołaja --- */

  function renderCollecting() {
    const { event, member } = state;
    const saved = isReady(member);

    if (state.phase !== "collecting") {
      state.phase = "collecting";
      const wishes = saved ? member.wishes : [{}, {}];
      const examples = ["np. Ciepłe kapcie w renifery", "np. Gra planszowa dla całej rodziny"];
      const kind = (i) => (isSurprise(wishes[i]) ? "surprise" : "gift");
      $app.innerHTML = `
        ${hero({
          icon: "💌",
          eyebrow: event.name,
          title: `Cześć, ${member.name}!`,
          text: "Napisz list do Mikołaja – wpisz 2 prezenty, o których marzysz, albo daj się zaskoczyć.",
          budget: event.budget,
        })}
        <section class="card candy">
          <div id="m-banner"></div>
          <form id="wish-form" autocomplete="off">
            ${[0, 1]
              .map(
                (i) => `
              <fieldset class="wish" data-wish="${i}" data-kind="${kind(i)}">
                <legend>🎁 Prezent nr ${i + 1}</legend>
                <div class="kind-switch" role="radiogroup" aria-label="Rodzaj prezentu nr ${i + 1}">
                  <input type="radio" id="wish-kind-${i}-gift" name="wish-kind-${i}" value="gift"
                         ${kind(i) === "gift" ? "checked" : ""}>
                  <label for="wish-kind-${i}-gift"><span class="kind-emoji" aria-hidden="true">🎁</span>Wiem, co chcę</label>
                  <input type="radio" id="wish-kind-${i}-surprise" name="wish-kind-${i}" value="surprise"
                         ${kind(i) === "surprise" ? "checked" : ""}>
                  <label for="wish-kind-${i}-surprise"><span class="kind-emoji" aria-hidden="true">✨</span>Niespodzianka</label>
                </div>
                <p class="surprise-info only-surprise">Mikołaj sam wymyśli prezent. Możesz mu podpowiedzieć,
                  co lubisz – ale nie musisz. 😉</p>
                <div class="field only-gift">
                  <label for="wish-title-${i}">Co to takiego?</label>
                  <input id="wish-title-${i}" type="text" maxlength="120"
                         placeholder="${examples[i]}" value="${esc(isSurprise(wishes[i]) ? "" : wishes[i].title)}">
                </div>
                <div class="field">
                  <label for="wish-note-${i}">
                    <span class="only-gift">Szczegóły lub link</span><span class="only-surprise">Podpowiedź dla Mikołaja</span>
                    <span class="opt">(opcjonalnie)</span></label>
                  <textarea id="wish-note-${i}" maxlength="500" rows="2"
                            data-placeholder-gift="rozmiar, kolor, link do sklepu…"
                            data-placeholder-surprise="np. lubię kryminały, dobrą kawę i ciepłe skarpety"
                            placeholder="${kind(i) === "surprise" ? "np. lubię kryminały, dobrą kawę i ciepłe skarpety" : "rozmiar, kolor, link do sklepu…"}"
                            >${esc(wishes[i].note)}</textarea>
                </div>
              </fieldset>`,
              )
              .join("")}
            <button class="btn primary block" type="submit" id="wish-submit"></button>
          </form>
        </section>
        <p class="footnote">Gdy wszyscy wpiszą życzenia, organizator uruchomi losowanie.
          Wróć wtedy pod ten sam link – zobaczysz tu, komu robisz prezenty. 🎅</p>`;

      const form = document.getElementById("wish-form");
      form.addEventListener("change", (ev) => {
        if (!ev.target.matches("input[type=radio]")) return;
        const fieldset = ev.target.closest("fieldset");
        fieldset.dataset.kind = ev.target.value;
        const note = fieldset.querySelector("textarea");
        note.placeholder = note.dataset[ev.target.value === "surprise" ? "placeholderSurprise" : "placeholderGift"];
      });
      form.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const wishesToSave = [0, 1].map((i) => {
          const surprise = document.getElementById(`wish-kind-${i}-surprise`).checked;
          return {
            title: surprise ? "" : document.getElementById(`wish-title-${i}`).value.trim(),
            note: document.getElementById(`wish-note-${i}`).value.trim(),
            surprise,
          };
        });
        const missing = wishesToSave.findIndex((w) => !w.surprise && !w.title);
        if (missing !== -1) {
          toast(`Wpisz prezent nr ${missing + 1} – albo wybierz niespodziankę ✨`, true);
          document.getElementById(`wish-title-${missing}`).focus();
          return;
        }
        const button = document.getElementById("wish-submit");
        button.disabled = true;
        try {
          await updateDoc(memberRef, { wishes: wishesToSave, updatedAt: serverTimestamp() });
          toast("List wysłany do Mikołaja! 💌");
          document.activeElement?.blur();
          window.scrollTo({ top: 0, behavior: "smooth" });
        } catch (err) {
          if (err.code === "permission-denied") {
            reportError(err, "Losowanie właśnie się zaczęło – życzeń nie można już zmieniać.");
          } else {
            reportError(err);
          }
        } finally {
          button.disabled = false;
        }
      });
    }

    // Te fragmenty odświeżamy bez przerysowywania formularza (żeby nie zgubić wpisywanego tekstu).
    document.getElementById("m-banner").innerHTML = saved
      ? `<div class="banner"><span class="banner-icon">✅</span>
           <span>List dotarł do Mikołaja! Możesz go poprawiać aż do losowania.</span></div>`
      : "";
    document.getElementById("wish-submit").textContent = saved ? "Zapisz zmiany" : "Wyślij list do Mikołaja 💌";
  }

  /* --- etap 2: trwa losowanie --- */

  function renderDrawing() {
    if (state.phase === "drawing") return;
    state.phase = "drawing";
    $app.innerHTML = `
      ${hero({ icon: "🦌", eyebrow: state.event.name, title: "Renifery mieszają losy…" })}
      <section class="card candy center">
        <p>Losowanie właśnie trwa. Ta strona odświeży się sama, gdy wyniki będą gotowe.</p>
      </section>`;
  }

  /* --- etap 3: wyniki --- */

  function ownWishesCard() {
    const wishes = state.member.wishes || [];
    return `
      <section class="card">
        <details class="more">
          <summary>Twój list do Mikołaja</summary>
          <ol class="own-wishes">
            ${wishes
              .map(
                (w) =>
                  `<li><strong>${isSurprise(w) ? "✨ Niespodzianka" : esc(w.title)}</strong>${
                    w.note
                      ? `<br><span class="muted">${isSurprise(w) ? "Podpowiedź: " : ""}${linkify(w.note)}</span>`
                      : ""
                  }</li>`,
              )
              .join("")}
          </ol>
        </details>
      </section>`;
  }

  function recipientCard(listId, index, justRevealed) {
    const list = state.lists[listId];
    if (list === undefined) {
      return `<section class="card candy center"><p class="muted">Ładowanie…</p></section>`;
    }
    if (list === null) {
      return `<section class="card candy center"><p class="muted">Nie udało się wczytać tej osoby. Odśwież stronę.</p></section>`;
    }
    if (!store.get(revealedKey(listId), false)) {
      return `
        <button class="gift-cover" type="button" data-reveal="${esc(listId)}">
          <span class="gift-emoji" aria-hidden="true">🎁</span>
          <span class="gift-text">Dotknij, aby odkryć ${index === 0 ? "pierwszą" : "drugą"} osobę</span>
        </button>`;
    }

    const myPid = state.member.pid;
    const claims = list.claims || {};
    return `
      <section class="card candy recipient${justRevealed ? " reveal" : ""}">
        <p class="recipient-label">Robisz prezent dla</p>
        <h2>${esc(list.name)}</h2>
        <ul class="wishlist">
          ${(list.wishes || [])
            .map((w, i) => {
              const claim = claims[i] ?? null;
              const mine = claim === myPid;
              const taken = claim && !mine;
              const surprise = isSurprise(w);
              return `
              <li class="wish-item${surprise ? " surprise" : ""}${mine ? " mine" : ""}${taken ? " taken" : ""}">
                ${
                  surprise
                    ? `<p class="wish-title">✨ Niespodzianka</p>
                       <p class="wish-note">Zaskocz mnie! Wymyśl coś od siebie.</p>
                       ${w.note ? `<p class="wish-note"><strong>Podpowiedź:</strong> ${linkify(w.note)}</p>` : ""}`
                    : `<p class="wish-title">${esc(w.title)}</p>
                       ${w.note ? `<p class="wish-note">${linkify(w.note)}</p>` : ""}`
                }
                <div class="wish-actions">
                ${
                  mine
                    ? `<p class="wish-state">✅ ${surprise ? "Ty przygotowujesz tę niespodziankę" : "Ty kupujesz ten prezent"}</p>
                       <button class="btn small outline" type="button" data-claim="${esc(listId)}" data-index="${i}">
                         Jednak nie – zwolnij</button>`
                    : taken
                      ? `<p class="wish-state">🔒 Zarezerwowane przez drugiego Mikołaja</p>`
                      : `<button class="btn green block" type="button" data-claim="${esc(listId)}" data-index="${i}">
                           ${surprise ? "✨ Przygotuję niespodziankę" : "🎁 Kupię ten prezent"}</button>`
                }
                </div>
              </li>`;
            })
            .join("")}
        </ul>
      </section>`;
  }

  let justRevealed = null;

  function renderDrawn() {
    const { event, member } = state;
    const recipients = member.recipients || [];

    if (state.phase !== "drawn") {
      state.phase = "drawn";
      $app.innerHTML = `
        ${hero({
          icon: "🎅",
          eyebrow: event.name,
          title: `Ho, ho, ho, ${member.name}!`,
          text: "Losowanie zakończone. W tym roku jesteś Mikołajem dla dwóch osób:",
          budget: event.budget,
        })}
        <div id="m-recipients"></div>
        <p class="footnote">Każdy dostaje prezenty od dwóch Mikołajów. Zarezerwuj ten, który kupisz –
          drugi Mikołaj zobaczy, że jest zajęty, i wybierze inny. Ciii… 🤫</p>
        <div id="m-own"></div>`;

      document.getElementById("m-recipients").addEventListener("click", async (ev) => {
        const reveal = ev.target.closest("[data-reveal]");
        if (reveal) {
          store.set(revealedKey(reveal.dataset.reveal), true);
          justRevealed = reveal.dataset.reveal;
          render();
          justRevealed = null;
          return;
        }
        const claimButton = ev.target.closest("[data-claim]");
        if (claimButton) {
          claimButton.disabled = true;
          try {
            const result = await toggleClaim(claimButton.dataset.claim, Number(claimButton.dataset.index));
            if (result === "taken") toast("Ktoś był szybszy – ten prezent jest już zarezerwowany.", true);
            else if (result === "claimed") toast("Zarezerwowano! 🎁");
            else toast("Rezerwacja zwolniona.");
          } catch (err) {
            reportError(err);
            claimButton.disabled = false;
          }
        }
      });
    }

    document.getElementById("m-recipients").innerHTML = recipients.length
      ? recipients.map((id, i) => recipientCard(id, i, id === justRevealed)).join("")
      : `<section class="card candy center"><p class="muted">Ładowanie wyników…</p></section>`;
    document.getElementById("m-own").innerHTML = ownWishesCard();
  }

  /** Rezerwuje prezent (albo zwalnia własną rezerwację). Jedna rezerwacja na osobę. */
  function toggleClaim(listId, index) {
    const myPid = state.member.pid;
    return runTransaction(db, async (tx) => {
      const snap = await tx.get(listRef(listId));
      const current = snap.data().claims || {};
      const claims = { 0: current[0] ?? null, 1: current[1] ?? null };
      const other = 1 - index;
      let result;
      if (claims[index] === myPid) {
        claims[index] = null;
        result = "released";
      } else if (claims[index]) {
        return "taken";
      } else {
        claims[index] = myPid;
        if (claims[other] === myPid) claims[other] = null;
        result = "claimed";
      }
      tx.update(listRef(listId), { claims });
      return result;
    });
  }

  const onError = (err) => ctx.alive() && reportError(err);
  ctx.onCleanup(
    onSnapshot(
      eventRef,
      (snap) => {
        if (!snap.exists()) {
          if (ctx.alive()) {
            renderMessage({
              icon: "🧐",
              title: "Nie ma takiego losowania",
              text: "Sprawdź, czy link jest kompletny, albo poproś organizatora o nowy.",
            });
          }
          return;
        }
        state.event = snap.data();
        render();
      },
      onError,
    ),
  );
  ctx.onCleanup(
    onSnapshot(
      memberRef,
      (snap) => {
        state.member = snap.exists() ? snap.data() : false;
        render();
      },
      onError,
    ),
  );
}

/* ------------------------------------------------------------------ */
/* Śnieg i start                                                      */
/* ------------------------------------------------------------------ */

function letItSnow() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const snow = document.getElementById("snow");
  const flakes = ["❄", "❅", "•", "•", "•"];
  for (let i = 0; i < 26; i++) {
    const flake = document.createElement("span");
    const duration = 9 + Math.random() * 12;
    flake.textContent = flakes[i % flakes.length];
    flake.style.left = `${Math.random() * 100}%`;
    flake.style.fontSize = `${8 + Math.random() * 14}px`;
    flake.style.opacity = (0.25 + Math.random() * 0.5).toFixed(2);
    flake.style.setProperty("--drift", `${Math.round(Math.random() * 80 - 40)}px`);
    flake.style.animationDuration = `${duration.toFixed(1)}s`;
    flake.style.animationDelay = `${(-Math.random() * duration).toFixed(1)}s`;
    snow.appendChild(flake);
  }
}

letItSnow();
route();
