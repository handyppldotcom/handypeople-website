// /widgets/paymentSetup/cardSetup.js
// Card setup (Stripe Elements) — IG-simple + Handy People twist
// ✅ Pattern B (sheet.finish, keep overlay)
// ✅ No X / no backdrop close
// ✅ Modern glass panel, big CTA, tiny "Back" link
// ✅ Uses Firebase onCall functions (no FN_BASE / no authedFetch)

import { openSheet } from "../uiSheet.js";
import { auth, app } from "../firebase/firebaseInit.js";

// ✅ Firebase Functions (v9+ modular)
// NOTE: If your project already bundles firebase-functions from npm, swap this import accordingly.
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-functions.js";

function setBtnDisabled(btn, disabled) {
  btn.disabled = !!disabled;
  btn.style.opacity = disabled ? ".55" : "1";
  btn.style.cursor = disabled ? "not-allowed" : "pointer";
}

export async function openCardSetup({ direction = "forward" } = {}) {
  const html = `
    <div class="hpCS">
      <style>
        :root{
          --hp: var(--hp, #10b981);
          --ink: var(--ink, #0b1220);
          --muted: var(--muted, #64748b);
          --line: var(--line, rgba(15,23,42,.12));
          --shadow: var(--shadow, 0 18px 55px rgba(2,6,23,.10));
          --r: var(--r, 18px);
        }

        .hpCS{
          padding: 28px 18px 24px;
          display:flex;
          justify-content:center;
        }

        .hpCS_shell{
          width: min(720px, 100%);
          padding-top: 48px;
          position:relative;
        }

        /* subtle HP aura */
        .hpCS_shell::before{
          content:"";
          position:absolute;
          inset:-40px -22px auto -22px;
          height: 280px;
          pointer-events:none;
          background:
            radial-gradient(260px 170px at 50% 50px, rgba(16,185,129,.14), transparent 62%),
            radial-gradient(360px 240px at 18% 35px, rgba(16,185,129,.09), transparent 66%),
            radial-gradient(320px 240px at 82% 35px, rgba(99,102,241,.06), transparent 70%);
          opacity: .95;
          filter: blur(.2px);
        }

        .hpCS_head{ position:relative; z-index:1; margin: 0 0 16px; }
        .hpCS_title{
          margin: 12px 0 0;
          font-size: clamp(30px, 3.3vw, 40px);
          letter-spacing: -0.03em;
          line-height: 1.05;
          color: var(--ink);
          font-weight: 900;
        }
        .hpCS_sub{
          margin: 10px 0 0;
          color: rgba(11,18,32,.58);
          font-size: 15px;
          line-height: 1.55;
          max-width: 56ch;
        }

        .hpCS_panel{
          position:relative;
          z-index:1;
          border-radius: var(--r);
          border: 1px solid var(--line);
          background:
            radial-gradient(900px 420px at 10% 18%, rgba(16,185,129,.10), transparent 55%),
            radial-gradient(800px 360px at 92% 16%, rgba(99,102,241,.08), transparent 58%),
            linear-gradient(180deg, rgba(255,255,255,.92) 0%, rgba(246,247,251,.72) 100%);
          box-shadow: var(--shadow);
          padding: 16px;
          overflow:hidden;
        }
        .hpCS_panel::before{
          content:"";
          position:absolute;
          inset:-2px;
          pointer-events:none;
          background:
            radial-gradient(520px 280px at 30% 0%, rgba(16,185,129,.10), transparent 60%),
            radial-gradient(520px 280px at 80% 10%, rgba(99,102,241,.08), transparent 62%);
          opacity:.9;
        }
        .hpCS_inner{ position:relative; padding: 6px; }

        .hpCS_label{
          font-weight: 900;
          color: rgba(11,18,32,.92);
          margin-bottom: 6px;
          letter-spacing:-.01em;
        }
        .hpCS_note{
          color: rgba(11,18,32,.58);
          font-size: 13px;
          line-height: 1.4;
          margin-bottom: 12px;
        }

        /* Stripe mount wrapper */
        .hpCS_mountWrap{
          border: 1px solid rgba(15,23,42,.12);
          background: rgba(255,255,255,.92);
          border-radius: 14px;
          padding: 14px 12px;
          transition: box-shadow .15s ease, border-color .15s ease;
        }
        .hpCS_mountWrap:focus-within{
          border-color: rgba(16,185,129,.55);
          box-shadow: 0 0 0 4px rgba(16,185,129,.14);
        }

        /* Stripe element baseline */
        .hpCS_mountWrap .StripeElement{ padding: 2px 0; }

        .hpCS_err{
          margin-top: 10px;
          padding: 10px 12px;
          border-radius: 14px;
          border: 1px solid rgba(239,68,68,.18);
          background: rgba(239,68,68,.06);
          color: rgba(153,27,27,.92);
          font-size: 13px;
          display:none;
        }
        .hpCS_err.show{ display:block; }

        .hpCS_hint{
          margin-top: 10px;
          padding: 10px 12px;
          border-radius: 14px;
          border: 1px solid rgba(16,185,129,.20);
          background: rgba(16,185,129,.08);
          color: rgba(6,95,70,.95);
          font-size: 13px;
          display:none;
        }
        .hpCS_hint.show{ display:block; }

        .hpCS_cta{
          margin-top: 14px;
          display:flex;
          justify-content:flex-end;
        }
        .hpCS_btn{
          width: 100%;
          height: 52px;
          border: 0;
          border-radius: 999px;
          font-weight: 900;
          font-size: 15px;
          cursor: pointer;
          background: #111827;
          color: #fff;
          transition: transform .06s ease, filter .15s ease, opacity .15s ease;
          display:inline-flex;
          align-items:center;
          justify-content:center;
          gap: 10px;
          user-select:none;
        }
        .hpCS_btn:hover{ filter: brightness(1.02); }
        .hpCS_btn:active{ transform: translateY(1px); }
        .hpCS_btn:disabled{ opacity: .45; cursor: not-allowed; }
        .hpCS_btn .arrow{ transform: translateY(1px); opacity:.9; }

        /* Tiny back link */
        .hpCS_backWrap{
          margin-top: 10px;
          display:flex;
          justify-content:center;
        }
        .hpCS_back{
          border:0;
          background:transparent;
          padding: 6px 10px;
          border-radius: 999px;
          cursor:pointer;
          font-weight: 900;
          font-size: 13px;
          color: rgba(11,18,32,.62);
          text-decoration: underline;
          text-underline-offset: 3px;
          transition: color .12s ease, background .12s ease, transform .06s ease;
          user-select:none;
        }
        .hpCS_back:hover{
          color: rgba(11,18,32,.78);
          background: rgba(15,23,42,.05);
          text-decoration: none;
        }
        .hpCS_back:active{ transform: translateY(1px); }
        .hpCS_back:focus{
          outline: 2px solid rgba(14,165,233,.55);
          outline-offset: 4px;
        }

        @keyframes hpCSshake{
          0%,100%{ transform: translateX(0); }
          20%{ transform: translateX(-6px); }
          40%{ transform: translateX(6px); }
          60%{ transform: translateX(-4px); }
          80%{ transform: translateX(4px); }
        }
        .hpCS_panel.shake{ animation: hpCSshake .28s ease; }
      </style>

      <div class="hpCS_shell">
        <div class="hpCS_head">
          <div class="hpCS_title">Save a card</div>
          <div class="hpCS_sub">One-time setup for fast checkout. You can change it anytime.</div>
        </div>

        <div class="hpCS_panel" id="hpCSPanel">
          <div class="hpCS_inner">
            <div class="hpCS_label">Card details</div>
            <div class="hpCS_note">We’ll securely save your card with Stripe (we never see your card number).</div>

            <div class="hpCS_mountWrap" id="hpMountWrap">
              <div id="hpCardMount"></div>
            </div>

            <div id="hpErr" class="hpCS_err"></div>
            <div id="hpHint" class="hpCS_hint"></div>

            <div class="hpCS_cta">
              <button id="hpSave" class="hpCS_btn" type="button" disabled>
                Save card <span class="arrow">→</span>
              </button>
            </div>

            <div class="hpCS_backWrap">
              <button id="hpBack" class="hpCS_back" type="button">Back</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  const sheet = openSheet({
    title: "",
    html,
    fullscreen: true,
    canClose: false,
    closeOnBackdrop: false,
    showTop: false,
    direction,
  });

  const panel = sheet.el.querySelector("#hpCSPanel");
  const mountEl = sheet.el.querySelector("#hpCardMount");
  const errEl = sheet.el.querySelector("#hpErr");
  const hintEl = sheet.el.querySelector("#hpHint");
  const saveBtn = sheet.el.querySelector("#hpSave");
  const backBtn = sheet.el.querySelector("#hpBack");

  const shake = () => {
    if (!panel) return;
    panel.classList.remove("shake");
    void panel.offsetWidth;
    panel.classList.add("shake");
    setTimeout(() => panel.classList.remove("shake"), 320);
  };

  const setErr = (msg) => {
    const m = String(msg || "").trim();
    if (!m) {
      errEl.textContent = "";
      errEl.classList.remove("show");
      return;
    }
    errEl.textContent = m;
    errEl.classList.add("show");
  };

  const setHint = (msg) => {
    const m = String(msg || "").trim();
    if (!m) {
      hintEl.textContent = "";
      hintEl.classList.remove("show");
      return;
    }
    hintEl.textContent = m;
    hintEl.classList.add("show");
  };

  // Pattern B: Back goes to Payment Method sheet
  backBtn.onclick = () =>
    sheet.finish({ ok: false, reason: "back" }, { exit: true, direction: "back" });

  // Require Stripe.js
  if (!window.Stripe) {
    setErr("Stripe.js not loaded. Add <script src='https://js.stripe.com/v3/'></script> to signup.html");
    setBtnDisabled(saveBtn, true);
    return sheet.result;
  }

  // Publishable key
  const pk = String(window.HP_STRIPE_PUBLISHABLE_KEY || "").trim();
  if (!pk) {
    setErr("Missing Stripe publishable key. Set window.HP_STRIPE_PUBLISHABLE_KEY in signup.html.");
    setBtnDisabled(saveBtn, true);
    return sheet.result;
  }

  // Ensure auth exists (fast fail)
  if (!auth?.currentUser) {
    setErr("Not signed in. Please sign in again and retry.");
    setBtnDisabled(saveBtn, true);
    return sheet.result;
  }

  // Build Elements
  const stripe = window.Stripe(pk);

  const elements = stripe.elements({
    fonts: [{ cssSrc: "https://fonts.googleapis.com/css2?family=Inter:wght@400;600;800;900&display=swap" }],
  });

  const card = elements.create("card", {
    hidePostalCode: true,
    style: {
      base: {
        fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif",
        fontSize: "15px",
        color: "rgba(11,18,32,.92)",
        "::placeholder": { color: "rgba(11,18,32,.45)" },
      },
      invalid: { color: "rgba(153,27,27,.92)" },
    },
  });

  card.mount(mountEl);

  let cardComplete = false;
  let saving = false;

  // Start disabled until complete
  setBtnDisabled(saveBtn, true);

  card.on("change", (e) => {
    cardComplete = !!e.complete;
    setErr(e?.error?.message ? e.error.message : "");
    if (!saving) setBtnDisabled(saveBtn, !cardComplete);
  });

  // ✅ onCall helper (no manual token headers)
  const functions = getFunctions(app || undefined, "us-central1");

  async function callFn(name, payload) {
    try {
      const fn = httpsCallable(functions, name);
      const res = await fn(payload || {});
      return res?.data || {};
    } catch (err) {
      // Firebase callable errors typically: err.code, err.message, err.details
      const msg = err?.message || "Request failed";
      throw new Error(msg);
    }
  }

  saveBtn.onclick = async () => {
    if (saving) return;

    if (!cardComplete) {
      setErr("Please enter a valid card number, expiration, and CVC.");
      shake();
      return;
    }

    try {
      saving = true;
      setErr("");
      setHint("");
      setBtnDisabled(saveBtn, true);

      // show saving
      saveBtn.textContent = "Saving…";

      // 1) Create SetupIntent (onCall)
      const si = await callFn("stripeSetupIntentRequest", {});
      const clientSecret = String(si?.clientSecret || si?.client_secret || "").trim();
      if (!clientSecret) throw new Error("Server did not return clientSecret.");

      // 2) Confirm card setup
      const result = await stripe.confirmCardSetup(clientSecret, {
        payment_method: { card },
      });

      if (result?.error) throw new Error(result.error.message || "Card setup failed.");

      const setupIntent = result?.setupIntent;
      if (!setupIntent?.id) throw new Error("Missing setupIntent id.");
      if (setupIntent.status !== "succeeded") {
        throw new Error(`Setup did not succeed (status: ${setupIntent.status}).`);
      }

      // 3) Set default + store IDs (onCall)
      const saved = await callFn("stripeSetDefaultPaymentMethod", {
        setupIntentId: setupIntent.id,
      });

      const stripeCustomerId = String(saved?.customerId || saved?.stripeCustomerId || "").trim();
      const stripePaymentMethodId = String(saved?.paymentMethodId || saved?.stripePaymentMethodId || "").trim();

      if (!stripeCustomerId || !stripePaymentMethodId) {
        throw new Error("Card saved, but missing Stripe IDs. Please try again.");
      }

      setHint("Card saved ✅");

      sheet.finish(
        {
          ok: true,
          setup: {
            type: "stripe",
            stripeCustomerId,
            stripePaymentMethodId,
            stripeSetupIntentId: setupIntent.id,
            verified: true,
            verifiedAt: new Date().toISOString(),
          },
        },
        { exit: true, direction: "forward" }
      );
    } catch (e) {
      setErr(e?.message || "Something went wrong");
      shake();
      setBtnDisabled(saveBtn, !cardComplete);
    } finally {
      saving = false;
      // restore exact label used above
      if (saveBtn) saveBtn.innerHTML = `Save card <span class="arrow">→</span>`;
    }
  };

  return sheet.result;
}
