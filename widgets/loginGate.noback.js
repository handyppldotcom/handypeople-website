// widgets/loginGate.noback.js
// Secondary login gate for pages that should NOT navigate back/home on close.
// - Only closable via the X button (outside-click & Esc disabled).
// - Reuses login.html in an <iframe>.
// - Exports: ensureUser, requireUserBefore

import { auth } from "./firebase/firebaseInit.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";

/**
 * Create (or reuse) a login modal hosting login.html in an iframe.
 * The modal is ONLY closable via its X button.
 */
function ensureLoginModal() {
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
      "background:rgba(0,0,0,.5)",
    ].join(";");

    // Simple focus trap container
    const modalContent = document.createElement("div");
    modalContent.className = "modal-content login-modal-box";
    modalContent.style.cssText = [
      "width:min(560px,92vw)",
      "max-height:90vh",
      "background:#fff",
      "border-radius:16px",
      "overflow:hidden",
      "position:relative",
      "box-shadow:0 10px 30px rgba(0,0,0,.25)",
    ].join(";");

    const closeBtn = document.createElement("button");
    closeBtn.className = "close";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.style.cssText = [
      "position:absolute",
      "right:10px",
      "top:8px",
      "border:0",
      "background:transparent",
      "font-size:24px",
      "line-height:1",
      "cursor:pointer",
      "padding:6px 10px",
    ].join(";");
    closeBtn.textContent = "×";

    const iframe = document.createElement("iframe");
    iframe.id = "loginIframe";
    iframe.src = "login.html";
    iframe.style.cssText = "width:100%;height:480px;border:none;display:block;";

    modalContent.appendChild(closeBtn);
    modalContent.appendChild(iframe);
    modal.appendChild(modalContent);
    document.body.appendChild(modal);

    // BLOCK closing via backdrop click
    modal.addEventListener("click", (e) => {
      // clicks on the backdrop (the modal itself) do nothing
      if (e.target === modal) {
        e.stopPropagation();
        // do not close
      }
    });

    // Prevent click events inside content from bubbling to modal
    modalContent.addEventListener("click", (e) => e.stopPropagation());

    // BLOCK closing via Escape
    const escBlocker = (e) => {
      if (e.key === "Escape" || e.keyCode === 27) {
        e.preventDefault();
        e.stopPropagation();
        // do not close
      }
    };
    // Attach on capture so it wins
    document.addEventListener("keydown", escBlocker, true);

    // Store a cleanup to remove escBlocker if the modal is removed
    modal._escCleanup = () => document.removeEventListener("keydown", escBlocker, true);
  }

  // Replace any previous close handler to avoid stacking
  const closeBtn = modal.querySelector(".close");
  closeBtn.replaceWith(closeBtn.cloneNode(true));

  return document.getElementById("loginModal");
}

/**
 * Open the login modal and resolve with a user once signed in.
 * @param {Object} opts
 * @param {boolean} opts.nonAnonymous - Require a non-anonymous user. Default: false.
 * @returns {Promise<import('firebase/auth').User>}
 */
export function ensureUser({ nonAnonymous = false } = {}) {
  return new Promise((resolve, reject) => {
    const modal = ensureLoginModal();

    // If already signed in (and meets nonAnonymous), resolve immediately.
    const u0 = auth.currentUser;
    if (u0 && (!nonAnonymous || !u0.isAnonymous)) return resolve(u0);

    // Show modal and wire handlers
    modal.style.display = "flex";

    const closeBtn = modal.querySelector(".close");
    const onClose = () => {
      // Hide only; NO navigation/back behavior.
      modal.style.display = "none";
      reject(new Error("login-modal-closed"));
    };
    closeBtn.addEventListener("click", onClose, { once: true });

    let unsub = null;

    const cleanup = () => {
      if (unsub) unsub();
      window.removeEventListener("message", onPostMessage);
      // leave esc blocker installed for future opens; only remove if modal is removed from DOM
    };

    // Auth listener
    unsub = onAuthStateChanged(auth, (u) => {
      if (u && (!nonAnonymous || !u.isAnonymous)) {
        cleanup();
        modal.style.display = "none";
        resolve(u);
      }
    });

    // Listen for postMessage from login iframe (expects { type: "login-success" })
    const onPostMessage = (e) => {
      if (e?.data?.type === "login-success") {
        // wait a tick for auth.currentUser to hydrate
        setTimeout(() => {
          const u = auth.currentUser;
          if (u && (!nonAnonymous || !u.isAnonymous)) {
            cleanup();
            modal.style.display = "none";
            resolve(u);
          }
        }, 100);
      }
    };
    window.addEventListener("message", onPostMessage);
  });
}

/**
 * Gate an action behind authentication.
 * @param {Function} actionFn - The action to execute once user is allowed.
 * @param {Object} opts
 * @param {boolean} opts.nonAnonymous - Require non-anonymous user (default: true).
 * @returns {Promise<*>} result of actionFn
 */
export async function requireUserBefore(actionFn, { nonAnonymous = true } = {}) {
  const u = auth.currentUser;
  if (!u || (nonAnonymous && u.isAnonymous)) {
    await ensureUser({ nonAnonymous });
  }
  return actionFn();
}

/**
 * Optional helper: gate the entire page before showing content.
 * Call early on pages that must be protected.
 * Example:
 *   import { gatePage } from "/widgets/loginGate.noback.js";
 *   gatePage({ nonAnonymous: true });
 */
export async function gatePage({ nonAnonymous = true } = {}) {
  await ensureUser({ nonAnonymous });
}

// If the modal is ever removed from the DOM, cleanup its Esc blocker.
const observer = new MutationObserver(() => {
  const modal = document.getElementById("loginModal");
  if (!modal && observer._hadModal) {
    // Modal was removed — perform cleanup if stored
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
