// /widgets/tracking/guestPresence.mod.js
// Load AFTER your Firebase init:
//
// <script>
//   window.hpStoreId = 'homepage';           // optional, defaults to 'homepage'
//   window.hpPresenceMode = 'anon';          // 'anon' (default) | 'all'
// </script>
// <script type="module" src="/widgets/tracking/guestPresence.mod.js"></script>
//
// Exposed helpers (optional):
//   window.hpGuestPresenceSetXY(x, y)  // set normalized 0..1 coords
//   window.hpStartPresenceNow()        // force a quick heartbeat bump

import { getApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import {
  getDatabase, ref, onValue, onDisconnect, set, update, serverTimestamp, push
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-database.js";

(() => {
  // Ensure Firebase is initialized
  let app;
  try { app = getApp(); } catch { console.warn("[guestPresence] Firebase not initialized."); return; }

  // Prevent double-loading
  if (window.__hpGuestPresenceLoaded) return;
  window.__hpGuestPresenceLoaded = true;

  const db      = getDatabase(app);
  const auth    = getAuth(app);
  const mode    = (window.hpPresenceMode || 'anon'); // 'anon' | 'all'
  const storeId = window.hpStoreId || 'homepage';

  // RTDB location
  const BASE = `storePresence/${storeId}/guests`;

  // Tunables
  const MAX_UA        = 160;     // keep UA small (rules enforce this)
  const HEARTBEAT_MS  = 15_000;  // periodic "last" bump
  const IDLE_AFTER_MS = 60_000;  // mark idle after no input
  const ua = (navigator.userAgent || "").slice(0, MAX_UA);

  // Session-scoped guest id (per-tab, stable until tab closes)
  const SS_KEY = "__hp_guest_gid";
  function getGid() {
    try {
      let id = sessionStorage.getItem(SS_KEY);
      if (!id) {
        id = push(ref(db, BASE)).key; // client-generated key, no write yet
        sessionStorage.setItem(SS_KEY, id);
      }
      return id;
    } catch {
      return push(ref(db, BASE)).key;
    }
  }
  const gid = getGid();

  // State
  let presRef = null;
  let started = false;
  let beat    = null;
  let idleT   = null;

  // Connectivity gate (only start when online)
  const connectedRef = ref(db, ".info/connected");
  let isConnected = false;
  onValue(connectedRef, (s) => {
    isConnected = s.val() === true;
    maybeStart();
  });

  // Auth gate (only start when user meets our mode)
  onAuthStateChanged(auth, () => maybeStart());

  function userIsAllowed(u) {
    if (!u) return false;
    if (mode === 'all') return true;
    return !!u.isAnonymous; // default: only anonymous
  }

  function maybeStart() {
    const u = auth.currentUser;
    if (started || !isConnected || !userIsAllowed(u)) return;

    started = true;
    presRef = ref(db, `${BASE}/${gid}`);

    // Clean up this node when the tab disconnects
    onDisconnect(presRef).remove().catch(() => {});

    // Initial write (must match your RTDB rules’ fields)
    set(presRef, {
      since: serverTimestamp(),
      last:  serverTimestamp(),
      path:  location.pathname,
      ua,
      x: 0.5,
      y: 0.5,
      idle: false
    }).catch(e => console.warn("[guestPresence] initial set failed:", e));

    // Heartbeat timer
    clearInterval(beat);
    beat = setInterval(() => {
      update(presRef, { last: serverTimestamp(), path: location.pathname }).catch(()=>{});
    }, HEARTBEAT_MS);

    // Idle detection
    const poke = () => {
      clearTimeout(idleT);
      update(presRef, { idle: false, last: serverTimestamp(), path: location.pathname }).catch(()=>{});
      idleT = setTimeout(() => {
        update(presRef, { idle: true, last: serverTimestamp(), path: location.pathname }).catch(()=>{});
      }, IDLE_AFTER_MS);
    };

    // Pointer -> normalized coordinates (throttled to rAF)
    let xyPending = null, ticking = false;
    const flushXY = () => {
      if (!xyPending) { ticking = false; return; }
      update(presRef, xyPending).catch(()=>{});
      xyPending = null; ticking = false;
    };

    const handlePointer = (x, y) => {
      const nx = Math.max(0, Math.min(1, x));
      const ny = Math.max(0, Math.min(1, y));
      xyPending = { x: nx, y: ny, last: serverTimestamp(), path: location.pathname };
      if (!ticking) { ticking = true; requestAnimationFrame(flushXY); }
    };

    addEventListener("pointermove", (e) => {
      handlePointer(e.clientX / innerWidth, e.clientY / innerHeight);
      poke();
    }, { passive: true });

    // Bumps for route/visibility changes
    const bump = () => update(presRef, { last: serverTimestamp(), path: location.pathname }).catch(()=>{});
    addEventListener("hashchange", bump);
    addEventListener("popstate", bump);
    document.addEventListener("visibilitychange", bump);

    // Start idle cycle now
    poke();

    // Manual trigger API (useful right after anon sign-in completes)
    window.hpStartPresenceNow = bump;

    // Public API to set XY directly (e.g., mapping to zones)
    window.hpGuestPresenceSetXY = (x, y) => {
      if (!presRef || typeof x !== "number" || typeof y !== "number") return;
      handlePointer(x, y);
      poke();
    };
  }

  // Clean up on page close
  const cleanup = () => { try { clearInterval(beat); } catch {} };
  addEventListener("beforeunload", cleanup);
  addEventListener("pagehide", cleanup);
})();
