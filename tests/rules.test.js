// Firestore security rules tests. Run on the emulator: npm test
import { test, before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from "@firebase/rules-unit-testing";
import {
  doc,
  collection,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
} from "firebase/firestore";

const sha256 = (s) => createHash("sha256").update(s).digest("hex");

const ADMIN_TOKEN = "tajny-token-organizatora";
const EVENT = "ev1";
const WISHES = [
  { title: "Kapcie", note: "" },
  { title: "Książka", note: "https://example.com/ksiazka" },
];

let env;
const as = (uid) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-swieta",
    firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8") },
  });
});

after(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "events", EVENT), {
      name: "Wigilia",
      budget: "",
      status: "collecting",
      adminHash: sha256(ADMIN_TOKEN),
    });
    await setDoc(doc(db, "events", EVENT, "admins", "admin"), { token: ADMIN_TOKEN });
    await setDoc(doc(db, "events", EVENT, "members", "m-ania"), {
      name: "Ania",
      pid: "p-ania",
      wishes: [],
      recipients: [],
      order: 1,
    });
    await setDoc(doc(db, "events", EVENT, "giftlists", "list-1"), {
      name: "Bartek",
      wishes: WISHES,
      claims: { 0: null, 1: null },
    });
  });
});

const setGiftCount = (giftCount) =>
  env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), "events", EVENT), { giftCount }));

const setStatus = (status) =>
  env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), "events", EVENT), { status }));

test("signed-out users can read nothing", async () => {
  await assertFails(getDoc(doc(anon(), "events", EVENT)));
  await assertFails(getDoc(doc(anon(), "events", EVENT, "members", "m-ania")));
  await assertFails(getDoc(doc(anon(), "events", EVENT, "giftlists", "list-1")));
});

test("events cannot be listed", async () => {
  await assertFails(getDocs(collection(as("ktos"), "events")));
});

test("creating an event: only a valid shape", async () => {
  const valid = { name: "Święta", budget: "100 zł", giftCount: 2, status: "collecting", adminHash: sha256("x") };
  await assertSucceeds(setDoc(doc(as("u1"), "events", "nowe"), valid));
  await assertFails(setDoc(doc(as("u1"), "events", "zle1"), { ...valid, status: "drawn" }));
  await assertFails(setDoc(doc(as("u1"), "events", "zle2"), { ...valid, name: "" }));
  await assertFails(setDoc(doc(as("u1"), "events", "zle3"), { ...valid, adminHash: "krotki" }));
  await assertFails(setDoc(doc(as("u1"), "events", "zle4"), { ...valid, extra: 1 }));
  await assertFails(setDoc(doc(as("u1"), "events", "zle6"), { ...valid, giftCount: 0 }));
  await assertFails(setDoc(doc(as("u1"), "events", "zle7"), { ...valid, giftCount: 6 }));
  await assertFails(setDoc(doc(as("u1"), "events", "zle8"), { ...valid, giftCount: "3" }));
  const { giftCount, ...withoutCount } = valid;
  await assertFails(setDoc(doc(as("u1"), "events", "zle9"), withoutCount));
  await assertSucceeds(setDoc(doc(as("u1"), "events", "piec"), { ...valid, giftCount: 5 }));
  await assertFails(setDoc(doc(anon(), "events", "zle5"), valid));
});

test("an organiser session needs the correct token", async () => {
  const ref = (db, uid) => doc(db, "events", EVENT, "admins", uid);
  await assertFails(setDoc(ref(as("intruz"), "intruz"), { token: "zgaduję" }));
  await assertFails(setDoc(ref(as("intruz"), "ktos-inny"), { token: ADMIN_TOKEN }));
  await assertSucceeds(setDoc(ref(as("nowy"), "nowy"), { token: ADMIN_TOKEN }));
  await assertSucceeds(setDoc(ref(as("nowy"), "nowy"), { token: ADMIN_TOKEN })); // coming back
  // after presenting the token, a new device has organiser rights
  await assertSucceeds(getDocs(collection(as("nowy"), "events", EVENT, "members")));
  // someone else's session can't be read
  await assertFails(getDoc(ref(as("intruz"), "admin")));
});

test("only the organiser manages participants", async () => {
  const members = (db) => collection(db, "events", EVENT, "members");
  const newMember = { name: "Celina", pid: "p-c", wishes: [], recipients: [], order: 2 };
  await assertFails(getDocs(members(as("ktos"))));
  await assertFails(setDoc(doc(members(as("ktos")), "m-c"), newMember));
  await assertFails(deleteDoc(doc(members(as("ktos")), "m-ania")));
  await assertSucceeds(getDocs(members(as("admin"))));
  await assertSucceeds(setDoc(doc(members(as("admin")), "m-c"), newMember));
  await assertSucceeds(deleteDoc(doc(members(as("admin")), "m-c")));
});

test("a participant with a link reads their document and saves wishes", async () => {
  const ref = doc(as("telefon-ani"), "events", EVENT, "members", "m-ania");
  await assertSucceeds(getDoc(ref));
  await assertSucceeds(updateDoc(ref, { wishes: WISHES }));
  await assertSucceeds(updateDoc(ref, { wishes: WISHES, updatedAt: new Date() }));
});

test("a participant cannot change anything but their wishes", async () => {
  const ref = doc(as("telefon-ani"), "events", EVENT, "members", "m-ania");
  await assertFails(updateDoc(ref, { name: "Królowa Ania" }));
  await assertFails(updateDoc(ref, { recipients: ["list-1", "list-1"] }));
  await assertFails(updateDoc(ref, { pid: "cudzy" }));
  await assertFails(updateDoc(ref, { wishes: WISHES, recipients: ["list-1"] }));
  await assertFails(deleteDoc(ref));
});

test("wishes must have a valid shape", async () => {
  const ref = doc(as("telefon-ani"), "events", EVENT, "members", "m-ania");
  await assertFails(updateDoc(ref, { wishes: [WISHES[0]] }));
  await assertFails(updateDoc(ref, { wishes: [...WISHES, WISHES[0]] }));
  await assertFails(updateDoc(ref, { wishes: [{ title: "", note: "" }, WISHES[1]] }));
  await assertFails(updateDoc(ref, { wishes: [{ title: "x".repeat(121), note: "" }, WISHES[1]] }));
  await assertFails(updateDoc(ref, { wishes: [{ title: "ok", note: "", html: "<b>" }, WISHES[1]] }));
  await assertFails(updateDoc(ref, { wishes: "kapcie" }));
});

test("surprise: empty title and optional hint", async () => {
  const ref = doc(as("telefon-ani"), "events", EVENT, "members", "m-ania");
  const surprise = { title: "", note: "", surprise: true };
  const hinted = { title: "", note: "Lubię kryminały", surprise: true };
  await assertSucceeds(updateDoc(ref, { wishes: [surprise, surprise] }));
  await assertSucceeds(updateDoc(ref, { wishes: [{ ...WISHES[0], surprise: false }, hinted] }));
  await assertFails(updateDoc(ref, { wishes: [{ title: "", note: "", surprise: false }, hinted] }));
  await assertFails(updateDoc(ref, { wishes: [{ title: "", note: "", surprise: "tak" }, hinted] }));
  await assertFails(updateDoc(ref, { wishes: [{ title: "", note: "x".repeat(501), surprise: true }, hinted] }));
});

test("budget: the organiser can change it at any time, nobody else can", async () => {
  const adminRef = doc(as("admin"), "events", EVENT);
  await assertSucceeds(updateDoc(adminRef, { budget: "do 150 zł" }));
  await assertSucceeds(updateDoc(adminRef, { budget: "" }));
  await setStatus("drawn");
  await assertSucceeds(updateDoc(adminRef, { budget: "do 200 zł" }));
  await assertFails(updateDoc(adminRef, { budget: "x".repeat(61) }));
  await assertFails(updateDoc(adminRef, { budget: 150 }));
  await assertFails(updateDoc(adminRef, { name: "Inna nazwa" }));
  await assertFails(updateDoc(doc(as("ktos"), "events", EVENT), { budget: "1 zł" }));
});

test("the number of wishes must match the event's gift count", async () => {
  const ref = doc(as("telefon-ani"), "events", EVENT, "members", "m-ania");
  const gift = (n) => ({ title: `Prezent ${n}`, note: "" });
  // an event without giftCount (older) → 2
  await assertFails(updateDoc(ref, { wishes: [gift(1)] }));
  await assertSucceeds(updateDoc(ref, { wishes: [gift(1), gift(2)] }));
  await setGiftCount(3);
  await assertFails(updateDoc(ref, { wishes: [gift(1), gift(2)] }));
  await assertFails(updateDoc(ref, { wishes: [gift(1), gift(2), { title: "", note: "" }] }));
  await assertSucceeds(updateDoc(ref, { wishes: [gift(1), gift(2), { title: "", note: "", surprise: true }] }));
  await setGiftCount(5);
  await assertSucceeds(updateDoc(ref, { wishes: [1, 2, 3, 4, 5].map(gift) }));
  await assertFails(updateDoc(ref, { wishes: [1, 2, 3, 4, { bad: true }].map((x) => (typeof x === "number" ? gift(x) : x)) }));
  await setGiftCount(1);
  await assertSucceeds(updateDoc(ref, { wishes: [gift(1)] }));
});

test("only the organiser changes the gift count, and only before the draw", async () => {
  const adminRef = doc(as("admin"), "events", EVENT);
  await assertSucceeds(updateDoc(adminRef, { giftCount: 3 }));
  await assertSucceeds(updateDoc(adminRef, { giftCount: 1 }));
  await assertFails(updateDoc(adminRef, { giftCount: 0 }));
  await assertFails(updateDoc(adminRef, { giftCount: 6 }));
  await assertFails(updateDoc(adminRef, { giftCount: 2.5 }));
  await assertFails(updateDoc(doc(as("ktos"), "events", EVENT), { giftCount: 4 }));
  await setStatus("drawn");
  await assertFails(updateDoc(adminRef, { giftCount: 4 }));
  await assertSucceeds(updateDoc(adminRef, { budget: "inny" })); // the budget can still be changed
  await setStatus("drawing");
  await assertFails(updateDoc(adminRef, { giftCount: 4 }));
  // drawing → collecting together with a count change: not allowed (changes only from the collecting stage)
  await assertFails(updateDoc(adminRef, { status: "collecting", giftCount: 4 }));
});

test("wishes cannot change once the draw has started", async () => {
  const ref = doc(as("telefon-ani"), "events", EVENT, "members", "m-ania");
  await setStatus("drawing");
  await assertFails(updateDoc(ref, { wishes: WISHES }));
  await setStatus("drawn");
  await assertFails(updateDoc(ref, { wishes: WISHES }));
  await setStatus("collecting");
  await assertSucceeds(updateDoc(ref, { wishes: WISHES }));
});

test("only the organiser changes the status, and nobody changes the token hash", async () => {
  await assertFails(updateDoc(doc(as("ktos"), "events", EVENT), { status: "drawn" }));
  await assertSucceeds(updateDoc(doc(as("admin"), "events", EVENT), { status: "drawing" }));
  await assertFails(updateDoc(doc(as("admin"), "events", EVENT), { status: "cokolwiek" }));
  await assertFails(updateDoc(doc(as("admin"), "events", EVENT), { adminHash: sha256("nowy") }));
  await assertFails(deleteDoc(doc(as("admin"), "events", EVENT)));
});

test("wish lists: read by ID, reservations change only claims", async () => {
  const lists = (db) => collection(db, "events", EVENT, "giftlists");
  const ref = doc(lists(as("mikolaj")), "list-1");
  await assertSucceeds(getDoc(ref));
  await assertFails(getDocs(lists(as("mikolaj"))));
  await assertSucceeds(updateDoc(ref, { claims: { 0: "p-ania", 1: null } }));
  await assertSucceeds(updateDoc(ref, { claims: { 0: null, 1: null } }));
  await assertSucceeds(updateDoc(ref, { claims: { 0: null, 1: null, 2: null, 3: null, 4: "p-ania" } }));
  await assertFails(updateDoc(ref, { claims: { 0: null, 5: "p-ania" } }));
  await assertFails(updateDoc(ref, { name: "Ktoś inny" }));
  await assertFails(updateDoc(ref, { wishes: [] }));
  await assertFails(updateDoc(ref, { claims: { 0: "p-ania", 1: null, 7: "x" } }));
  await assertFails(updateDoc(ref, { claims: { 0: { zly: "typ" }, 1: null } }));
  await assertFails(updateDoc(ref, { claims: "wszystko moje" }));
  await assertFails(deleteDoc(ref));
  await assertFails(setDoc(doc(lists(as("mikolaj")), "nowa"), { name: "x", wishes: WISHES, claims: {} }));
  await assertSucceeds(getDocs(lists(as("admin"))));
});

test("the organiser saves a large family's draw in batches of 8", async () => {
  const db = as("admin");
  const people = Array.from({ length: 30 }, (_, i) => `osoba-${i}`);
  const ops = [];
  for (const p of people) {
    ops.push((b) =>
      b.set(doc(db, "events", EVENT, "members", p), { name: p, pid: p, wishes: WISHES, recipients: [], order: 1 }),
    );
  }
  for (const p of people) {
    ops.push((b) =>
      b.set(doc(db, "events", EVENT, "giftlists", `l-${p}`), { name: p, wishes: WISHES, claims: { 0: null, 1: null } }),
    );
    ops.push((b) => b.update(doc(db, "events", EVENT, "members", p), { recipients: ["a", "b"] }));
  }
  for (let i = 0; i < ops.length; i += 8) {
    const batch = writeBatch(db);
    ops.slice(i, i + 8).forEach((apply) => apply(batch));
    await assertSucceeds(batch.commit());
  }
});
