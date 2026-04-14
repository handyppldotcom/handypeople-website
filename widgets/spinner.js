// widgets/spinner.js
// ✅ Global Option A: use the Auth Splash (Handy People logo loader) everywhere.
// - Any page that calls showSpinner()/hideSpinner() will show/hide #authSplash.
// - If #authSplash doesn't exist on a page, we fall back to your legacy spinner overlay.
// - Includes a minimum display time to prevent "flash" on fast loads.

let shownAt = 0;
let hideTimer = null;

const MIN_VISIBLE_MS = 600; // adjust if you want (450–800 feels good)

function showAuthSplash() {
  const el = document.getElementById("authSplash");
  if (!el) return false;

  // Cancel any pending hide to prevent flicker
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }

  shownAt = Date.now();

  // ✅ Always force it visible even if CSS didn't load yet
  el.style.display = "grid";
  el.classList.add("is-on");
  el.setAttribute("aria-hidden", "false");

  return true;
}

function hideAuthSplash() {
  const el = document.getElementById("authSplash");
  if (!el) return false;

  const elapsed = Date.now() - shownAt;
  const remaining = Math.max(0, MIN_VISIBLE_MS - elapsed);

  // Avoid stacking timers
  if (hideTimer) clearTimeout(hideTimer);

  hideTimer = setTimeout(() => {
    el.classList.remove("is-on");
    el.style.display = "none";
    el.setAttribute("aria-hidden", "true");
    hideTimer = null;
  }, remaining);

  return true;
}

/* ---------- Legacy fallback (your existing spinner behavior) ---------- */

function showLegacySpinner() {
  const globalSpinner = document.getElementById("global-spinner");
  const staticSpinner = document.getElementById("spinner-overlay");

  // Prefer existing static spinner if it exists
  if (staticSpinner) {
    staticSpinner.style.display = "flex";
    return;
  }

  // Fallback to dynamic spinner if not already added
  if (globalSpinner) return;

  const spinnerOverlay = document.createElement("div");
  spinnerOverlay.id = "global-spinner";
  spinnerOverlay.className = "spinner-overlay";

  const spinner = document.createElement("div");
  spinner.className = "spinner";

  spinnerOverlay.appendChild(spinner);
  document.body.appendChild(spinnerOverlay);
}

function hideLegacySpinner() {
  const staticSpinner = document.getElementById("spinner-overlay");
  const globalSpinner = document.getElementById("global-spinner");

  // Hide static spinner if present
  if (staticSpinner) staticSpinner.style.display = "none";

  // Remove dynamically added spinner if present
  if (globalSpinner) globalSpinner.remove();
}

/* ----------------------------- Public API ---------------------------- */

export function showSpinner() {
  // ✅ Prefer the branded auth splash everywhere
  const usedSplash = showAuthSplash();

  // If the page doesn't have #authSplash, use legacy spinner
  if (!usedSplash) showLegacySpinner();
}

export function hideSpinner() {
  // ✅ Hide splash (with min duration)
  const usedSplash = hideAuthSplash();

  // Also hide legacy spinner if present (safe if none)
  if (!usedSplash) hideLegacySpinner();
  else hideLegacySpinner(); // harmless cleanup in case any legacy spinner was shown
}
