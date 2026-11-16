// Konfiguracja Firebase.
//
// Wklej tutaj obiekt `firebaseConfig` swojego projektu:
// Firebase Console → ⚙ Project settings → Your apps → Web app → "Config".
// (Te wartości nie są tajne – dostępu do danych pilnują reguły w firestore.rules.)
//
// Dopóki projectId zaczyna się od "demo-", aplikacja łączy się z lokalnymi
// emulatorami Firebase (npm run dev) i nie potrzebuje prawdziwego projektu.
export const firebaseConfig = {
  apiKey: "demo-api-key",
  authDomain: "demo-swieta.firebaseapp.com",
  projectId: "demo-swieta",
  appId: "demo-app-id",
};
