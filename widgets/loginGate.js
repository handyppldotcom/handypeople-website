// widgets/firebase/loginGate.js
// Login gate with "previous screen/home" behavior on close.
// - Only closable via the X button (outside-click & Esc disabled).
// - Reuses login.html in an <iframe>.
// - Exports: ensureUser, requireUserBefore

import { auth } from "./firebase/firebaseInit.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";

// small helper
function goBackOrHome() {
  if (window.history.length > 1) window.history.back();
  else window.location.href = "/";
}

/**
 * Create (or reuse) a login modal hosting login.html in an iframe.
 * The modal is ONLY closable via its X button.
 * @param {Function} onClose - called only when X is clicked.
 * @param {Object} opts
 * @param {string} opts.iframeSrc - login page URL (default: "login.html")
 */
function ensureLoginModal(onClose, { iframeSrc = "login.html" } = {}) {
  let modal = document.getElementById("loginModal");

  if (!modal) {
    modal = document.createElement("div");
    modal.id = "loginModal";
    modal.className = "modal";
    modal.style.cssText = [
      "display:none",
      "position:fixed",
      "inset:0",
      "z-index:9999",
      "align-items:center",
      "justify-content:center",
      "background:rgba(0,0,0,.55)",
      "backdrop-filter: blur(4px)"
    ].join(";");

    const modalContent = document.createElement("div");
    modalContent.className = "modal-content login-modal-box";
    modalContent.style.cssText = [
      "width:min(560px,92vw)",
      "max-height:90vh",
      "background:#fff",
      "border-radius:18px",
      "overflow:hidden",
      "position:relative",
      "box-shadow:0 18px 60px rgba(2,6,23,.35)",
      "border:1px solid rgba(15,118,110,.18)"
    ].join(";");

    const closeBtn = document.createElement("button");
    closeBtn.className = "close";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.type = "button";
    closeBtn.style.cssText = [
      "position:absolute",
      "right:10px",
      "top:8px",
      "border:0",
      "background:rgba(255,255,255,.9)",
      "border-radius:12px",
      "font-size:24px",
      "line-height:1",
      "cursor:pointer",
      "padding:6px 10px",
      "box-shadow:0 6px 20px rgba(2,6,23,.18)"
    ].join(";");
    closeBtn.textContent = "×";

    const iframe = document.createElement("iframe");
    iframe.id = "loginIframe";
    iframe.src = iframeSrc;
    iframe.title = "Login";
    iframe.style.cssText = "width:100%;height:520px;border:none;display:block;background:#fff;";

    modalContent.appendChild(closeBtn);
    modalContent.appendChild(iframe);
    modal.appendChild(modalContent);
    document.body.appendChild(modal);

    // --- Hardening: the ONLY close is the X button ---

    // 1) Block backdrop click from closing (and swallow it)
    modal.addEventListener(
      "click",
      (e) => {
        if (e.target === modal) {
          e.stopPropagation();
          // do nothing (no close)
        }
      },
      true
    );

    // 2) Prevent clicks inside content from bubbling
    modalContent.addEventListener("click", (e) => e.stopPropagation(), true);

    // 3) Block Esc key from closing
    const escBlocker = (e) => {
      if (e.key === "Escape" || e.keyCode === 27) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener("keydown", escBlocker, true);

    // Save cleanup if modal is ever removed from DOM
    modal._escCleanup = () => document.removeEventListener("keydown", escBlocker, true);
  }

  // Update iframe src if you pass a different one
  const iframe = modal.querySelector("#loginIframe");
  if (iframe && iframe.getAttribute("src") !== iframeSrc) {
    iframe.setAttribute("src", iframeSrc);
  }

  // Replace any previous close handler to avoid stacking
  const closeBtn = modal.querySelector(".close");
  closeBtn.replaceWith(closeBtn.cloneNode(true));
  const newCloseBtn = modal.querySelector(".close");
  newCloseBtn.addEventListener(
    "click",
    () => {
      modal.style.display = "none";
      try { onClose && onClose(); } catch (_) {}
    },
    { once: true }
  );

  return modal;
}

/**
 * Open the login modal and resolve with a user once signed in.
 * - Does NOT show the modal if we detect a valid user quickly.
 * @param {Object} opts
 * @param {boolean} opts.nonAnonymous - Require a non-anonymous user. Default: false.
 * @param {boolean} opts.backOnClose - Go back/home when X is clicked. Default: true.
 * @param {number}  opts.deferLoginMs - Delay before showing modal after auth resolves "no user". Default: 450.
 * @param {number}  opts.hardTimeoutMs - Force modal if auth doesn't resolve. Default: 1200.
 * @param {string}  opts.iframeSrc - login page URL (default: "login.html")
 * @returns {Promise<import('firebase/auth').User>}
 */
export function ensureUser({
  nonAnonymous = false,
  backOnClose = true,
  deferLoginMs = 450,
  hardTimeoutMs = 1200,
  iframeSrc = "login.html",
} = {}) {
  return new Promise((resolve, reject) => {
    // Fast path: already have a valid user
    const existing = auth.currentUser;
    if (existing && (!nonAnonymous || !existing.isAnonymous)) {
      resolve(existing);
      return;
    }

    let modal = null;
    let unsub = null;
    let settled = false;
    let showedModal = false;
    let firstAuthResolved = false;

    // Define first to avoid TDZ issues
    const onPostMessage = (e) => {
      const data = e?.data;
      if (!data || typeof data !== "object") return;

      if (data.type === "login-success") {
        // Let Firebase update currentUser
        setTimeout(() => {
          const u = auth.currentUser;
          if (isValid(u)) settleResolve(u);
        }, 120);
      }
    };

    const isValid = (u) => !!(u && (!nonAnonymous || !u.isAnonymous));

    const cleanup = () => {
      try { if (unsub) unsub(); } catch (_) {}
      window.removeEventListener("message", onPostMessage);
      if (deferTimer) clearTimeout(deferTimer);
      if (hardTimer) clearTimeout(hardTimer);
    };

    const settleResolve = (u) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (modal) modal.style.display = "none";
      resolve(u);
    };

    const settleReject = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const showModal = () => {
      if (settled || showedModal) return;
      showedModal = true;

      modal = ensureLoginModal(() => {
        // Only X triggers this
        if (settled) return;
        cleanup();
        if (backOnClose) goBackOrHome();
        settleReject(new Error("login-modal-closed"));
      }, { iframeSrc });

      modal.style.display = "flex";
    };

    let deferTimer = null;
    let hardTimer = null;

    // Listen for postMessage from iframe
    window.addEventListener("message", onPostMessage);

    // Wait for Firebase auth to resolve
    unsub = onAuthStateChanged(auth, (u) => {
      if (!firstAuthResolved) firstAuthResolved = true;

      if (isValid(u)) {
        settleResolve(u);
        return;
      }

      // If auth resolved and user isn't valid, schedule modal after deferLoginMs
      if (firstAuthResolved && !showedModal && !settled) {
        if (deferTimer) clearTimeout(deferTimer);
        deferTimer = setTimeout(() => {
          if (settled) return;
          const nowUser = auth.currentUser;
          if (isValid(nowUser)) settleResolve(nowUser);
          else showModal();
        }, Math.max(0, deferLoginMs));
      }
    });

    // Hard timeout safety
    hardTimer = setTimeout(() => {
      if (settled) return;
      const u = auth.currentUser;
      if (isValid(u)) settleResolve(u);
      else showModal();
    }, Math.max(0, hardTimeoutMs));
  });
}

/**
 * Gate an action behind authentication.
 * @param {Function} actionFn - The action to execute once user is allowed.
 * @param {Object} opts
 * @param {boolean} opts.nonAnonymous - Require non-anonymous user (default: true).
 * @param {boolean} opts.backOnClose - Go back/home on X close (default: false here for action gating).
 * @returns {Promise<*>} result of actionFn
 */
export async function requireUserBefore(actionFn, { nonAnonymous = true, backOnClose = false } = {}) {
  const u = auth.currentUser;
  if (!u || (nonAnonymous && u.isAnonymous)) {
    await ensureUser({ nonAnonymous, backOnClose });
  }
  return actionFn();
}

/**
 * Clean up Esc blocker if the modal is removed from the DOM.
 */
const observer = new MutationObserver(() => {
  const modal = document.getElementById("loginModal");
  if (!modal && observer._hadModal) {
    observer.disconnect();
    const old = observer._oldModal;
    if (old && typeof old._escCleanup === "function") old._escCleanup();
  }
  if (modal) {
    observer._hadModal = true;
    observer._oldModal = modal;
  }
});
observer.observe(document.documentElement, { childList: true, subtree: true });
