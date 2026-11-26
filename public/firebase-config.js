// Konfiguracja Firebase projektu produkcyjnego (swiateczne-losowanie-app).
// Własna kopia: wklej tu config swojego projektu – zob. README, "Run your own copy".
// Firebase Console → ⚙ Project settings → Your apps → SDK setup and configuration → Config.
// (Te wartości nie są tajne – dostępu do danych pilnują reguły w firestore.rules.)
//
// Na localhost aplikacja zawsze łączy się z lokalnymi emulatorami (npm run dev),
// więc testy i zabawa lokalnie nigdy nie dotykają prawdziwych danych.
export const firebaseConfig = {
  apiKey: "AIzaSyCpt9p1pNZOwLCxrX6JJELxA7WsBr3GnNI",
  authDomain: "swiateczne-losowanie-app.firebaseapp.com",
  projectId: "swiateczne-losowanie-app",
  storageBucket: "swiateczne-losowanie-app.firebasestorage.app",
  messagingSenderId: "689679290551",
  appId: "1:689679290551:web:190fa60f342de75ff6bd32",
  measurementId: "G-GJTEL5LP0W",
};
