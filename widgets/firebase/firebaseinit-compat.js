// /widgets/firebase/firebaseinit-compat.js — single source of truth (Compat SDKs)
(() => {
  if (typeof window.process === "undefined") window.process = { env: {} };

  // Exact config from Firebase Console → Project settings → Web app
 const firebaseConfig = {
  apiKey: "AIzaSyCXWtNZW2n_FjJ1kI-9jfyFf_hyytfsAl4", // <-- use the WEB app key
  authDomain: "hp24app1.firebaseapp.com",
  databaseURL: "https://hp24app1-default-rtdb.firebaseio.com",
  projectId: "hp24app1",
  storageBucket: "hp24app1.appspot.com",
  messagingSenderId: "498357054146",
  appId: "1:498357054146:web:e0427c3bbf7c67aceb695b",
  measurementId: "G-LK3WNDDVZG"
};

  const EXPECTED = {
    projectId: firebaseConfig.projectId,
    authDomain: firebaseConfig.authDomain,
    storageBucket: firebaseConfig.storageBucket
  };

  function initCorrectApp() {
    try {
      if (!window.firebase?.apps?.length) {
        firebase.initializeApp(firebaseConfig);
      } else {
        const opts = firebase.app().options || {};
        const wrong =
          (opts.projectId && opts.projectId !== EXPECTED.projectId) ||
          (opts.authDomain && opts.authDomain !== EXPECTED.authDomain) ||
          (opts.storageBucket && opts.storageBucket !== EXPECTED.storageBucket);

        if (wrong) {
          console.warn("[fb] Found pre-initialized WRONG app:", opts);
          // Delete THEN re-init the correct one
          firebase.app().delete()
            .then(() => {
              console.warn("[fb] Old app deleted; re-initializing correct app…");
              firebase.initializeApp(firebaseConfig);
              afterInit();
            })
            .catch(err => {
              console.error("[fb] delete() failed:", err);
            });
          return; // prevent falling through
        }
        // already correct; nothing to do
      }
    } catch (e) {
      console.error("[Firebase] initializeApp failed:", e);
    }
    afterInit();
  }

  function afterInit() {
    // App Check (reCAPTCHA v3) — optional
    const RECAPTCHA_V3_SITE_KEY = "6LcZiL0rAAAAAHCyRuzziDFa0mus2lsRhR-6G7s_";
    try {
      const h = location.hostname;
      const isLocal = h === "localhost" || h === "127.0.0.1" || /^192\.168\./.test(h) || /^10\./.test(h);
      if (isLocal) self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    } catch {}

    function activateAppCheck() {
      try {
        if (typeof firebase.appCheck === "function") {
          firebase.appCheck().activate(RECAPTCHA_V3_SITE_KEY, true);
        }
      } catch (e) { console.error("[AppCheck] activate failed:", e); }
    }
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", activateAppCheck, { once: true });
    } else {
      activateAppCheck();
    }

    // Expose compat handles if present
    try { if (typeof firebase.auth === "function") { const a = firebase.auth(); a?.useDeviceLanguage?.(); window.auth = a; } } catch(e){ console.warn("[Init] auth not available:", e?.message||e); }
    try { if (typeof firebase.firestore === "function") window.db = firebase.firestore(); } catch(e){ console.warn("[Init] firestore not available:", e?.message||e); }
    try { if (typeof firebase.database === "function") window.rtdb = firebase.database(); } catch(e){ console.warn("[Init] rtdb not available:", e?.message||e); }
    try { if (typeof firebase.storage === "function") window.storage = firebase.storage(); } catch(e){ console.warn("[Init] storage not available:", e?.message||e); }
    try {
  if (typeof firebase.functions === "function") {
    window.functions = firebase.app().functions("us-central1");
  }
} catch (e) {
  console.warn("[Init] functions not available:", e?.message || e);
}


    window.firebase = firebase;
    console.log("[fb] options:", firebase.app().options);
  }

  initCorrectApp();
})();