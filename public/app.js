import {
  db,
  ensureAuth,
  isConfigured,
  doc,
  collection,
  getDoc,
  getDocFromServer,
  getDocsFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  runTransaction,
  serverTimestamp,
} from "./firebase.js";
import {
  drawAssignments,
  isValidAssignment,
  randomId,
  minMembers,
  MIN_GIFTS,
  MAX_GIFTS,
  DEFAULT_GIFTS,
} from "./draw.js";
import { t, getLang, setLang, LANGS } from "./i18n.js";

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

const range = (n) => Array.from({ length: n }, (_, i) => i);

let toastTimer;
function toast(message, isError = false) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.className = `toast show${isError ? " error" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = "toast"), isError ? 5000 : 2800);
}

function reportError(err, message = t("genericError")) {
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
  toast(t("copiedMessage"));
}

const baseUrl = () => `${location.origin}${location.pathname}`;
const adminLink = (eventId, adminToken) => `${baseUrl()}#e=${eventId}&a=${adminToken}`;
const memberLink = (eventId, memberToken) => `${baseUrl()}#e=${eventId}&m=${memberToken}`;

/** Liczba prezentów na osobę w wydarzeniu (starsze wydarzenia nie mają tego pola → 2). */
function giftCountOf(event) {
  const k = Number(event?.giftCount ?? DEFAULT_GIFTS);
  return Number.isInteger(k) && k >= MIN_GIFTS && k <= MAX_GIFTS ? k : DEFAULT_GIFTS;
}

const wishCount = (member) => (Array.isArray(member.wishes) ? member.wishes.length : 0);
const isReady = (member, k) => wishCount(member) >= k;
const isSurprise = (wish) => wish?.surprise === true;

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
  return `<div class="budget" data-budget ${budget ? "" : "hidden"}>${esc(t("budgetPill"))}
    <span data-budget-value>${esc(budget)}</span></div>`;
}

/** Odświeża budżet w nagłówku bez przerysowywania strony (organizator może go zmienić w każdej chwili). */
function updateBudget(budget) {
  document.querySelectorAll("[data-budget]").forEach((el) => {
    el.hidden = !budget;
    el.querySelector("[data-budget-value]").textContent = budget || "";
  });
}

function setTitle(title) {
  document.title = title ? `${title} – ${t("appName")}` : `${t("appName")} 🎄`;
}

function renderMessage({ icon, title, text }) {
  setTitle(title);
  $app.innerHTML = `
    ${hero({ icon, title })}
    <section class="card candy center">
      <p>${esc(text)}</p>
      <p><a class="btn outline" href="${esc(baseUrl())}">${esc(t("homePage"))}</a></p>
    </section>`;
}

function renderLoading() {
  $app.innerHTML = `<div class="loading"><div class="loading-icon">❄️</div><p>${esc(t("loading"))}</p></div>`;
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
/* Język                                                              */
/* ------------------------------------------------------------------ */

function applyLanguage() {
  document.documentElement.lang = getLang();
  document.getElementById("footer").textContent = t("footer");
  const nav = document.getElementById("lang-switch");
  nav.setAttribute("aria-label", t("langGroup"));
  nav.innerHTML = LANGS.map(
    (lang) =>
      `<button type="button" data-lang="${lang}" aria-pressed="${lang === getLang()}"
               lang="${lang}">${lang.toUpperCase()}</button>`,
  ).join("");
}

document.getElementById("lang-switch").addEventListener("click", (ev) => {
  const lang = ev.target.closest("[data-lang]")?.dataset.lang;
  if (!lang || lang === getLang()) return;
  setLang(lang);
  applyLanguage();
  route({ keepScroll: true });
});

/* ------------------------------------------------------------------ */
/* Router                                                             */
/* ------------------------------------------------------------------ */

let cleanups = [];
let routeSeq = 0;

function route({ keepScroll = false } = {}) {
  cleanups.forEach((fn) => fn());
  cleanups = [];
  const seq = ++routeSeq;
  const ctx = {
    /** false, gdy użytkownik przeszedł już do innego widoku */
    alive: () => seq === routeSeq,
    onCleanup: (fn) => cleanups.push(fn),
  };

  if (!keepScroll) window.scrollTo(0, 0);

  if (!isConfigured) {
    renderMessage({ icon: "🛠️", title: t("notConfiguredTitle"), text: t("notConfiguredText") });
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
    renderMessage({ icon: "🌨️", title: t("loadErrorTitle"), text: t("loadErrorText") });
  });
}

window.addEventListener("hashchange", () => route());

/* ------------------------------------------------------------------ */
/* Strona główna – tworzenie losowania                                */
/* ------------------------------------------------------------------ */

function giftCountOptions(selected) {
  return range(MAX_GIFTS - MIN_GIFTS + 1)
    .map((i) => i + MIN_GIFTS)
    .map((n) => `<option value="${n}" ${n === selected ? "selected" : ""}>${esc(t("giftCountOption", n))}</option>`)
    .join("");
}

function homeView() {
  setTitle("");
  const saved = store.get("swieta:events", []);

  $app.innerHTML = `
    ${hero({ icon: "🎄", title: t("appName"), text: t("homeIntro") })}

    <section class="card candy">
      <h2>${esc(t("createTitle"))}</h2>
      <form id="create-form" autocomplete="off">
        <div class="field">
          <label for="ev-name">${esc(t("eventName"))}</label>
          <input id="ev-name" name="name" type="text" maxlength="80" required
                 placeholder="${esc(t("eventNamePh"))}">
        </div>
        <div class="field">
          <label for="ev-budget">${esc(t("budgetLabel"))} <span class="opt">${esc(t("optional"))}</span></label>
          <input id="ev-budget" name="budget" type="text" maxlength="60" placeholder="${esc(t("budgetPh"))}">
        </div>
        <div class="field">
          <label for="ev-gifts">${esc(t("giftCountLabel"))}</label>
          <select id="ev-gifts" name="gifts">${giftCountOptions(DEFAULT_GIFTS)}</select>
          <p class="help">${esc(t("giftCountHelp"))}</p>
        </div>
        <button class="btn primary block" type="submit">${esc(t("createBtn"))}</button>
      </form>
    </section>

    ${
      saved.length
        ? `<section class="card">
            <h2>${esc(t("yourDraws"))}</h2>
            <p class="muted">${esc(t("createdHere"))}</p>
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
      <h2>${esc(t("howTitle"))}</h2>
      <ol class="steps">${t("how")
        .map((step) => `<li>${esc(step)}</li>`)
        .join("")}</ol>
    </section>

    <p class="footnote">${esc(t("invitedNote"))}</p>`;

  const form = document.getElementById("create-form");
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const name = form.name.value.trim();
    const budget = form.budget.value.trim();
    const giftCount = Number(form.gifts.value);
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
        giftCount,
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
    renderMessage({ icon: "🧐", title: t("noEventTitle"), text: t("noEventText") });
    return;
  }

  // Okazujemy token organizatora – reguły porównują jego skrót z zapisanym w wydarzeniu.
  try {
    await setDoc(doc(eventRef, "admins", uid), { token: adminToken });
  } catch (err) {
    if (!ctx.alive()) return;
    if (err.code !== "permission-denied") throw err;
    renderMessage({ icon: "🔒", title: t("badAdminTitle"), text: t("badAdminText") });
    return;
  }
  if (!ctx.alive()) return;

  const state = { event: eventSnap.data(), members: [], membersLoaded: false, busy: false };
  rememberEvent(eventId, adminToken, state.event.name);
  document.title = t("adminDocTitle", state.event.name);

  $app.innerHTML = `
    ${hero({ icon: "🎅", eyebrow: t("adminEyebrow"), title: state.event.name, budget: state.event.budget })}

    <section class="card candy" id="a-status"></section>

    <section class="card">
      <h2>${esc(t("participants"))}</h2>
      <form id="add-form" autocomplete="off">
        <label for="add-name">${esc(t("addPerson"))}</label>
        <div class="add-row">
          <input id="add-name" type="text" maxlength="40" placeholder="${esc(t("addPersonPh"))}" enterkeyhint="done">
          <button class="btn green" type="submit">${esc(t("add"))}</button>
        </div>
      </form>
      <ul class="members" id="a-members"></ul>
    </section>

    <section class="card">
      <h2>${esc(t("settingsTitle"))}</h2>
      <form id="budget-form" autocomplete="off">
        <label for="budget-input">${esc(t("budgetLabel"))} <span class="opt">${esc(t("optional"))}</span></label>
        <div class="add-row">
          <input id="budget-input" type="text" maxlength="60" placeholder="${esc(t("budgetPh"))}" enterkeyhint="done"
                 value="${esc(state.event.budget)}">
          <button class="btn green" type="submit">${esc(t("save"))}</button>
        </div>
        <p class="help">${esc(t("budgetAnytime"))}</p>
      </form>
      <div class="field" style="margin:18px 0 0">
        <label for="gift-count">${esc(t("giftCountLabel"))}</label>
        <select id="gift-count">${giftCountOptions(giftCountOf(state.event))}</select>
        <p class="help" id="gift-count-hint"></p>
      </div>
    </section>

    <section class="card">
      <h2>${esc(t("adminLinkTitle"))}</h2>
      <p class="muted">${esc(t("adminLinkText"))}</p>
      <div class="linkbox">
        <input type="text" readonly value="${esc(adminLink(eventId, adminToken))}" aria-label="${esc(t("adminLinkAria"))}">
        <button class="btn outline" type="button" id="copy-admin">${esc(t("copy"))}</button>
      </div>
    </section>

    <section class="card" id="a-danger" hidden>
      <details class="more">
        <summary>${esc(t("dangerSummary"))}</summary>
        <p class="muted">${esc(t("dangerText"))}</p>
        <button class="btn danger-ghost block" type="button" id="reset-draw">${esc(t("undoDraw"))}</button>
      </details>
    </section>`;

  const $status = document.getElementById("a-status");
  const $members = document.getElementById("a-members");
  const $addForm = document.getElementById("add-form");
  const $addName = document.getElementById("add-name");
  const $danger = document.getElementById("a-danger");
  const $budgetForm = document.getElementById("budget-form");
  const $budgetInput = document.getElementById("budget-input");
  const $giftCount = document.getElementById("gift-count");
  const $giftCountHint = document.getElementById("gift-count-hint");
  let syncedBudget = state.event.budget || "";

  function render() {
    const { event, members, busy } = state;
    const k = giftCountOf(event);
    const min = minMembers(k);
    const collecting = event.status === "collecting";

    // ustawienia: nagłówek zawsze aktualny, pola formularza tylko gdy organizator ich właśnie nie edytuje
    updateBudget(event.budget);
    const budget = event.budget || "";
    if (budget !== syncedBudget) {
      if (document.activeElement !== $budgetInput && $budgetInput.value.trim() === syncedBudget) {
        $budgetInput.value = budget;
      }
      syncedBudget = budget;
    }
    if (document.activeElement !== $giftCount) $giftCount.value = String(k);
    $giftCount.disabled = !collecting || busy;
    $giftCountHint.textContent = collecting ? t("giftCountChangeHint") : t("giftCountLocked");

    const total = members.length;
    const ready = members.filter((m) => isReady(m, k)).length;
    const waiting = members.filter((m) => !isReady(m, k)).map((m) => m.name);

    $addForm.hidden = !collecting;
    $danger.hidden = event.status !== "drawn" || busy;

    // --- karta statusu ---
    if (busy || event.status === "drawing") {
      $status.innerHTML = busy
        ? `<h2>${esc(t("shufflingTitle"))}</h2><p class="center" style="font-size:40px">🦌🎲</p>
           <p class="muted center">${esc(t("dontClose"))}</p>`
        : `<h2>${esc(t("interruptedTitle"))}</h2>
           <div class="banner warn"><span class="banner-icon">⚠️</span>
             <span>${esc(t("interruptedText"))}</span></div>
           <button class="btn primary block" type="button" data-act="draw">${esc(t("finishDraw"))}</button>
           <p></p>
           <button class="btn ghost block" type="button" data-act="reset">${esc(t("backToCollecting"))}</button>`;
    } else if (event.status === "drawn") {
      $status.innerHTML = `
        <h2>${esc(t("drawnTitle"))}</h2>
        <p>${t("drawnTextHtml")}</p>
        <p class="muted">${esc(t("drawnHidden"))}</p>`;
    } else {
      let hint = "";
      if (total < min) hint = t("hintMin", min, k);
      else if (waiting.length) hint = t("hintWaiting", waiting.join(", "));
      else hint = t("hintReady");
      const canDraw = total >= min && waiting.length === 0;
      $status.innerHTML = `
        <h2>${esc(t("prepTitle"))}</h2>
        <ol class="steps">${t("prepHtml")
          .map((step) => `<li>${step}</li>`)
          .join("")}</ol>
        <p style="margin-top:14px"><strong>${esc(t("progress", ready, total))}</strong></p>
        <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${ready}">
          <span style="width:${total ? Math.round((ready / total) * 100) : 0}%"></span>
        </div>
        <button class="btn primary block" type="button" data-act="draw" ${canDraw ? "" : "disabled"}>
          ${esc(t("startDraw"))}</button>
        <p class="muted center" style="margin-top:10px" id="draw-hint">${esc(hint)}</p>`;
    }

    // --- lista uczestników ---
    if (!state.membersLoaded) {
      $members.innerHTML = `<li class="empty">${esc(t("loading"))}</li>`;
    } else if (!total) {
      $members.innerHTML = `<li class="empty">${esc(t("emptyMembers"))}</li>`;
    } else {
      $members.innerHTML = members
        .map(
          (m) => `
          <li class="member" data-id="${esc(m.id)}">
            <div class="member-main">
              <span class="member-name">${esc(m.name)}</span>
              ${
                isReady(m, k)
                  ? `<span class="chip ok">${esc(t("chipReady"))}</span>`
                  : `<span class="chip wait">${esc(t("chipWaiting"))}</span>`
              }
              ${
                collecting
                  ? `<button class="member-remove" type="button" data-act="remove"
                       aria-label="${esc(t("removeAria", m.name))}" title="${esc(t("remove"))}">✕</button>`
                  : ""
              }
            </div>
            <div class="member-actions">
              <button class="btn small green" type="button" data-act="share">${esc(t("sendLink"))}</button>
              <button class="btn small outline" type="button" data-act="copy">${esc(t("copy"))}</button>
              <a class="btn small outline" href="${esc(memberLink(eventId, m.id))}" target="_blank" rel="noopener">${esc(t("open"))}</a>
            </div>
          </li>`,
        )
        .join("");
    }
  }

  function invitation(member) {
    const link = memberLink(eventId, member.id);
    return state.event.status === "drawn"
      ? t("inviteDrawn", member.name, state.event.name, link)
      : t("invite", member.name, state.event.name, giftCountOf(state.event), link);
  }

  async function addMember(name) {
    if (state.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
      toast(t("duplicate"), true);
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
    await updateDoc(eventRef, { status: "drawing" }); // blokuje edycję życzeń i liczby prezentów
    const [eventNow, snap] = await Promise.all([getDocFromServer(eventRef), getDocsFromServer(membersRef)]);
    const k = giftCountOf(eventNow.data());
    const members = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (members.length < minMembers(k) || !members.every((m) => isReady(m, k))) {
      await updateDoc(eventRef, { status: "collecting" });
      toast(t("notAllReady"), true);
      return;
    }

    // Sprzątamy ewentualne pozostałości po przerwanym losowaniu.
    const leftovers = await getDocsFromServer(collection(eventRef, "giftlists"));
    await commitChunked(leftovers.docs.map((d) => (batch) => batch.delete(d.ref)));

    const assignment = drawAssignments(members.length, k);
    if (!isValidAssignment(assignment, k)) throw new Error("Invalid draw result");
    const listIds = members.map(() => randomId(20));
    const noClaims = Object.fromEntries(range(k).map((i) => [i, null]));

    const operations = [];
    members.forEach((m, i) =>
      operations.push((batch) =>
        batch.set(doc(eventRef, "giftlists", listIds[i]), {
          name: m.name,
          wishes: m.wishes.slice(0, k),
          claims: noClaims,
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
    toast(t("drawDone"));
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
    toast(t("drawUndone"));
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
      toast(budget ? t("budgetSaved", budget) : t("budgetRemoved"));
    } catch (err) {
      reportError(err);
    } finally {
      button.disabled = false;
    }
  });

  $giftCount.addEventListener("change", async () => {
    const oldK = giftCountOf(state.event);
    const newK = Number($giftCount.value);
    if (newK === oldK) return;
    const affected = state.members.filter((m) => wishCount(m) > 0 && wishCount(m) < newK).map((m) => m.name);
    if (newK > oldK && affected.length && !confirm(t("confirmGiftCountUp", newK, affected.join(", ")))) {
      $giftCount.value = String(oldK);
      return;
    }
    $giftCount.disabled = true;
    try {
      await updateDoc(eventRef, { giftCount: newK });
      toast(t("giftCountSaved", newK));
    } catch (err) {
      $giftCount.value = String(oldK);
      reportError(err);
    } finally {
      $giftCount.blur();
      render();
    }
  });

  $status.addEventListener("click", (ev) => {
    const act = ev.target.closest("[data-act]")?.dataset.act;
    if (act === "draw") {
      if (state.event.status === "collecting" && !confirm(t("confirmDraw"))) return;
      withBusy(runDraw);
    } else if (act === "reset" && confirm(t("confirmReset"))) {
      withBusy(resetDraw);
    }
  });

  document.getElementById("reset-draw").addEventListener("click", () => {
    if (confirm(t("confirmReset"))) withBusy(resetDraw);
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
        toast(t("linkCopied", member.name));
      } else if (button.dataset.act === "remove") {
        if (confirm(t("confirmRemove", member.name))) {
          await deleteDoc(doc(membersRef, member.id));
        }
      }
    } catch (err) {
      reportError(err);
    }
  });

  document.getElementById("copy-admin").addEventListener("click", async () => {
    await copyText(adminLink(eventId, adminToken));
    toast(t("adminLinkCopied"));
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

/**
 * Niezapisane zmiany w liście do Mikołaja (memberToken → [{kind, title, note}]).
 * Dzięki temu wpisany tekst przetrwa zmianę języka albo liczby prezentów.
 */
const wishDrafts = new Map();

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
    formSize: 0, // ile pól życzeń ma narysowany formularz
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
      renderMessage({ icon: "🧐", title: t("memberMissingTitle"), text: t("memberMissingText") });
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

  /** Wartości pól: niezapisany szkic, a gdy go nie ma – zapisane życzenie. */
  function formValues(k) {
    const draft = wishDrafts.get(memberToken) || [];
    const saved = state.member.wishes || [];
    return range(k).map((i) => {
      if (draft[i]) return draft[i];
      const w = saved[i] || {};
      return { kind: isSurprise(w) ? "surprise" : "gift", title: isSurprise(w) ? "" : w.title || "", note: w.note || "" };
    });
  }

  function readForm() {
    return range(state.formSize).map((i) => ({
      kind: document.getElementById(`wish-kind-${i}-surprise`).checked ? "surprise" : "gift",
      title: document.getElementById(`wish-title-${i}`).value,
      note: document.getElementById(`wish-note-${i}`).value,
    }));
  }

  function wishFieldset(i, value) {
    const examples = t("examples");
    return `
      <fieldset class="wish" data-wish="${i}" data-kind="${value.kind}">
        <legend>${esc(t("giftNo", i + 1))}</legend>
        <div class="kind-switch" role="radiogroup" aria-label="${esc(t("kindAria", i + 1))}">
          <input type="radio" id="wish-kind-${i}-gift" name="wish-kind-${i}" value="gift"
                 ${value.kind === "gift" ? "checked" : ""}>
          <label for="wish-kind-${i}-gift"><span class="kind-emoji" aria-hidden="true">🎁</span>${esc(t("kindGift"))}</label>
          <input type="radio" id="wish-kind-${i}-surprise" name="wish-kind-${i}" value="surprise"
                 ${value.kind === "surprise" ? "checked" : ""}>
          <label for="wish-kind-${i}-surprise"><span class="kind-emoji" aria-hidden="true">✨</span>${esc(t("kindSurprise"))}</label>
        </div>
        <p class="surprise-info only-surprise">${esc(t("surpriseInfo"))}</p>
        <div class="field only-gift">
          <label for="wish-title-${i}">${esc(t("whatIsIt"))}</label>
          <input id="wish-title-${i}" type="text" maxlength="120"
                 placeholder="${esc(examples[i % examples.length])}" value="${esc(value.title)}">
        </div>
        <div class="field">
          <label for="wish-note-${i}">
            <span class="only-gift">${esc(t("detailsLabel"))}</span><span class="only-surprise">${esc(t("hintLabel"))}</span>
            <span class="opt">${esc(t("optional"))}</span></label>
          <textarea id="wish-note-${i}" maxlength="500" rows="2"
                    data-placeholder-gift="${esc(t("detailsPh"))}"
                    data-placeholder-surprise="${esc(t("hintPh"))}"
                    placeholder="${esc(value.kind === "surprise" ? t("hintPh") : t("detailsPh"))}"
                    >${esc(value.note)}</textarea>
        </div>
      </fieldset>`;
  }

  function renderCollecting() {
    const { event, member } = state;
    const k = giftCountOf(event);
    const count = wishCount(member);

    if (state.phase !== "collecting" || state.formSize !== k) {
      // liczba prezentów się zmieniła w trakcie pisania → zachowujemy to, co już wpisane
      if (state.phase === "collecting") wishDrafts.set(memberToken, readForm());
      state.phase = "collecting";
      state.formSize = k;
      const values = formValues(k);
      $app.innerHTML = `
        ${hero({
          icon: "💌",
          eyebrow: event.name,
          title: t("hello", member.name),
          text: t("writeLetter", k),
          budget: event.budget,
        })}
        <section class="card candy">
          <div id="m-banner"></div>
          <form id="wish-form" autocomplete="off">
            ${values.map((value, i) => wishFieldset(i, value)).join("")}
            <button class="btn primary block" type="submit" id="wish-submit"></button>
          </form>
        </section>
        <p class="footnote">${esc(t("footnoteCollecting"))}</p>`;

      const form = document.getElementById("wish-form");
      form.addEventListener("input", () => wishDrafts.set(memberToken, readForm()));
      form.addEventListener("change", (ev) => {
        if (ev.target.matches("input[type=radio]")) {
          const fieldset = ev.target.closest("fieldset");
          fieldset.dataset.kind = ev.target.value;
          const note = fieldset.querySelector("textarea");
          note.placeholder = note.dataset[ev.target.value === "surprise" ? "placeholderSurprise" : "placeholderGift"];
        }
        wishDrafts.set(memberToken, readForm());
      });
      form.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const wishesToSave = readForm().map((w) => ({
          title: w.kind === "surprise" ? "" : w.title.trim(),
          note: w.note.trim(),
          surprise: w.kind === "surprise",
        }));
        const missing = wishesToSave.findIndex((w) => !w.surprise && !w.title);
        if (missing !== -1) {
          toast(t("missingWish", missing + 1), true);
          document.getElementById(`wish-title-${missing}`).focus();
          return;
        }
        const button = document.getElementById("wish-submit");
        button.disabled = true;
        try {
          await updateDoc(memberRef, { wishes: wishesToSave, updatedAt: serverTimestamp() });
          wishDrafts.delete(memberToken);
          toast(t("letterSent"));
          document.activeElement?.blur();
          window.scrollTo({ top: 0, behavior: "smooth" });
        } catch (err) {
          reportError(err, err.code === "permission-denied" ? t("tooLate") : t("genericError"));
        } finally {
          button.disabled = false;
        }
      });
    }

    // Te fragmenty odświeżamy bez przerysowywania formularza (żeby nie zgubić wpisywanego tekstu).
    let banner = "";
    if (isReady(member, k)) {
      banner = `<div class="banner"><span class="banner-icon">✅</span><span>${esc(t("savedBanner"))}</span></div>`;
    } else if (count > 0) {
      banner = `<div class="banner warn"><span class="banner-icon">✏️</span><span>${esc(t("needMoreBanner", k))}</span></div>`;
    }
    document.getElementById("m-banner").innerHTML = banner;
    document.getElementById("wish-submit").textContent = count > 0 ? t("saveChanges") : t("sendLetter");
  }

  /* --- etap 2: trwa losowanie --- */

  function renderDrawing() {
    if (state.phase === "drawing") return;
    state.phase = "drawing";
    $app.innerHTML = `
      ${hero({ icon: "🦌", eyebrow: state.event.name, title: t("shufflingTitle") })}
      <section class="card candy center">
        <p>${esc(t("drawingText"))}</p>
      </section>`;
  }

  /* --- etap 3: wyniki --- */

  function ownWishesCard() {
    const wishes = (state.member.wishes || []).slice(0, giftCountOf(state.event));
    return `
      <section class="card">
        <details class="more" id="m-own-details" ${state.ownOpen ? "open" : ""}>
          <summary>${esc(t("yourLetter"))}</summary>
          <ol class="own-wishes">
            ${wishes
              .map(
                (w) =>
                  `<li><strong>${isSurprise(w) ? esc(t("surpriseTitle")) : esc(w.title)}</strong>${
                    w.note
                      ? `<br><span class="muted">${isSurprise(w) ? `${esc(t("hintPrefix"))} ` : ""}${linkify(w.note)}</span>`
                      : ""
                  }</li>`,
              )
              .join("")}
          </ol>
        </details>
      </section>`;
  }

  function recipientCard(listId, index, total, justRevealed) {
    const list = state.lists[listId];
    if (list === undefined) {
      return `<section class="card candy center"><p class="muted">${esc(t("loading"))}</p></section>`;
    }
    if (list === null) {
      return `<section class="card candy center"><p class="muted">${esc(t("loadPersonFailed"))}</p></section>`;
    }
    if (!store.get(revealedKey(listId), false)) {
      return `
        <button class="gift-cover" type="button" data-reveal="${esc(listId)}">
          <span class="gift-emoji" aria-hidden="true">🎁</span>
          <span class="gift-text">${esc(t("revealCard", index, total))}</span>
        </button>`;
    }

    const myPid = state.member.pid;
    const claims = list.claims || {};
    return `
      <section class="card candy recipient${justRevealed ? " reveal" : ""}">
        <p class="recipient-label">${esc(t("buyingFor"))}</p>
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
                    ? `<p class="wish-title">${esc(t("surpriseTitle"))}</p>
                       <p class="wish-note">${esc(t("surpriseAsk"))}</p>
                       ${w.note ? `<p class="wish-note"><strong>${esc(t("hintPrefix"))}</strong> ${linkify(w.note)}</p>` : ""}`
                    : `<p class="wish-title">${esc(w.title)}</p>
                       ${w.note ? `<p class="wish-note">${linkify(w.note)}</p>` : ""}`
                }
                <div class="wish-actions">
                ${
                  mine
                    ? `<p class="wish-state">${esc(surprise ? t("mineSurprise") : t("mineGift"))}</p>
                       <button class="btn small outline" type="button" data-claim="${esc(listId)}" data-index="${i}">
                         ${esc(t("release"))}</button>`
                    : taken
                      ? `<p class="wish-state">${esc(t("takenState"))}</p>`
                      : `<button class="btn green block" type="button" data-claim="${esc(listId)}" data-index="${i}">
                           ${esc(surprise ? t("claimSurprise") : t("claimGift"))}</button>`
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
    const k = recipients.length || giftCountOf(event);

    if (state.phase !== "drawn") {
      state.phase = "drawn";
      $app.innerHTML = `
        ${hero({
          icon: "🎅",
          eyebrow: event.name,
          title: t("hoho", member.name),
          text: t("drawnIntro", k),
          budget: event.budget,
        })}
        <div id="m-recipients"></div>
        <p class="footnote">${esc(t("drawnFootnote", k))}</p>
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
            if (result === "taken") toast(t("takenToast"), true);
            else if (result === "claimed") toast(t("claimedToast"));
            else toast(t("releasedToast"));
          } catch (err) {
            reportError(err);
            claimButton.disabled = false;
          }
        }
      });
      document.getElementById("m-own").addEventListener(
        "toggle",
        (ev) => {
          state.ownOpen = ev.target.open;
        },
        true,
      );
    }

    document.getElementById("m-recipients").innerHTML = recipients.length
      ? recipients.map((id, i) => recipientCard(id, i, recipients.length, id === justRevealed)).join("")
      : `<section class="card candy center"><p class="muted">${esc(t("loadingResults"))}</p></section>`;
    document.getElementById("m-own").innerHTML = ownWishesCard();
  }

  /** Rezerwuje prezent (albo zwalnia własną rezerwację). Jedna rezerwacja na Mikołaja na osobę. */
  function toggleClaim(listId, index) {
    const myPid = state.member.pid;
    return runTransaction(db, async (tx) => {
      const snap = await tx.get(listRef(listId));
      const list = snap.data();
      const current = list.claims || {};
      const claims = Object.fromEntries(range((list.wishes || []).length).map((i) => [i, current[i] ?? null]));
      let result;
      if (claims[index] === myPid) {
        claims[index] = null;
        result = "released";
      } else if (claims[index]) {
        return "taken";
      } else {
        for (const i of Object.keys(claims)) if (claims[i] === myPid) claims[i] = null;
        claims[index] = myPid;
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
          if (ctx.alive()) renderMessage({ icon: "🧐", title: t("noEventTitle"), text: t("noEventMemberText") });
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

applyLanguage();
letItSnow();
route();
