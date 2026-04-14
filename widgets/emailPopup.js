// emailPopup.js
// Handy People LLC – homepage email subscription popup + shared subscribe helper

// 🔥 Firestore helpers only (no initializeApp here)
import {
  collection,
  addDoc,
  serverTimestamp,
  getDocs,
  query,
  where,
  limit,
  updateDoc,
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";


// 👇 import the already-initialized Firestore instance
import { db } from "./firebase/firebaseInit.js"; // adjust path if needed

// localStorage key so we don't spam users
const HP_POPUP_KEY = "hp_email_popup_seen_v1";

// Text configuration
const popupConfig = {
  headline: "Get home service tips & deals",
  subline:
    "Join the Handy People list for occasional offers, new services, and pro tips.",
  finePrint:
    "By signing up, you agree to receive marketing emails from Handy People LLC. You can unsubscribe at any time.",
  ctaText: "Sign me up",
  noThanksText: "No thanks",
};

// 🧠 Simple email validator
function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// ✅ Shared subscribe helper used by BOTH popup and footer
// ✅ Shared subscribe helper used by BOTH popup and footer
export async function hpEmailSubscribe(rawEmail, source = "homepage_popup") {
  const email = String(rawEmail || "").trim().toLowerCase();

  if (!isValidEmail(email)) {
    const err = new Error("invalid_email");
    err.code = "invalid_email";
    throw err;
  }

  const subsCol = collection(db, "emailSubscriptions");

  // Check if email already exists
  const qExisting = query(
    subsCol,
    where("email", "==", email),
    limit(1)
  );

  const existingSnap = await getDocs(qExisting);

  if (!existingSnap.empty) {
    // Email already in the system – update instead of adding a duplicate
    const docSnap = existingSnap.docs[0];
    const ref = docSnap.ref;
    const current = docSnap.data() || {};

    await updateDoc(ref, {
      status: "active", // re-activate if they were unsubscribed
      source,           // last source they used (popup, footer, etc.)
      lastUpdated: serverTimestamp(),
      // you could also track a "reSubscribedAt" if current.status === "unsubscribed"
    });

    return; // treat as success
  }

  // Otherwise, create a fresh subscription doc
  await addDoc(subsCol, {
    email,
    createdAt: serverTimestamp(),
    lastUpdated: serverTimestamp(),
    source,          // e.g. homepage_popup, footer, etc.
    status: "active",
  });
}


// Make it available to non-module scripts like footer.js
if (typeof window !== "undefined") {
  window.hpEmailSubscribe = hpEmailSubscribe;
}

function injectStyles() {
  if (document.getElementById("hp-email-popup-styles")) return;

  const style = document.createElement("style");
  style.id = "hp-email-popup-styles";
  style.textContent = `
    .hp-email-overlay {
      position: fixed;
      inset: 0;
      background: rgba(15,23,42,0.55);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 9999;
    }
    .hp-no-scroll {
      overflow: hidden;
    }
    .hp-email-modal {
      width: min(480px, 92vw);
      background: #ffffff;
      border-radius: 16px;
      box-shadow: 0 18px 45px rgba(15,23,42,0.25);
      font-family: system-ui,-apple-system,BlinkMacSystemFont,"Inter",sans-serif;
      padding: 24px 24px 20px;
      position: relative;
    }
    .hp-email-close {
      position: absolute;
      top: 10px;
      right: 12px;
      border: none;
      background: transparent;
      cursor: pointer;
      font-size: 20px;
      line-height: 1;
      color: #64748b;
    }
    .hp-email-badge {
      display: inline-flex;
      align-items: center;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      background: #ecfdf5;
      color: #047857;
      margin-bottom: 8px;
    }
    .hp-email-headline {
      font-size: 22px;
      font-weight: 800;
      line-height: 1.2;
      margin: 0 0 6px;
      color: #0f172a;
    }
    .hp-email-subline {
      margin: 0 0 18px;
      font-size: 14px;
      color: #4b5563;
    }
    .hp-email-form {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-bottom: 10px;
    }
    .hp-email-input {
      width: 100%;
      padding: 10px 12px;
      border-radius: 999px;
      border: 1px solid #e2e8f0;
      font-size: 14px;
      outline: none;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .hp-email-input:focus {
      border-color: #10b981;
      box-shadow: 0 0 0 1px rgba(16,185,129,0.25);
    }
    .hp-email-button {
      width: 100%;
      border-radius: 999px;
      border: none;
      padding: 10px 16px;
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
      background: linear-gradient(135deg,#10b981,#059669);
      color: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      transition: transform 0.1s ease, box-shadow 0.1s ease, opacity 0.2s ease;
    }
    .hp-email-button:hover {
      transform: translateY(-1px);
      box-shadow: 0 10px 20px rgba(16,185,129,0.25);
    }
    .hp-email-button:disabled {
      opacity: 0.7;
      cursor: default;
      box-shadow: none;
      transform: none;
    }
    .hp-email-fineprint {
      font-size: 11px;
      color: #94a3b8;
      line-height: 1.4;
      margin-bottom: 10px;
    }
    .hp-email-no-thanks {
      text-align: center;
      font-size: 13px;
      color: #6b7280;
      cursor: pointer;
      text-decoration: underline;
      text-underline-offset: 2px;
    }
    .hp-email-error {
      font-size: 12px;
      color: #b91c1c;
      margin-top: -4px;
      display: none;
    }
    .hp-email-error.hp-show {
      display: block;
    }
    @media (max-width: 480px) {
      .hp-email-modal {
        border-radius: 0;
        width: 100vw;
        height: auto;
        max-height: 100vh;
      }
    }
  `;
  document.head.appendChild(style);
}

function closePopup(overlay) {
  if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
  document.body.classList.remove("hp-no-scroll");
  try {
    localStorage.setItem(HP_POPUP_KEY, "true");
  } catch (e) {
    // ignore storage errors
  }
}

function createPopup() {
  injectStyles();

  const overlay = document.createElement("div");
  overlay.className = "hp-email-overlay";

  const modal = document.createElement("div");
  modal.className = "hp-email-modal";

  modal.innerHTML = `
    <button class="hp-email-close" aria-label="Close popup">&times;</button>
    <div class="hp-email-badge">Stay in the loop</div>
    <h2 class="hp-email-headline">${popupConfig.headline}</h2>
    <p class="hp-email-subline">${popupConfig.subline}</p>

    <form class="hp-email-form" novalidate>
      <input
        type="email"
        name="email"
        class="hp-email-input"
        placeholder="Enter your best email"
        autocomplete="email"
        required
      />
      <div class="hp-email-error" id="hp-email-error">Please enter a valid email.</div>
      <button type="submit" class="hp-email-button">
        <span>${popupConfig.ctaText}</span>
      </button>
    </form>

    <p class="hp-email-fineprint">${popupConfig.finePrint}</p>
    <div class="hp-email-no-thanks">${popupConfig.noThanksText}</div>
  `;

  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  document.body.classList.add("hp-no-scroll");

  const closeBtn = modal.querySelector(".hp-email-close");
  const form = modal.querySelector(".hp-email-form");
  const emailInput = modal.querySelector(".hp-email-input");
  const btn = modal.querySelector(".hp-email-button");
  const noThanks = modal.querySelector(".hp-email-no-thanks");
  const errorEl = modal.querySelector("#hp-email-error");

  closeBtn.addEventListener("click", () => closePopup(overlay));
  noThanks.addEventListener("click", () => closePopup(overlay));

  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) {
      closePopup(overlay);
    }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = emailInput.value.trim();

    if (!isValidEmail(email)) {
      errorEl.textContent = "Please enter a valid email.";
      errorEl.classList.add("hp-show");
      return;
    }
    errorEl.classList.remove("hp-show");

    btn.disabled = true;
    btn.innerHTML = `<span>Saving...</span>`;

    try {
      // 🔁 reuse the shared helper
      await hpEmailSubscribe(email, "homepage_popup");

      btn.innerHTML = `<span>You're in ✅</span>`;
      setTimeout(() => closePopup(overlay), 900);
    } catch (err) {
      console.error(err);
      btn.disabled = false;
      btn.innerHTML = `<span>${popupConfig.ctaText}</span>`;
      errorEl.textContent =
        err.code === "invalid_email"
          ? "Please enter a valid email."
          : "Something went wrong. Please try again.";
      errorEl.classList.add("hp-show");
    }
  });
}

function shouldShowPopup() {
  try {
    return !localStorage.getItem(HP_POPUP_KEY);
  } catch (e) {
    return true;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  if (!shouldShowPopup()) return;

  // small delay so the page can load a bit first
  setTimeout(() => {
    createPopup();
  }, 1500);
});
