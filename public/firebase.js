// Cienka warstwa nad Firebase SDK (ładowanym z oficjalnego CDN, bez bundlera).
// Wersję SDK zmienia się tylko w tym pliku.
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

/** Konfiguracja demo działa tylko z emulatorami na localhost. */
export const isDemoConfig = String(firebaseConfig.projectId || "").startsWith("demo-");
export const isConfigured = !isDemoConfig || isLocalHost;

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

if (isDemoConfig && isLocalHost) {
  connectAuthEmulator(auth, `http://${location.hostname}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, location.hostname, 8080);
}

let authPromise = null;

/** Loguje anonimowo (raz) i zwraca uid. */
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
