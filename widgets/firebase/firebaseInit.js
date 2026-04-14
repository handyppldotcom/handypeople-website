// /widgets/firebase/firebaseInit.js — FULL REPLACEMENT
// SDK v10.8.1 (keep versions consistent across your site)

import { initializeApp, getApp, getApps } from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js';
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js';
import { initializeAppCheck, ReCaptchaV3Provider } from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-app-check.js';

// ✅ Handy Bag Web App config (from Firebase Console)
const firebaseConfig = {
  apiKey: "AIzaSyCXWtNZW2n_FjJ1kI-9jfyFf_hyytfsAl4",
  authDomain: "hp24app1.firebaseapp.com",
  databaseURL: "https://hp24app1-default-rtdb.firebaseio.com",
  projectId: "hp24app1",
  storageBucket: "hp24app1.appspot.com",
  messagingSenderId: "498357054146",
  appId: "1:498357054146:web:e0427c3bbf7c67aceb695b",
  measurementId: "G-LK3WNDDVZG"
};

// 🔹 Single app instance
export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// 🔧 QUIC-safe Firestore init (auto-fallback when streams are blocked)
export const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true, // handles networks that block HTTP/2/3
  useFetchStreams: false,                  // avoids stream fetch paths some proxies break
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
});

// 🔄 Shared instances
export const auth = getAuth(app);


// ---- App Check (Web) ----
// For local testing only, uncomment next line:
// self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;

initializeAppCheck(app, {
  provider: new ReCaptchaV3Provider("6LcZiL0rAAAAAHCyRuzziDFa0mus2lsRhR-6G7s_"), // your site key
  isTokenAutoRefreshEnabled: true,
});