// /widgets/paymentMethodsSheet.js
// Full-screen slide-up sheet: HP Cash + Payment Methods + Promo Code
// ✅ Reads from clients/{uid}.wallet.methods (array) OR payments.methods (array)
// ✅ Preferred key reads preferredMethodKey first (then fallbacks)
// ✅ ONLY shows methods that are enabled === true (and supported !== false)
// ✅ Auto-selects preferred method; if preferred isn't enabled, selects first enabled
// ✅ Removes "header" row; uses a floating close button

import { openSheet } from "./uiSheet.js";

export async function openPaymentMethodsSheet({
  userId = "",
  direction = "forward",

  // optional hooks
  onSetupCash = null,
  onAddPaymentMethod = null,
  onAddPromoCode = null,
  onSelectMethod = null,

  // Firestore doc path
  userCollection = "clients",
} = {}) {
  const html = `
    <div class="hpPM">
      <style>
        :root{
          --hp: var(--hp, #10b981);
          --hp2: var(--hp2, #0f766e);
          --ink: var(--ink, #0b1220);
          --muted: var(--muted, #64748b);
          --card: var(--card, #ffffff);
          --line: var(--line, rgba(15,23,42,.12));
          --shadow: var(--shadow, 0 18px 55px rgba(2,6,23,.10));
          --r: var(--r, 18px);
        }

        .hpPM{
          width:min(820px, 100%);
          margin:0 auto;
          padding:18px 14px 18px;
          position: relative;
        }

        /* ✅ Floating close (no header bar) */
        .hpClose{
          position: absolute;
          top: 10px;
          right: 10px;
          width:40px; height:40px; border-radius:14px;
          border:1px solid var(--line);
          background:rgba(255,255,255,.88);
          box-shadow:0 10px 28px rgba(2,6,23,.08);
          display:grid; place-items:center; cursor:pointer;
          z-index: 5;
        }
        .hpClose:active{ transform:translateY(1px); }

        .hpPrimary{
          width:100%;
          border-radius:20px;
          padding:16px 14px;
          border:1px solid rgba(16,185,129,.30);
          background:linear-gradient(135deg, rgba(16,185,129,.18), rgba(15,118,110,.10));
          box-shadow:0 16px 45px rgba(2,6,23,.10);
          cursor:pointer;
          margin-top: 6px; /* gives breathing room under close */
        }
        .hpPrimaryRow{ display:flex; gap:12px; align-items:center; }
        .hpPrimaryIcon{
          width:44px; height:44px; border-radius:16px; background:rgba(16,185,129,.18);
          border:1px solid rgba(16,185,129,.24); display:grid; place-items:center; flex:0 0 auto;
        }
        .hpPrimaryTxt{ flex:1; min-width:0; }
        .hpPrimaryH{ font-weight:950; letter-spacing:-.02em; color:rgba(11,18,32,.98); font-size:16px; margin:0; }
        .hpPrimarySub{ margin-top:4px; color:rgba(11,18,32,.62); font-size:13px; line-height:1.35; }
        .hpChevron{
          width:36px; height:36px; border-radius:14px; border:1px solid rgba(15,23,42,.10);
          background:rgba(255,255,255,.70); display:grid; place-items:center; flex:0 0 auto;
        }

        .hpSection{
          margin-top:14px;
          border:1px solid var(--line);
          border-radius:22px;
          background:rgba(255,255,255,.92);
          box-shadow:0 12px 42px rgba(2,6,23,.08);
          overflow:hidden;
        }
        .hpSectionHead{
          display:flex; align-items:flex-end; justify-content:space-between;
          padding:14px 14px 10px; border-bottom:1px solid rgba(15,23,42,.08);
          background:linear-gradient(180deg, rgba(255,255,255,.96), rgba(255,255,255,.86));
        }
        .hpSectionTitle{ font-weight:950; letter-spacing:-.02em; color:rgba(11,18,32,.96); font-size:14px; margin:0; }
        .hpSectionHint{ font-size:12px; color:rgba(11,18,32,.55); margin:0; }

        .hpList{ padding:10px 10px 10px; }
        .hpRow{
          display:flex; align-items:center; gap:10px; padding:12px 12px; border-radius:18px;
          border:1px solid rgba(15,23,42,.08); background:rgba(255,255,255,.90);
          cursor:pointer; margin:10px 4px;
        }
        .hpRow:hover{ background:rgba(255,255,255,.98); }
        .hpRow:active{ transform:translateY(1px); }

        .hpBadge{
          width:42px; height:42px; border-radius:16px; border:1px solid rgba(15,23,42,.10);
          background:rgba(2,6,23,.04); display:grid; place-items:center;
          font-weight:900; color:rgba(11,18,32,.82); flex:0 0 auto;
        }

        .hpRowMain{ flex:1; min-width:0; }
        .hpRowTop{ display:flex; align-items:center; justify-content:space-between; gap:10px; }
        .hpRowName{
          font-weight:900; color:rgba(11,18,32,.96); font-size:14px; letter-spacing:-.01em;
          white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
        }
        .hpRowMeta{
          color:rgba(11,18,32,.58); font-size:12px; margin-top:3px;
          white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
        }

        .hpRadio{
          width:18px; height:18px; border-radius:999px; border:2px solid rgba(15,23,42,.22);
          display:grid; place-items:center; flex:0 0 auto;
        }
        .hpRadioDot{
          width:10px; height:10px; border-radius:999px; background:var(--hp);
          opacity:0; transform:scale(.7); transition:.15s ease;
        }
        .hpRow[data-selected="1"] .hpRadio{ border-color:rgba(16,185,129,.70); }
        .hpRow[data-selected="1"] .hpRadioDot{ opacity:1; transform:scale(1); }

        .hpActions{ padding:10px 14px 14px; border-top:1px solid rgba(15,23,42,.08); }
        .hpBtnGhost{
          width:100%; border-radius:18px; padding:12px 12px;
          border:1px dashed rgba(16,185,129,.40); background:rgba(16,185,129,.08);
          font-weight:900; letter-spacing:-.01em; color:rgba(11,18,32,.92); cursor:pointer;
        }
        .hpBtnGhost:active{ transform:translateY(1px); }

        .hpBottom{ margin-top:14px; padding:0 2px 2px; }
        .hpPromo{
          width:100%; border-radius:20px; padding:14px 14px; border:1px solid rgba(15,23,42,.10);
          background:rgba(255,255,255,.90); box-shadow:0 12px 42px rgba(2,6,23,.08);
          cursor:pointer; display:flex; align-items:center; justify-content:space-between; gap:10px;
        }
        .hpPromoLeft{ min-width:0; }
        .hpPromoH{ font-weight:950; letter-spacing:-.02em; color:rgba(11,18,32,.96); font-size:14px; margin:0; }
        .hpPromoSub{ margin-top:4px; color:rgba(11,18,32,.58); font-size:12px; }

        .hpSkel{
          margin:10px 4px; height:66px; border-radius:18px; border:1px solid rgba(15,23,42,.08);
          background:linear-gradient(90deg, rgba(2,6,23,.04), rgba(2,6,23,.08), rgba(2,6,23,.04));
          background-size:200% 100%; animation: hpShimmer 1.1s infinite linear;
        }
        @keyframes hpShimmer{ 0%{ background-position:0% 0; } 100%{ background-position:-200% 0; } }

        .hpEmpty{
          padding:14px 14px 8px;
          color:rgba(11,18,32,.60);
          font-size:13px;
          line-height:1.4;
        }
      </style>

      <button class="hpClose" data-x title="Close" aria-label="Close">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" stroke="rgba(11,18,32,.85)" stroke-width="2.4" stroke-linecap="round"/>
        </svg>
      </button>

      <button class="hpPrimary" data-setup-cash>
        <div class="hpPrimaryRow">
          <div class="hpPrimaryIcon" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <path d="M7 7h10a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3Z" stroke="rgba(11,18,32,.78)" stroke-width="2" />
              <path d="M8.5 12h7" stroke="rgba(11,18,32,.78)" stroke-width="2" stroke-linecap="round"/>
            </svg>
          </div>
          <div class="hpPrimaryTxt">
            <div class="hpPrimaryH">Set up HP Cash</div>
            <div class="hpPrimarySub">Add a balance method for faster checkout & perks.</div>
          </div>
          <div class="hpChevron" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path d="M9 6l6 6-6 6" stroke="rgba(11,18,32,.72)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
        </div>
      </button>

      <section class="hpSection" aria-label="Payment Methods">
        <div class="hpSectionHead">
          <div>
            <p class="hpSectionTitle">Payment Methods</p>
            <p class="hpSectionHint">Select your default method.</p>
          </div>
        </div>

        <div class="hpList" data-list>
          <div class="hpSkel"></div>
          <div class="hpSkel"></div>
        </div>

        <div class="hpActions">
          <button class="hpBtnGhost" data-add-method>+ Add payment method</button>
        </div>
      </section>

      <div class="hpBottom">
        <button class="hpPromo" data-promo>
          <div class="hpPromoLeft">
            <div class="hpPromoH">Add promo code</div>
            <div class="hpPromoSub">Apply discounts to this booking.</div>
          </div>
          <div class="hpChevron" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path d="M9 6l6 6-6 6" stroke="rgba(11,18,32,.72)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
        </button>
      </div>
    </div>
  `;

  const sheet = await openSheet({
    html,
    direction,
    size: "full",
  });

  const root = sheet.el || document;

  // Close
  root.querySelector("[data-x]")?.addEventListener("click", () => {
    sheet.close?.();
    sheet.finish?.({ ok: false, reason: "close" });
  });

  // Hooks
  root.querySelector("[data-setup-cash]")?.addEventListener("click", async () => {
    try {
      if (typeof onSetupCash === "function") await onSetupCash();
      sheet.finish?.({ ok: true, action: "setup_hp_cash" });
    } catch (e) {
      console.error("HP Cash setup failed:", e);
    }
  });

  root.querySelector("[data-add-method]")?.addEventListener("click", async () => {
    try {
      if (typeof onAddPaymentMethod === "function") await onAddPaymentMethod();
      await loadMethods();
    } catch (e) {
      console.error("Add payment method failed:", e);
    }
  });

  root.querySelector("[data-promo]")?.addEventListener("click", async () => {
    try {
      if (typeof onAddPromoCode === "function") await onAddPromoCode();
      sheet.finish?.({ ok: true, action: "add_promo" });
    } catch (e) {
      console.error("Promo flow failed:", e);
    }
  });

  // -----------------------------
  // Firestore read: clients/{uid}
  // -----------------------------
  let selectedKey = ""; // methodKey (lowercase)

  function esc(s) {
    return String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function badgeForKey(methodKey) {
    const k = String(methodKey || "").toLowerCase();
    if (k === "card") return "CD";
    if (k === "apple_pay") return "AP";
    if (k === "cash_app") return "CA";
    if (k === "venmo") return "VM";
    if (k === "paypal") return "PP";
    if (k === "crypto") return "CR";
    return String(k || "PM").slice(0, 2).toUpperCase();
  }

  function displayForMethod(m) {
    const key = String(m?.methodKey || "").toLowerCase();
    const label = m?.displayLabel || "";
    const s = m?.setup || {};
    const last4 = s?.cardLast4 || m?.cardLast4 || m?.last4 || "";
    const brand = (s?.cardBrand || m?.cardBrand || m?.brand || "").toUpperCase();

    if (key === "card") {
      if (brand && last4) return `${brand} •••• ${last4}`;
      if (last4) return `Card •••• ${last4}`;
      return label || "Card";
    }
    if (key === "apple_pay") return "Apple Pay";
    if (key === "cash_app") return "Cash App";
    if (key === "venmo") return "Venmo";
    if (key === "paypal") return "PayPal";
    if (key === "crypto") return "Crypto";
    return label || (key ? key.toUpperCase() : "Payment method");
  }

  function metaForMethod(m) {
    // Since we only show enabled methods, keep meta clean
    const st = String(m?.status || "").toLowerCase();
    if (st === "ready" || m?.enabled === true) return "Ready";
    return "Ready";
  }

  async function getFirestoreApi() {
    const mod = await import("./firebase/firebaseInit.js");
    return mod;
  }

  function pickPreferredKey(preferredKeyRaw, enabledMethods) {
    const pref = String(preferredKeyRaw || "").trim().toLowerCase();
    if (pref && enabledMethods.some(m => String(m?.methodKey || "").toLowerCase() === pref)) return pref;

    // Fallback: first enabled methodKey
    const first = enabledMethods[0]?.methodKey;
    return String(first || "").toLowerCase();
  }

  async function loadMethods() {
    const list = root.querySelector("[data-list]");
    if (!list) return;

    list.innerHTML = `<div class="hpSkel"></div><div class="hpSkel"></div>`;

    if (!userId) {
      list.innerHTML = `<div class="hpEmpty">You’re not signed in, so we can’t load payment methods.</div>`;
      return;
    }

    try {
      const fb = await getFirestoreApi();
      const db = fb.db || fb.firestore || (fb.getDb ? await fb.getDb() : null);
      if (!db) {
        list.innerHTML = `<div class="hpEmpty">Firestore db not found in firebaseInit.js exports.</div>`;
        return;
      }

      const fs = await import("https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js");
      const { doc, getDoc } = fs;

      const ref = doc(db, userCollection, userId);
      const snap = await getDoc(ref);

      if (!snap.exists()) {
        list.innerHTML = `<div class="hpEmpty">Account record not found.</div>`;
        return;
      }

      const data = snap.data() || {};

      // ✅ "wallet map" first (your new canonical place), fallback to payments
      const rawMethods =
        (Array.isArray(data?.wallet?.methods) && data.wallet.methods) ||
        (Array.isArray(data?.payments?.methods) && data.payments.methods) ||
        [];

      // ✅ Preferred key: preferredMethodKey first
      const preferredMethodKey =
        String(data?.wallet?.preferredMethodKey || "").trim() ||
        String(data?.payments?.preferredMethodKey || "").trim() ||
        String(data?.wallet?.preferredMethod || "").trim() ||
        String(data?.identity?.preferredMethod || "").trim() ||
        String(data?.payments?.preferredMethod || "").trim() ||
        "";

      // ✅ Only show enabled methods (and supported !== false)
      const enabledMethods = rawMethods
        .filter(m => m && m.supported !== false)
        .filter(m => m.enabled === true);

      if (!enabledMethods.length) {
        list.innerHTML = `
          <div class="hpEmpty">
            No payment methods are set up yet.
            <div style="margin-top:8px;">Add a payment method to continue.</div>
          </div>
        `;
        selectedKey = "";
        return;
      }

      // ✅ Auto-pick preferred (or fallback to first enabled)
      selectedKey = pickPreferredKey(preferredMethodKey, enabledMethods);

      list.innerHTML = enabledMethods
        .map((m) => {
          const key = String(m.methodKey || "").toLowerCase();
          const selected = key && key === selectedKey ? "1" : "0";
          return `
            <div class="hpRow" data-methodkey="${esc(key)}" data-selected="${selected}">
              <div class="hpBadge" aria-hidden="true">${esc(badgeForKey(key))}</div>
              <div class="hpRowMain">
                <div class="hpRowTop">
                  <div class="hpRowName">${esc(displayForMethod(m))}</div>
                </div>
                <div class="hpRowMeta">${esc(metaForMethod(m))}</div>
              </div>
              <div class="hpRadio" aria-hidden="true"><div class="hpRadioDot"></div></div>
            </div>
          `;
        })
        .join("");

      list.querySelectorAll("[data-methodkey]").forEach((row) => {
        row.addEventListener("click", async () => {
          const key = (row.getAttribute("data-methodkey") || "").toLowerCase();
          if (!key) return;

          selectedKey = key;

          // UI update
          list.querySelectorAll(".hpRow").forEach((r) => r.setAttribute("data-selected", "0"));
          row.setAttribute("data-selected", "1");

          const picked =
            enabledMethods.find(m => String(m?.methodKey || "").toLowerCase() === key) || null;

          try {
            if (typeof onSelectMethod === "function" && picked) {
              await onSelectMethod({
                methodKey: String(picked.methodKey || "").toLowerCase(),
                displayLabel: picked.displayLabel || displayForMethod(picked),
                enabled: picked.enabled === true,
                supported: picked.supported !== false,
                raw: picked,
              });
            }
          } catch (e) {
            console.error("onSelectMethod failed:", e);
          }
        });
      });

      // ✅ If we auto-selected a method, optionally notify immediately (nice for checkout)
      try {
        const picked =
          enabledMethods.find(m => String(m?.methodKey || "").toLowerCase() === selectedKey) || null;
        if (picked && typeof onSelectMethod === "function") {
          await onSelectMethod({
            methodKey: String(picked.methodKey || "").toLowerCase(),
            displayLabel: picked.displayLabel || displayForMethod(picked),
            enabled: picked.enabled === true,
            supported: picked.supported !== false,
            raw: picked,
            auto: true,
          });
        }
      } catch (e) {
        // silent – don’t block UI
        console.warn("auto onSelectMethod failed:", e);
      }

    } catch (e) {
      console.error(e);
      list.innerHTML = `
        <div class="hpEmpty">
          Couldn’t load payment methods.
          <div style="margin-top:8px; color:rgba(11,18,32,.55);">Check console for details.</div>
        </div>
      `;
    }
  }

  await loadMethods();

  return {
    sheet,
    refresh: loadMethods,
    getSelectedKey: () => selectedKey,
  };
}
