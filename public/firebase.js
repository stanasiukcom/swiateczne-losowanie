// A thin layer over the Firebase SDK (loaded from the official CDN, no bundler).
// The SDK version is set in this file only.
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-app.js";
import {
  getAuth,
  signInAnonymously,
  connectAuthEmulator,
} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js";
import {
  getFirestore,
  connectFirestoreEmulator,
} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

export {
  doc,
  collection,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  runTransaction,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";

const isLocalHost = ["localhost", "127.0.0.1"].includes(location.hostname);

// On localhost we always use the emulators and a "demo-" project – never production.
const EMULATOR_CONFIG = {
  apiKey: "demo-api-key",
  authDomain: "demo-swieta.firebaseapp.com",
  projectId: "demo-swieta",
  appId: "demo-app-id",
};

const realProjectId = String(firebaseConfig.projectId || "");
/** false when the site was deployed without filling in firebase-config.js */
export const isConfigured = isLocalHost || (realProjectId !== "" && !realProjectId.startsWith("demo-"));

const app = initializeApp(isLocalHost ? EMULATOR_CONFIG : firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

if (isLocalHost) {
  connectAuthEmulator(auth, `http://${location.hostname}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, location.hostname, 8080);
}

let authPromise = null;

/** Signs in anonymously (once) and returns the uid. */
export function ensureAuth() {
  if (!authPromise) {
    authPromise = auth
      .authStateReady()
      .then(() => auth.currentUser || signInAnonymously(auth).then((cred) => cred.user))
      .then((user) => user.uid)
      .catch((err) => {
        authPromise = null;
        throw err;
      });
  }
  return authPromise;
}
